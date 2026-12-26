const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

async function skip(page) {
  const url = page.url()
  await page.locator('.skip').focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.locator(':focus').getAttribute('id'),'main')
  assert.equal(page.url(),url)
}

async function librarySearch(browser, origin) {
  const page = await browser.newPage({viewport:{width:320,height:900}})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const filter = page.locator('#filter')
  const take = 'std/bytes.Reader.take', xml = 'std/xml.normalize_text'
  const query = () => page.evaluate(()=>new URLSearchParams(location.search).get('q'))
  const row = id => page.locator('[id="'+id+'"]')
  try {
    await page.goto(origin+'/docs/')
    const find = page.getByRole('searchbox',{name:'Module or function'})
    await find.fill(take)
    await Promise.all([page.waitForURL(url=>url.searchParams.get('q')===take),find.press('Enter')])
    assert.equal(await row('bytes.Reader.take').isVisible(),true)
    const entries = await page.evaluate(()=>history.length)
    await filter.fill(xml)
    assert.equal(await query(),xml)
    assert.equal(await page.evaluate(()=>history.length),entries)
    await page.reload()
    assert.equal(await filter.inputValue(),xml)
    assert.equal(await row('xml.normalize_text').isVisible(),true)

    await page.evaluate(()=>{location.hash='bytes.Reader.take_str'})
    await row('bytes.Reader.take_str').waitFor({state:'visible'})
    await filter.fill(take)
    assert.equal(await page.evaluate(()=>location.hash),'')
    await page.goBack()
    await page.waitForFunction(value=>document.getElementById('filter').value===value,xml)
    assert.equal(await row('xml.normalize_text').isVisible(),true)
    await page.goForward()
    await page.waitForFunction(value=>document.getElementById('filter').value===value,take)
    assert.equal(await row('bytes.Reader.take').isVisible(),true)
    await filter.fill('')
    assert.equal(await query(),null)

    await page.goto(pathToFileURL(path.join(__dirname,'..','out','library.html')).href)
    await filter.fill(xml)
    assert.equal(await query(),xml)
    await page.reload()
    assert.equal(await row('xml.normalize_text').isVisible(),true)
    assert.deepEqual(errors,[])
    console.log('SITE_LIBRARY_OK reload, history, symbol links and offline search')
  } finally { await page.close() }
}

module.exports = async (browser, origin) => {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const source = page.locator('#source')
  const links = 'main() uses io: puts("Links draft")'
  const packet = 'main() uses io: puts("Packet draft")'
  await page.goto(origin+'/play/')
  await source.fill(links)
  await page.click('#expand')
  await page.click('[data-example=packet]')
  await source.fill(packet)
  await page.goBack()
  assert.equal(page.url(),origin+'/play/')
  assert.equal(await source.inputValue(),links)
  await page.goForward()
  assert.equal(await source.inputValue(),packet)
  for (const route of ['/?example=packet','/play/?example=packet']) {
    await page.goto(origin+route)
    await source.fill(packet)
    await skip(page)
    assert.equal(await source.inputValue(),packet)
  }
  await page.goto(origin+'/benchmarks/?versus=python')
  await skip(page)
  assert.deepEqual(errors,[])
  await page.close()

  const plain = await browser.newPage({javaScriptEnabled:false})
  await plain.goto(origin+'/play/')
  await plain.locator('.skip').focus()
  await plain.keyboard.press('Enter')
  await plain.waitForURL(origin+'/play/#main')
  await plain.close()

  const offline = await browser.newPage({viewport:{width:768,height:900}})
  const offlineErrors = []
  offline.on('pageerror',error=>offlineErrors.push(error.message))
  try {
    const editor = offline.locator('#source')
    for (const home of [true,false]) {
      const filename = home ? 'index.html' : 'play.html'
      const file = pathToFileURL(path.join(__dirname,'..','out',filename))
      await offline.goto(file.href+(home?'#play':''))
      await editor.fill(links)
      const entries = await offline.evaluate(()=>history.length)
      await offline.locator('#expand').click()
      assert.equal(await offline.evaluate(()=>history.length),entries+1)
      await offline.locator('[data-example=packet]').click()
      await editor.fill(packet)
      await offline.goBack()
      assert.equal(await editor.inputValue(),links)
      await offline.goForward()
      assert.equal(await editor.inputValue(),packet)
      const url = new URL(offline.url())
      assert.equal(url.pathname,file.pathname)
      assert.equal(url.searchParams.get('example'),'packet')
    }
    assert.deepEqual(offlineErrors,[])
    console.log('SITE_OFFLINE_NAV_OK home and playground retain drafts')
  } finally { await offline.close() }
  await librarySearch(browser,origin)
}
