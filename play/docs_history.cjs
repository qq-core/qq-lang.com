const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

// A tab can request today's scripts with yesterday's HTML. Check that links
// and search still work without the current inline setup.
async function independentScripts(browser,origin) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',error => errors.push(error.message))
  try {
    await page.route(url => ['/docs/','/library/'].includes(url.pathname),async route => {
      const response = await route.fetch()
      const headers = {...response.headers(),'content-security-policy':"script-src 'self'"}
      await route.fulfill({response,headers})
    })
    await page.goto(origin+'/docs/#write')
    assert.deepEqual(errors,[])
    const section = page.locator('#write')
    assert(await section.evaluate(node => node.closest('details').open))
    await page.goto(origin+'/library/#http')
    assert.deepEqual(errors,[])
    await page.locator('#filter').fill('std/bytes.qq')
    await page.waitForFunction(() => document.getElementById('matches').textContent==='1 module')
    assert(await page.locator('#bytes').evaluate(node => node.closest('details').open))
    assert.deepEqual(errors,[])
  } finally { await page.close() }
}

module.exports = async function docsHistory(browser, origin) {
  await independentScripts(browser,origin)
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
      const write = page.locator('details:has(> #write)')
      const packet = page.locator('details:has(> #changes)')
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
      assert.equal(await write.getAttribute('open'),null)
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
      await page.locator('details[open] > #write:focus').waitFor()
      await toggle() // Open the packet guide only on this history entry.
      await traverse(-1,url+'#changes')
      assert.equal(await link.isVisible(),false,'Back reopened the linked guide')
      assert.equal(await write.getAttribute('open'),null)

      if (url !== offline) {
        let pending = new Promise(resolve => { release = resolve })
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

        // A reader can also close a linked exercise while the script loads.
        pending = new Promise(resolve => { release = resolve })
        await page.goto(origin+'/guide/#sample-file',{waitUntil:'domcontentloaded'})
        const sample = page.locator('summary#sample-file')
        const opened = () => sample.evaluate(title => title.parentElement.open)
        assert.equal(await opened(),false)
        await sample.press('Enter')
        assert(await opened())
        await sample.press('Enter')
        await page.locator('.contents summary').press('Enter')
        await follow(origin+'/guide/#projects-and-dependencies',() =>
          page.locator('.contents a[href$="#projects-and-dependencies"]').press('Enter'))
        await follow(origin+'/guide/#sample-file',() =>
          page.locator('article a[href$="#sample-file"]').press('Enter'))
        const other = page.locator('summary#returned-view')
        const otherOpen = () => other.evaluate(title => title.parentElement.open)
        await other.press('Enter')
        await page.locator('.chapters summary').press('Enter')
        assert(await otherOpen())
        await traverse(-1,origin+'/guide/#projects-and-dependencies')
        assert.equal(await otherOpen(),false,'Back kept the later exercise open')
        assert(await page.locator('.contents').evaluate(menu => menu.open),'Back lost the contents menu')
        await traverse(1,origin+'/guide/#sample-file')
        assert(await otherOpen(),'Forward lost the open exercise')
        assert(await page.locator('.chapters').evaluate(menu => menu.open),'Forward lost the docs menu')
        release()
        await page.waitForLoadState()
        assert(await opened(),'A fresh link left the sample closed')
        assert(await otherOpen(),'Loading the script closed the other exercise')
        await traverse(-1,origin+'/guide/#projects-and-dependencies')
        assert.equal(await otherOpen(),false,'Back kept the later exercise open after load')
        assert(await page.locator('.contents').evaluate(menu => menu.open),'Back lost the contents after load')
        await traverse(-1,origin+'/guide/#sample-file')
        assert.equal(await opened(),false,'Back reopened the closed sample')
        await page.reload()
        assert.equal(await opened(),false,'Reload lost the closed sample')
      }

      // Follow a real guide link before opening anything by hand.
      const guide = new URL(url===offline?'guide.html':'../guide/',url).href
      await page.goto(guide)
      const source = '.ownership a[href$="#returned-view"]'
      await page.locator(source).press('Enter')
      const exercise = page.locator('details:has(> #returned-view)')
      await exercise.and(page.locator('[open]')).waitFor()
      await traverse(-1,guide)
      assert.equal(await exercise.getAttribute('open'),null,'Back lost the initially closed state')
      // Tab should continue from the link that opened the exercise.
      await page.locator(source+':focus').waitFor()
      await page.keyboard.press('Tab')
      assert.equal(await page.locator('.ownership a:focus').evaluate(a => a.hash),'#concurrency-and-send-sync')

      const summary = exercise.locator('summary')
      async function followExercise() {
        // Follow both links and close the menu before the first hashchange arrives.
        await page.locator('.contents summary').press('Enter')
        await follow(guide+'#returned-view',() => page.evaluate(() => {
          document.querySelector('.contents a[href$="#ownership-and-effects"]').click()
          document.querySelector('article a[href$="#returned-view"]').click()
          document.querySelector('.contents summary').click()
        }))
        assert.equal(await exercise.evaluate(node => node.open),true,'A fresh exercise stayed closed')
        assert(await summary.evaluate(node => {
          const {top,bottom} = node.getBoundingClientRect()
          return top >= 0 && bottom <= innerHeight
        }),'The exercise scrolled out of view when the menu closed')
      }
      await followExercise()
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
      await summary.press('Enter')
      await followExercise() // The answer is already open when the menu closes.
    } finally { release(); await page.close() }
  }
  for (const id of ['start','first']) await linkedHeading(browser,origin+'/learn/?os=windows&mode=ci#'+id,'.step:target > h2')
  const exercise = origin+'/guide/#returned-view'
  await linkedHeading(browser,exercise,'details[open] > summary:target')
  await scrollPastExercise(browser,origin+'/guide/#sample-file')
  await returnToRule(browser,origin)
  console.log('SITE_DOCS_HISTORY_OK opened guides survive Back and reload online and offline')
}

