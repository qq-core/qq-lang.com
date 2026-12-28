const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

const viewport = {width:375,height:820}
const id = 'http.Server.close'
const query = 'std/bytes.Reader.take'

async function settled(page) {
  await page.waitForLoadState('load')
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}

async function entryInView(page) {
  return page.locator('[id="'+id+'"]').evaluate(row => {
    const {top} = row.getBoundingClientRect()
    return row.closest('details').open && top >= 0 && top < innerHeight
  })
}

async function delayedRail(browser, url, intent) {
  const page = await browser.newPage({viewport})
  const docs = /\/docs\.js\b/
  let release
  const pending = new Promise(resolve => { release = resolve })
  try {
    // Make the late disclosure change repeatable without the browser's scroll anchoring.
    await page.route(/\/docs\.css\b/,async route => {
      const response = await route.fetch()
      await route.fulfill({response,body:(await response.text())+'\nhtml{overflow-anchor:none}'})
    })
    await page.route(docs,async route => { await pending; await route.continue() })
    await page.goto(url,{waitUntil:'domcontentloaded'})
    assert(await page.locator('.chapters[open]').count(),'Browse docs has yet to close')
    assert(await page.locator('[id="'+id+'"]').isVisible(),'The initial scroll opens the entry')
    const start = await page.evaluate(() => scrollY)
    assert(start > 0,'The initial link scrolls the page')
    if (intent === 'scroll') {
      await page.mouse.move(230,420)
      await page.mouse.wheel(0,180)
      await page.waitForFunction(y => scrollY > y + 40,start)
    } else if (intent === 'search') {
      await page.locator('#filter').fill(query)
    }
    release()
    await settled(page)
    assert.equal(await page.locator('.chapters[open]').count(),0)
    if (intent === 'scroll') {
      assert.equal(page.url(),url)
      assert(await page.evaluate(y => scrollY > y + 40,start),'Keep the reader beyond the entry')
    } else if (intent === 'search') {
      const current = new URL(page.url())
      assert.equal(current.hash,'')
      assert.equal(current.searchParams.get('q'),query)
      assert.equal(await page.locator('#filter').inputValue(),query)
      assert.equal(await page.evaluate(() => document.activeElement.id),'filter')
    } else {
      assert.equal(page.url(),url)
      assert(await entryInView(page),'Keep the entry visible after Browse docs closes')
    }
  } finally {
    release()
    await page.close()
  }
}

module.exports = async (browser, origin) => {
  const hosted = origin+'/library/#'+id
  for (const intent of ['follow','scroll','search']) await delayedRail(browser,hosted,intent)
  const offline = pathToFileURL(path.join(__dirname,'..','out','library.html')).href+'#'+id
  const page = await browser.newPage({viewport})
  try {
    await page.goto(offline)
    await settled(page)
    assert.equal(page.url(),offline)
    assert(await entryInView(page),'The downloaded library opens at the entry')
  } finally { await page.close() }
  console.log('SITE_LIBRARY_FRAGMENT_OK visible deep links preserve deliberate scroll and search')
}
