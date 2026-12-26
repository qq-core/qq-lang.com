const assert = require('node:assert/strict')
const path = require('node:path')
const siteServer = require('./site_server.cjs')
const sample = word => 'main() uses io:\n puts("'+word+' read")'

async function stopDownload(browser) {
  const compiler = /\/compiler(?:-characters)?\.wasm$/
  let incomplete
  const server = siteServer(path.resolve(__dirname,'..'),(pathname,res) => {
    if (!compiler.test(pathname) || incomplete) return false
    incomplete = res
    res.writeHead(200,{'Content-Type':'application/wasm','Content-Length':64})
    res.write(Buffer.from([0,97,115,109,1,0,0,0]))
    return true
  })
  const page = await browser.newPage()
  // A browser can retry a GET on another connection without a second fetch.
  let requests = 0
  page.on('request',req => { if (compiler.test(new URL(req.url()).pathname)) requests++ })
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    await page.goto('http://127.0.0.1:'+server.address().port+'/play/')
    const source = page.locator('#source'), run = page.locator('#run')
    const result = word => page.waitForFunction(word => document.getElementById('out').textContent===word+' read',word,{timeout:8000})
    await source.fill(sample('before stop'))
    const response = page.waitForResponse(res=>compiler.test(new URL(res.url()).pathname))
    await run.press('Enter')
    await response
    await run.press('Enter')
    assert.equal(await page.locator('#out').textContent(),'Program stopped.')
    await source.fill(sample('after stop'))
    await run.press('Enter')
    await result('after stop')
    assert(incomplete.destroyed)
    await source.fill(sample('cached compiler'))
    await run.press('Enter')
    await result('cached compiler')
    assert.equal(requests,2)
    console.log('SITE_COMPILER_STOP_OK Stop cancels the unfinished download and Run reuses the replacement')
  } finally {
    await page.close()
    server.closeAllConnections()
    server.close()
  }
}

async function retryAssets(browser,origin) {
  const page = await browser.newPage()
  let release
  const stalled = new Promise(resolve => { release = resolve })
  const tries = new Map()
  try {
    await page.addInitScript(() => {
      const schedule = window.setTimeout
      window.setTimeout = (fn,ms,...args) => schedule(fn,ms===30_000 ? 600 : ms,...args)
    })
    await page.route(/\/(reader|compiler(?:-characters)?)\.wasm\b/, async route => {
      const file = new URL(route.request().url()).pathname
      const previous = tries.get(file) || 0
      tries.set(file,previous+1)
      if (previous) return route.continue()
      await stalled
      await route.abort().catch(()=>{})
    })
    await page.goto(origin+'/play/')
    const source = page.locator('#source')
    await source.fill(sample('retry'))
    await page.locator('[data-style="3"]').click()
    await page.locator('#run').click()
    await page.waitForFunction(() => /Could not load the qq compiler/.test(document.getElementById('out').textContent),null,{timeout:4000})
    await page.waitForFunction(() => /^Reading paused/.test(document.getElementById('reading').textContent),null,{timeout:4000})
    assert.equal(await page.locator('#reading').getAttribute('aria-busy'),'false')
    assert.equal(await page.locator('#read-status').textContent(),'')
    await source.fill(sample('recovered'))
    await page.locator('#run').click()
    await page.waitForFunction(() => document.getElementById('out').textContent==='recovered read',null,{timeout:8000})
    await page.waitForFunction(() => /func main[\s\S]+recovered read/.test(document.getElementById('reading').textContent),null,{timeout:8000})
    assert.equal(tries.size,2)
    assert.deepEqual([...tries.values()],[2,2])
    console.log('SITE_ASSET_RETRY_OK stalled compiler and reader downloads recover without reload')
  } finally { release(); await page.close() }
}

module.exports = async function readQueue(browser,origin) {
  await stopDownload(browser)
  await retryAssets(browser,origin)
  const page = await browser.newPage({viewport:{width:320,height:820}})
  try {
    await page.route(/\/read-worker\.js\b/, async route => {
      const response = await route.fetch()
      await route.fulfill({response,body:(await response.text())+`
const read = self.onmessage
let resume
const held = new Promise(resolve => { resume = resolve })
self.onmessage = e => e.data.resume ? resume() : held.then(() => read(e))`})
    })
    await page.goto(origin+'/play/')
    const reading = page.locator('#reading'), status = page.locator('#read-status')
    await page.evaluate(async () => { await document.fonts.ready })
    const toolbar = () => page.locator('.reading .tools button').evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().toJSON()))
    const original = await reading.textContent(), positions = await toolbar()
    await page.evaluate(() => {
      const start = project, post = Worker.prototype.postMessage
      window.reads = {attempts:0,posts:[]}
      window.project = async id => { await start(id); reads.attempts++ }
      Worker.prototype.postMessage = function(data,...args) {
        if (data.id) {
          reads.posts.push([data.source,data.style])
          reads.resume = () => post.call(this,{resume:true})
        }
        return post.call(this,data,...args)
      }
    })
    for (const [i,word] of ['first','middle','latest'].entries()) {
      await page.locator('#source').evaluate((source,[text,style]) => {
        source.value = text
        source.dispatchEvent(new InputEvent('input'))
        if (style !== 1) document.querySelector('[data-style="'+style+'"]').click()
      },[sample(word),i+1])
      // Let each read reach the queue before replacing it with the next edit.
      await page.waitForFunction(attempts=>reads.attempts>=attempts,i+1,{timeout:5000})
      if (i === 0) {
        assert.equal(await reading.textContent(),original)
        assert.equal(await reading.getAttribute('aria-busy'),'true')
        assert.equal(await status.textContent(),'Updating…')
        assert.deepEqual(await toolbar(),positions)
      }
    }
    assert.deepEqual(await page.evaluate(()=>reads.posts),[[sample('first'),1]])
    await page.evaluate(()=>reads.resume())
    await page.waitForFunction(()=>reads.posts.length>=2,null,{timeout:5000})
    assert.deepEqual(await page.evaluate(()=>reads.posts),[[sample('first'),1],[sample('latest'),3]])
    await page.waitForFunction(()=>/func main[\s\S]+latest read/.test(document.getElementById('reading').textContent),null,{timeout:5000})
    assert.equal(await reading.getAttribute('aria-busy'),'false')
    assert.equal(await status.textContent(),'')
    console.log('SITE_READER_QUEUE_OK pending edits mark the previous reading until the latest one arrives')
  } finally { await page.close() }
}