async function linkedHeading(browser, url, selector) {
  const page = await browser.newPage({viewport:{width:390,height:640}})
  let release
  const pending = new Promise(resolve => { release = resolve })
  try {
    await page.route(/\.woff2\b/,async route => { await pending; await route.continue() })
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.addStyleTag({content:'html{overflow-anchor:none}.step:target{padding-top:48px}'})
    const heading = page.locator(selector)
    await heading.evaluate(async title => {
      // Hold a little extra space above the title until the first scroll settles.
      document.body.style.paddingTop = '160px'
      const menu = document.getElementById('menu'), theme = document.getElementById('theme')
      menu.hidden = theme.hidden = true
      const target = title.closest(':target')
      const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      target.scrollIntoView()
      scrollBy(0,8)
      scrollBy(0,-8)
      await settle()
      // The browser can follow the fragment again between two changes in layout.
      document.body.style.paddingTop = '192px'
      await settle()
      target.scrollIntoView()
      await settle()
      menu.hidden = theme.hidden = false
      document.body.style.paddingTop = ''
    })
    assert.equal(await page.evaluate(() => document.fonts.status),'loading')
    assert(await heading.evaluate(title => title.getBoundingClientRect().top < 0),'Expected the layout to move the title above the viewport at '+url)
    release()
    await page.waitForLoadState()
    assert(await heading.evaluate(async title => {
      await document.fonts.ready
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const {top,bottom} = title.getBoundingClientRect()
      return Math.round(top)>=0 && bottom<=innerHeight
    }),'Layout moved the title out of view at '+url)
  } finally { release(); await page.close() }
}

