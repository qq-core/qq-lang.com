const assert = require('node:assert/strict')
const sample = word => 'main() uses io:\n puts("'+word+' read")'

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
  await retryAssets(browser,origin)
  const page = await browser.newPage()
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
        document.querySelector('[data-style="'+style+'"]').click()
      },[sample(word),i+1])
      // Let each read reach the queue before replacing it with the next edit.
      await page.waitForFunction(attempts=>reads.attempts>=attempts,i+1,{timeout:5000})
    }
    assert.deepEqual(await page.evaluate(()=>reads.posts),[[sample('first'),1]])
    await page.evaluate(()=>reads.resume())
    await page.waitForFunction(()=>reads.posts.length>=2,null,{timeout:5000})
    assert.deepEqual(await page.evaluate(()=>reads.posts),[[sample('first'),1],[sample('latest'),3]])
    await page.waitForFunction(()=>/func main[\s\S]+latest read/.test(document.getElementById('reading').textContent),null,{timeout:5000})
  } finally { await page.close() }
}
