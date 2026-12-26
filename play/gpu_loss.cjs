const assert = require('node:assert/strict')

module.exports = async function checkDeviceRecovery(page,name,id,mode) {
  await page.evaluate(async () => {
    // Hold reacquisition while the test observes the software fallback.
    window.siteDeviceGate = new Promise(release => { window.siteReleaseDevice = release })
    const original = siteDevices.at(-1)
    original.destroy()
    await original.lost
  })
  if (name === 'orbit') await page.locator('#step').click()
  else {
    // A single callback renders fallback and starts asynchronous reacquisition.
    await page.locator(id).evaluate(e => e.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,isPrimary:true,clientX:e.getBoundingClientRect().x+20,clientY:e.getBoundingClientRect().y+20})))
  }
  await page.waitForFunction(() => window.siteReplacementRequested)
  assert.equal(await mode(),'canvas2d')
  await page.evaluate(() => { siteReleaseDevice(); delete window.siteDeviceGate })
  await page.waitForFunction(() => siteDevices.length > 1)
  // Pipeline preparation follows requestDevice completion.
  await page.waitForFunction(selector => {
    const e = document.querySelector(selector)
    e.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,isPrimary:true,clientX:e.getBoundingClientRect().x+20,clientY:e.getBoundingClientRect().y+20}))
    if (selector === '#particle-field') document.getElementById('step').click()
    const s = document.getElementById(selector === '#ui' ? 'status' : 'orbit-status')
    return s.dataset.backend === 'webgpu' || /webgpu/.test(s.textContent)
  }, id)
  assert.equal(await mode(),'webgpu')
}