async function scrollPastExercise(browser, url) {
  const page = await browser.newPage({viewport:{width:390,height:640}})
  let release, pending, finish
  const title = page.locator('summary:target')
  const project = page.locator('article a[href$="#sample-file"]')
  const code = page.locator('summary:target + .clip pre')
  const position = (item = project) => item.evaluate(async node => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return node.getBoundingClientRect().top
  })
  try {
    const font = new Promise(resolve => { finish = resolve })
    await page.route(/sans[.]woff2[?]late$/,async route => { await font; await route.continue() })
    const script = /\/docs\.js\b/
    await page.route(script,async route => { await pending; await route.continue() })
    for (const visit of ['layout','open','focus','scroll','listing','momentum']) {
      const layout = visit === 'layout'
      const reload = !layout && visit !== 'open'
      if (visit === 'focus') {
        await title.evaluate(node => node.scrollIntoView())
        assert(await position() > 640)
      }
      if (visit === 'scroll') await project.blur()
      if (visit === 'momentum') await page.addInitScript(() => {
        addEventListener('load',() => {
          const face = new FontFace('Late','url(/sans.woff2?late)')
          document.fonts.add(face)
          face.load()
        },{capture:true})
      })
      pending = new Promise(resolve => { release = resolve })
      const ready = {waitUntil:'domcontentloaded'}
      await Promise.all([page.waitForRequest(script),reload ? page.reload(ready) : page.goto(url,ready)])
      await page.addStyleTag({content:'html{overflow-anchor:none}'})
      await page.waitForFunction(() => document.fonts.status === 'loaded')
      // A fresh link opens when the script arrives. Reload restores the open section earlier.
      assert.equal(await title.evaluate(node => node.parentElement.open),reload,'Unexpected exercise state before docs.js')
      if (layout) {
        // A late font can move the title before the reader scrolls on.
        await page.evaluate(() => {
          scrollBy(0,8)
          scrollBy(0,-8)
        })
        await position()
        await page.evaluate(() => document.body.style.paddingTop = '64px')
        await position()
      }
      await project.evaluate(link => link.scrollIntoView({block:'center'}))
      if (visit === 'listing') {
        // Scrolling across a wide listing leaves the page in place.
        await page.addStyleTag({content:'summary:target + .clip code{font-size:22px}'})
        await code.evaluate(node => node.scrollIntoView({block:'center'}))
        await code.hover()
        await page.mouse.wheel(62,0)
        await page.waitForFunction(() => document.querySelector('summary:target + .clip pre').scrollLeft > 0)
      } else if (visit === 'momentum') {
        const y = await page.evaluate(() => scrollY)
        await page.mouse.move(172,410)
        await page.mouse.wheel(0,-80)
        await page.waitForFunction(y => scrollY <= y - 79,y)
      } else if (visit === 'scroll') {
        // Read a few lines above the link without moving focus.
        await page.evaluate(() => scrollBy(0,-120))
      } else if (!layout) await project.focus()
      const item = visit === 'listing' ? code : project
      const top = await position(item)
      if (visit !== 'listing') assert(top > 0 && top < 640 && await title.evaluate(node => node.getBoundingClientRect().bottom < 0))
      release()
      await page.waitForLoadState()
      assert(await title.evaluate(node => node.parentElement.open))
      const start = await position(item)
      assert(Math.abs(start - top) <= 1,`Loading the exercise moved the page during ${visit}`)
      if (visit === 'listing') {
        assert(await code.evaluate(node => node.scrollLeft > 0))
        continue
      }
      if (visit === 'momentum') {
        assert.equal(await page.evaluate(() => document.fonts.status),'loading')
        // Momentum can keep the page moving after the last wheel event.
        await page.evaluate(() => scrollBy(0,-96))
        const moved = await position()
        assert(Math.abs(moved - start - 96) <= 1)
        finish()
        await page.evaluate(() => document.fonts.ready)
        assert(Math.abs(await position() - moved) <= 1,'A late font reversed the scroll')
        continue
      }
      assert.equal(await project.evaluate(link => link === document.activeElement),!layout && visit !== 'scroll')
      if (layout) await page.goto('about:blank')
    }
  } finally { release?.(); finish?.(); await page.close() }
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
