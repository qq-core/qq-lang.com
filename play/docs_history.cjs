const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async function docsHistory(browser, origin) {
  const offline = pathToFileURL(path.join(__dirname,'..','out','docs.html')).href
  for (const url of [origin+'/docs/',offline]) {
    const page = await browser.newPage({viewport:{width:375,height:820}})
    let release = () => {}
    async function backTo(address) {
      await page.evaluate(() => new Promise(resolve => {
        addEventListener('hashchange',()=>resolve(),{once:true})
        history.back()
      }))
      assert.equal(page.url(),address)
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
      assert.equal(page.url(),url)
      assert.equal(await link.isVisible(),true)
      // A reload tests the saved state even when Back used the page cache.
      await page.reload()
      assert.equal(await link.isVisible(),true)
      assert.equal(await page.locator('#write').getAttribute('open'),null)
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
      await backTo(url+'#changes')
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
      await backTo(guide)
      assert.equal(await page.locator('#returned-view').getAttribute('open'),null,'Back lost the initially closed state')
    } finally { release(); await page.close() }
  }
  console.log('SITE_DOCS_HISTORY_OK opened guides survive Back and reload online and offline')
}
