const assert = require('node:assert/strict')

async function holdBuild(page, rebuild) {
  await page.evaluate(() => {
    const run = runProgram
    window.heldGameBuild = null
    window.runProgram = async (...args) => {
      window.runProgram = run
      const result = await run(...args)
      await new Promise(resolve => { window.heldGameBuild = {result,resolve} })
      return result
    }
  })
  await rebuild.click()
  await page.waitForFunction(() => window.heldGameBuild)
  return page.evaluate(() => {
    const {ok,stderr} = heldGameBuild.result
    return {ok,stderr}
  })
}

module.exports = async function staleGameBuild(page, game, frame) {
  const rebuild = game.locator('#rebuild'), ready = game.locator('#status[data-state=ready]')
  async function checkDraft(editor, draft, state) {
    await page.evaluate(() => heldGameBuild.resolve())
    await game.locator('#rebuild:enabled').waitFor()
    assert(await game.locator('#error').isHidden(),'An earlier build should not report an error on the new draft')
    assert.equal(await game.locator('#status').getAttribute('data-state'),state)
    assert.equal(await editor.inputValue(),draft)
    assert.equal(await game.locator('iframe').count(),1)
    assert(await frame.evaluate(f => f.isConnected))
  }
  await game.getByRole('tab',{name:'sound.qq'}).click()
  const sound = game.getByRole('textbox',{name:'sound.qq source'})
  const originalSound = await sound.inputValue()
  await sound.fill(originalSound+'\nextra() int: missing_value\n')
  assert.match((await holdBuild(page,rebuild)).stderr,/sound\.qq:.*missing_value/s)
  const latestSound = originalSound+'\n// Latest draft\n'
  await sound.fill(latestSound)
  await checkDraft(sound,latestSound,'edit')
  await sound.fill(originalSound)
  await ready.waitFor()
  console.log('SITE_DEAD_SHIFT_BUILD_OK old diagnostics stay with their source')

  await game.getByRole('tab',{name:'game.qq'}).click()
  const source = game.getByRole('textbox',{name:'game.qq source'})
  const originalGame = await source.inputValue()
  const attach = /^ attach\(.*\)\n/m.exec(originalGame)
  assert(attach,'The game must attach the renderer')
  // A whole-file fill can repaint the editor for each inserted line.
  const start = attach.index, end = start+attach[0].length
  await source.focus()
  await source.evaluate((input,[from,to])=>input.setSelectionRange(from,to),[start,end])
  await source.press('Backspace')
  assert.equal(await source.inputValue(),originalGame.slice(0,start)+originalGame.slice(end))
  assert((await holdBuild(page,rebuild)).ok,'The edited game must compile before startup fails')
  await source.press('ControlOrMeta+z')
  await checkDraft(source,originalGame,'ready')
  console.log('SITE_DEAD_SHIFT_STARTUP_OK old startup failures stay with their source')

  await game.getByRole('tab',{name:'sound.qq'}).click()
  const brokenSound = originalSound+'\nextra() int uses io:\n puts("é🍐'+' word'.repeat(36)+'"); return missing_value\n'
  await sound.fill(brokenSound)
  await game.getByRole('tab',{name:'game.qq'}).click()
  await source.focus()
  await source.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length))
  await page.keyboard.insertText('\nstep_count() int: missing_steps\n')
  await rebuild.click()
  await game.locator('#error:visible').waitFor()
  const diagnostic = await game.locator('#diagnostic').textContent()
  assert.match(diagnostic,/sound\.qq:.*missing_value/s)
  assert(await frame.evaluate(f => f.isConnected))
  const previous = await frame.contentFrame()
  await previous.evaluate(()=>parent.postMessage({game:'error',error:'Graphics stopped responding.'},'*'))
  await game.locator('iframe').waitFor({state:'detached'})
  assert.equal(await game.locator('#diagnostic').textContent(),diagnostic)
  assert.equal(await game.locator('#status').textContent(),'Build failed')
  assert(await game.locator('#boot').isVisible(),'Show the rebuild instructions after the previous game stops')
  const help = game.locator('#diagnostic a')
  assert.deepEqual(await help.allTextContents(),['E108','E108'])
  const links = game.locator('#diagnostic button')
  assert.deepEqual(await links.allTextContents(),diagnostic.match(/^\w+\.qq:\d+:\d+/gm))
  await links.filter({hasText:'sound.qq:'}).press('Enter')
  const selected = input => input.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd))
  assert.equal(await selected(sound),'missing_value')
  assert(await sound.evaluate(el=>el.scrollLeft>0),'Reveal the name on a long line')
  await links.filter({hasText:'game.qq:'}).click()
  assert.equal(await selected(source),'missing_steps')
  console.log('SITE_DEAD_SHIFT_POSITION_OK both files and Unicode before a diagnostic')
}
