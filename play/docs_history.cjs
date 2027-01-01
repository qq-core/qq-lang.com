const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async function docsHistory(browser, origin) {
  const offline = pathToFileURL(path.join(__dirname,'..','out','docs.html')).href
  for (const url of [origin+'/docs/',offline]) {
    const page = await browser.newPage({viewport:{width:375,height:820}})
    let release = () => {}
    async function follow(address,action) {
      await page.evaluate(address => {
        window.arrived = false
        addEventListener('hashchange',function changed(event) {
          if (event.newURL !== address) return
          removeEventListener('hashchange',changed)
          window.arrived = true
        })
      },address)
      await action()
      await page.waitForFunction(() => window.arrived)
      assert.equal(page.url(),address)
    }
    function traverse(delta,address) {
      return follow(address,() => page.evaluate(delta => history.go(delta),delta))
    }
    try {
      await page.goto(url)
      const packet = page.locator('#changes')
      const label = packet.locator('summary')
      const link = packet.locator('a[href*="bytes.Reader.take_str"]')
      assert.equal(await link.isVisible(),false)
      await label.press('Enter')
      await link.press('Enter')
      await page.locator('[id="bytes.Reader.take_str"]').waitFor()
      await page.goBack()
      // The library can still be saving its fragment when Back starts.
      await page.waitForURL(url)
      assert.equal(await link.isVisible(),true)
      // A reload tests the saved state even when Back used the page cache.
      await page.reload()
      assert.equal(await link.isVisible(),true)
      assert.equal(await page.locator('#write').getAttribute('open'),null)
      for (const [name,target] of [
        ['Explain a compiler error','#diagnostics'],
        ['Find code and check changes','#find-code-and-check-changes']
      ]) {
        await page.getByRole('article').getByRole('link',{name,exact:true}).press('Enter')
        await page.locator(target+':target').waitFor()
        assert(await page.getByText('qq explain E130',{exact:true}).isVisible())
        await page.goBack()
        await page.waitForURL(url)
        assert(await link.isVisible(),'Back from '+name+' closed the packet guide')
      }
      async function toggle() {
        await packet.evaluate(node => {
          window.guideToggle = new Promise(resolve => node.addEventListener('toggle',resolve,{once:true}))
        })
        await label.press('Enter')
        await page.evaluate(() => window.guideToggle)
      }
      await toggle()
      await page.reload()
      assert.equal(await link.isVisible(),false)

      // Closing the linked guide leaves its fragment in the address bar.
      await page.goto(url+'#changes')
      await link.waitFor()
      await toggle()
      await page.reload()
      assert.equal(await link.isVisible(),false,'Reload reopened the linked guide')
      await page.goto(url+'#write')
      await page.locator('#write[open]').waitFor()
      await toggle() // Open the packet guide only on this history entry.
      await traverse(-1,url+'#changes')
      assert.equal(await link.isVisible(),false,'Back reopened the linked guide')
      assert.equal(await page.locator('#write').getAttribute('open'),null)

      if (url !== offline) {
        const pending = new Promise(resolve => { release = resolve })
        const script = /\/docs\.js\b/
        await page.route(script,async route => { await pending; await route.continue() })
        await Promise.all([page.waitForRequest(script),page.reload({waitUntil:'commit'})])
        await toggle()
        assert.equal(await link.isVisible(),true)
        release()
        await page.waitForLoadState()
        assert.equal(await link.isVisible(),true)
        await page.reload()
        assert.equal(await link.isVisible(),true)
      }

      // Follow a real guide link before opening anything by hand.
      const guide = new URL(url===offline?'guide.html':'../guide/',url).href
      await page.goto(guide)
      await page.locator('article a[href$="#returned-view"]').first().press('Enter')
      await page.locator('#returned-view[open]').waitFor()
      await traverse(-1,guide)
      const exercise = page.locator('#returned-view')
      assert.equal(await exercise.getAttribute('open'),null,'Back lost the initially closed state')

      // Follow both links and close the menu before the first hashchange arrives.
      await page.locator('.contents summary').press('Enter')
      await follow(guide+'#returned-view',() => page.evaluate(() => {
        document.querySelector('.contents a[href$="#ownership-and-effects"]').click()
        document.querySelector('article a[href$="#returned-view"]').click()
        document.querySelector('.contents summary').click()
      }))
      assert.equal(await exercise.evaluate(node => node.open),true,'A fresh exercise stayed closed')
      const summary = exercise.locator('summary')
      assert(await summary.evaluate(node => {
        const {top,bottom} = node.getBoundingClientRect()
        return top >= 0 && bottom <= innerHeight
      }),'The exercise scrolled out of view when the menu closed')
      await traverse(-1,guide+'#ownership-and-effects')
      assert.equal(await exercise.getAttribute('open'),null,'Back kept the new exercise open')
      await traverse(1,guide+'#returned-view')
      assert.equal(await exercise.evaluate(node => node.open),true,'Forward lost the open exercise')
      await summary.press('Enter')
      await traverse(-1,guide+'#ownership-and-effects')
      await traverse(1,guide+'#returned-view')
      assert.equal(await exercise.getAttribute('open'),null,'Forward reopened the closed exercise')
      await page.reload()
      assert.equal(await exercise.getAttribute('open'),null,'Reload reopened the closed exercise')
    } finally { release(); await page.close() }
  }
  await returnToRule(browser,origin)
  console.log('SITE_DOCS_HISTORY_OK opened guides survive Back and reload online and offline')
}

