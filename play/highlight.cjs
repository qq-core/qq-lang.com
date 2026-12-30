const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async (browser,origin) => {
  const end = 'end\\'
  const text = ['start','else // text <&>',end].join('\n')
  const source = 'const SAMPLE=r"'+text+'"\nmain() uses io: puts(SAMPLE)'
  const offline = pathToFileURL(path.join(__dirname,'..','out','play.html')).href
  for (const url of [origin+'/play/',offline]) {
    const page = await browser.newPage()
    try {
      await page.goto(url)
      await page.locator('#source').fill(source)
      const syntax = page.locator('#syntax')
      assert.equal(await syntax.textContent(),source+'\n')
      assert.deepEqual(await syntax.locator(':scope > .str').allTextContents(),['r"start','else // text <&>',end+'"'])
      assert.deepEqual(await syntax.locator(':scope > .kw').allTextContents(),['const','uses','io'])
      await page.locator('#run').click()
      await page.waitForSelector('#run:not(.busy)')
      assert.equal(await page.locator('#out').textContent(),text)

      const literal = 'r##"{"shade":"#321"}\n// still text"##'
      await page.locator('#source').fill('main() uses io: puts('+literal+') // done')
      assert.deepEqual(await syntax.locator(':scope > .str').allTextContents(),literal.split('\n'))
      assert.deepEqual(await syntax.locator(':scope > .com').allTextContents(),['// done'])

      await page.locator('#open-game').click()
      const game = page.locator('qq-game')
      await game.getByRole('tab',{name:'shaders.qq'}).click()
      const colored = game.locator('.sheet:visible pre > span > .str').filter({hasText:'gl_Position=vec4(v,1,1);'})
      assert(await colored.count(), 'The shader declaration is inside a qq raw string.')
    } finally { await page.close() }
  }
  console.log('SITE_RAW_HIGHLIGHT_OK raw strings keep their source rows in both editors')
}
