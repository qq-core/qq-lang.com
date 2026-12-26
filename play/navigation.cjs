const assert = require('node:assert/strict')

async function skip(page) {
  const url = page.url()
  await page.locator('.skip').focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.locator(':focus').getAttribute('id'),'main')
  assert.equal(page.url(),url)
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
}