async function returnToRule(browser, origin) {
  for (const action of ['wait','fail','follow']) {
    const page = await browser.newPage({viewport:{width:320,height:800}})
    let release
    const pending = new Promise(resolve => { release = resolve })
    const position = () => page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return document.querySelector('article :is(h2,h3):target').getBoundingClientRect().top
    })
    try {
      const url = origin+'/reference/#generics-and-compile-time-reflection'
      await page.goto(url)
      await page.evaluate(() => document.fonts.ready)
      await page.locator('article h3:target + p a[href$="#generic-functions"]').focus()
      // A jump to the fragment would lose the reader’s own scroll.
      await page.evaluate(() => scrollBy(0,-80))
      const top = await position()
      assert(top > 80 && top < 800)
      await page.keyboard.press('Enter')
      await page.waitForURL(origin+'/guide/#generic-functions')
      // The same pixel offset now lands on a different paragraph.
      await page.setViewportSize({width:action === 'follow' ? 1280 : 375,height:740})
      await page.route(/\.woff2\b/,async route => {
        await pending
        if (action === 'fail') await route.abort()
        else await route.continue()
      })
      await page.goBack({waitUntil:'domcontentloaded'})
      await page.waitForURL(next => next.href === url,{waitUntil:'domcontentloaded'})
      await page.waitForFunction(() => scrollY>0 && document.fonts.status==='loading')
      assert(Math.abs(await position() - top) <= 1,'Back moved the heading before the font loaded')
      if (action === 'follow') {
        const link = page.locator('.contents a[href$="#types"]')
        await link.press('Enter')
        await page.waitForURL(origin+'/reference/#types',{waitUntil:'commit'})
        // A second click on the same link need not fire hashchange.
        await link.click()
        const start = await position()
        assert(start >= 0 && start < 740)
      }
      release()
      await page.waitForLoadState()
      await page.evaluate(() => document.fonts.ready)
      const end = await position()
      if (action === 'follow') {
        assert.equal(page.url(),origin+'/reference/#types')
        assert(end >= 0 && end < 740,'Loading the font took the reader back to the previous heading')
        assert.equal(await page.locator('.contents a[aria-current]').evaluate(link => link.hash),'#types')
      } else assert(Math.abs(end - top) <= 1,'The heading moved after the font request finished')
    } finally { release(); await page.close() }
  }
}
