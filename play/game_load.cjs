const assert = require('node:assert/strict')
const siteServer = require('./site_server.cjs')

module.exports = async function gameDownload(browser,root) {
  let requests = 0, incomplete, sent
  const started = new Promise(resolve=>{sent = resolve})
  const server = siteServer(root,(pathname,res) => {
    if (pathname !== '/dead-shift.js' || ++requests !== 1) return false
    incomplete = res
    const start = 'window.incompleteGameRan = true\n'
    res.writeHead(200,{'Content-Type':'text/javascript','Content-Length':start.length+32})
    res.write(start,sent)
    return true
  })
  const page = await browser.newPage()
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
    const request = page.waitForRequest(req=>new URL(req.url()).pathname==='/dead-shift.js')
    await page.locator('#open-game').press('Enter')
    await request
    await started
    assert.equal(await page.locator('#shift').getAttribute('aria-busy'),'true')
    await page.evaluate(() => window.expireDownload?.())
    const retry = page.getByRole('button',{name:'Try again',exact:true})
    await retry.waitFor({timeout:3000})
    assert.equal(await page.locator('#shift').getAttribute('aria-busy'),null)
    await retry.press('Enter')
    await page.locator('#shift iframe:not(.pending)').waitFor()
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
