const assert = require('node:assert/strict')

module.exports = async function rotatePlayer(page,game) {
  const handle = await game.locator('iframe').elementHandle()
  const player = await handle.contentFrame()
  const dimensions = () => {
    const canvas = document.getElementById('overlay')
    return [canvas.width,canvas.height]
  }
  const backing = await player.evaluate(dimensions)
  await game.locator('#stretch').tap()
  await player.waitForFunction(() => innerWidth===1,undefined,{polling:50})
  // A hidden iframe can defer its resize event.
  await player.evaluate(() => dispatchEvent(new Event('resize')))
  assert.deepEqual(await player.evaluate(dimensions),backing,'The hidden HUD should keep its canvas size')

  // Wait for the original renderer to apply the resize.
  await page.setViewportSize({width:390,height:844})
  await game.locator('#stretch[aria-pressed=false]').waitFor({state:'attached'})
  await handle.scrollIntoViewIfNeeded()
  await player.waitForFunction(() => {
    const canvas = document.getElementById('screen')
    return innerWidth>1 && innerHeight>1 && canvas.height>0 &&
      Math.abs(canvas.width/canvas.height-innerWidth/innerHeight)<.01
  })
  assert.notDeepEqual(await player.evaluate(dimensions),backing)
  assert(await game.locator('#error').isHidden())

  // Editing below the canvas can leave the entire player above the viewport.
  const rebuild = game.locator('#rebuild')
  await rebuild.evaluate(button=>button.scrollIntoView({block:'start'}))
  await rebuild.tap()
  await page.waitForFunction(frame=>!frame.isConnected,handle)
  await game.locator('#status[data-state=ready]').waitFor()
  assert(await game.locator('#error').isHidden())
  console.log('SITE_DEAD_SHIFT_ROTATION_OK hidden HUD, live resize and rebuild')
  return game.locator('iframe').elementHandle()
}
