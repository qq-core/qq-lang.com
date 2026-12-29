const assert = require('node:assert/strict')
const siteServer = require('./site_server.cjs')

module.exports = async function gameDownload(browser,root) {
  const gamePath = '/dead-shift.js'
  let incomplete
  const server = siteServer(root,(pathname,res) => {
    if (pathname !== gamePath || incomplete) return false
    incomplete = res
    const start = 'window.incompleteGameRan = true\n'
    res.writeHead(200,{'Content-Type':'text/javascript','Content-Length':start.length+32})
    res.write(start)
    return true
  })
  const page = await browser.newPage()
  const gameAsset = event => new URL(event.url()).pathname === gamePath
  // Chromium can retry a GET on a new connection without a new page request.
  let requests = 0
  page.on('request',req => { if (gameAsset(req)) requests++ })
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    await page.addInitScript(() => {
      const schedule = window.setTimeout
      window.setTimeout = (callback,delay,...args) => {
        if (delay === 30_000) window.expireDownload = () => callback(...args)
        return schedule(callback,delay,...args)
      }
    })
    await page.goto('http://127.0.0.1:'+server.address().port+'/play/')
    const response = page.waitForResponse(gameAsset)
    await page.locator('#open-game').press('Enter')
    await response
    assert.equal(await page.locator('#shift').getAttribute('aria-busy'),'true')
    await page.evaluate(() => window.expireDownload?.())
    const retry = page.getByRole('button',{name:'Try again',exact:true})
    await retry.waitFor({timeout:3000})
    assert.equal(await page.locator('#shift').getAttribute('aria-busy'),null)
    assert.equal(requests,1)
    await retry.press('Enter')
    const frame = page.locator('#shift iframe:not(.pending)')
    const diagnostic = page.locator('#shift #diagnostic:visible')
    await frame.or(diagnostic).or(retry).waitFor()
    if (!await frame.isVisible()) {
      const error = await retry.isVisible() ? page.locator('#shift') : diagnostic
      assert.fail(await error.innerText())
    }
    assert.equal(requests,2)
    assert(incomplete.destroyed)
    assert.equal(await page.evaluate(()=>window.incompleteGameRan),undefined)
    console.log('SITE_DEAD_SHIFT_DOWNLOAD_OK incomplete download stops and retry opens the game')
  } finally {
    await page.close()
    server.closeAllConnections()
    server.close()
  }
}
