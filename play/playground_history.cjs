const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

async function check(page, examples) {
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const links = 'main() uses io: puts("Links draft")'
  const packet = 'main() uses io: puts("Packet draft")'
  const source = page.locator('#source')
  const game = page.locator('qq-game')
  const expanded = page.locator('body.expanded')
  const opener = page.getByRole('button',{name:'Open the playground'})
  const pickPacket = page.locator('[data-example=packet]')
  const focus = () => page.evaluate(()=>document.activeElement.id)
  const example = () => new URL(page.url()).searchParams.get('example')
  const open = () => opener.press('Enter')
  const play = () => page.locator('article .doc-top').getByRole('link',{name:'Playground'}).click()
  const hide = () => expanded.waitFor({state:'detached',timeout:5000})
  const show = () => expanded.waitFor({timeout:5000})

  await page.goto(examples)
  await play()
  await source.fill(links)
  await open()
  await pickPacket.press('Enter')
  await source.fill(packet)
  await page.goBack()
  await hide()
  assert.equal(await source.inputValue(),links)
  await page.goForward()
  await show()
  assert.equal(await source.inputValue(),packet)

  await source.press('Escape')
  await hide()
  assert.equal(await focus(),'expand')
  assert.equal(example(),'packet')
  assert.equal(await source.inputValue(),packet)
  await page.goForward()
  await show()
  assert.equal(await focus(),'source')
  assert.equal(await source.inputValue(),packet)

  await page.locator('#open-game').press('Enter')
  await game.waitFor()
  await page.keyboard.press('Escape')
  await hide()
  assert.equal(example(),'dead-shift')
  assert.equal(await focus(),'shift')
  await page.goForward()
  await show()
  assert.equal(await game.isVisible(),true)
  await pickPacket.press('Enter')
  assert.equal(await source.inputValue(),packet)
  await page.getByRole('button',{name:'Close the playground'}).press('Enter')
  await hide()
  await page.goBack()
  assert.equal(page.url(),examples)

  // Reloading an expanded entry starts a different document.
  await play()
  await open()
  await pickPacket.press('Enter')
  await page.reload()
  await show()
  await source.fill(packet)
  const started = await page.evaluate(()=>performance.timeOrigin)
  await source.press('Escape')
  await hide()
  assert.equal(await page.evaluate(()=>performance.timeOrigin),started)
  assert.equal(example(),'packet')
  assert.equal(await source.inputValue(),packet)
  await page.goForward()
  assert.equal(await expanded.count(),0)
  assert.deepEqual(errors,[])
}

module.exports = async (browser, origin) => {
  const editions = [
    origin+'/examples/',
    origin+'/offline/examples.html',
    pathToFileURL(path.join(__dirname,'..','out','examples.html')).href
  ]
  for (const examples of editions) {
    const page = await browser.newPage({viewport:{width:375,height:700}})
    try { await check(page,examples) }
    finally { await page.close() }
  }
  console.log('SITE_PLAYGROUND_HISTORY_OK explicit close, drafts, Forward, game and reload in three editions')
}
