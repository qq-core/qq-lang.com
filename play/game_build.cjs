const assert = require('node:assert/strict')

module.exports = async function staleGameBuild(page, game, frame) {
  await game.getByRole('tab',{name:'sound.qq'}).click()
  const sound = game.locator('.sheet:visible textarea'), rebuild = game.locator('#rebuild')
  const original = await sound.inputValue()
  await page.evaluate(() => {
    const run = runProgram
    window.runProgram = async (...args) => {
      window.runProgram = run
      const result = await run(...args)
      await new Promise(resolve => { window.heldGameBuild = {result,resolve} })
      return result
    }
  })
  await sound.fill(original+'\nextra() int: missing_value\n')
  await rebuild.click()
  await page.waitForFunction(() => window.heldGameBuild)
  assert.match(await page.evaluate(() => heldGameBuild.result.stderr),/sound\.qq:.*missing_value/s)
  const next = original+'\n// Latest draft\n'
  await sound.fill(next)
  await page.evaluate(() => heldGameBuild.resolve())
  await game.locator('#rebuild:enabled').waitFor()
  assert(await game.locator('#error').isHidden(),'An earlier build should not report an error on the new draft')
  assert.equal(await game.locator('#status').getAttribute('data-state'),'edit')
  assert.equal(await sound.inputValue(),next)
  assert(await frame.evaluate(f => f.isConnected))
  await sound.fill(original)
  await game.locator('#status[data-state=ready]').waitFor()
  console.log('SITE_DEAD_SHIFT_BUILD_OK old diagnostics stay with their source')
}
