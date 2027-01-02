const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

module.exports = async function benchmarks(page, origin, output) {
  let terrainRequests = 0
  const countTerrain = r => { if (new URL(r.url()).pathname.endsWith('/terrain.js')) terrainRequests++ }
  page.on('request',countTerrain)
  const snapshot = JSON.parse(fs.readFileSync(path.join(output,'results.json'),'utf8'))
  const labels = ['qq','Rust','Go','Python']
  const jobs = ['reports','stacks','terrain']
  const count = n=>n.toLocaleString('en-US')
  const runtime = p=>{
    const sorted = p.ns.toSorted((a,b)=>a-b)
    return (Math.round((sorted[5]+sorted[6])/20000)/100).toFixed(2)
  }
  const tokens = p=>count(p.qq_pretty_prod_o200k ?? p.prod_o200k)
  await page.goto(origin+'/benchmarks/?versus=Go#re%70orts')
  assert(await page.locator('#reports:target ~ .program-source [data-panel=Go]').isVisible())
  await page.goto(origin+'/')
  assert(await page.isVisible('#benchmarks'))
  for (const lang of labels.slice(1)) {
    await page.click('.match [data-show='+lang+']')
    const table = page.locator('#benchmarks [role=table]:visible')
    assert.deepEqual(await table.locator('[role=rowheader]').allTextContents(),[lang,'qq'])
    assert.deepEqual(await table.locator('[role=cell]').allTextContents(),[lang,'qq'].flatMap(label=>{
      const p = snapshot.tasks.reports.programs[label]
      return [runtime(p)+' ms',tokens(p)]
    }))
  }
  await page.locator('.sample-text a:visible').click()
  await page.waitForSelector('#reports ~ .program-source [data-panel=Python]')
  await page.goBack()
  assert(await page.locator('#benchmarks [data-panel=Python] [role=table]').isVisible())
  await page.goForward()
  await page.waitForSelector('#reports ~ .program-source [data-panel=Python]')
  await page.click('#reports ~ .program-source [data-show=Go]')
  assert.equal(new URL(page.url()).searchParams.get('versus'),'Python')
  assert.deepEqual(await page.locator('.program-source [aria-pressed=true]').allTextContents(),['Go','Python','Python'])
  assert.equal(await page.locator('details:has(> #method) a[href*="/tree/"]').getAttribute('href'),
    'https://github.com/qq-core/qq/tree/'+snapshot.compiler_revision)
  const command = (await page.locator('details:has(> #method) pre code').textContent()).split('\n').at(-1)
  const go = 'GOTOOLCHAIN='+snapshot.versions.Go
  const runner = `python3 -B bench/apps/run.py --runs ${snapshot.method.runs}`
  assert.equal(command,`${go} taskset -c ${snapshot.method.cpu_affinity[0]} ${runner} --rss --json`)
  const omit = await page.locator('details:has(> #method) .fine code').allTextContents()
  const mac = omit.reduce((line,part)=>line.replace(part+' ',''),command)
  assert.equal(mac,`${go} ${runner} --json`)
  assert.match(await page.locator('details:has(> #method)').textContent(),/qq build --release/)
  assert.match(await page.locator('details:has(> #runners) a').getAttribute('href'),/\/bench\/apps\/README\.md#separate-runners$/)
  await require('./benchmark_pilot.cjs')(page)
  for (const [name,measure] of [['Run time',runtime],['Source tokens',tokens],['Peak memory',p=>count(p.peak_kib)]]) {
    await page.click('#programs [data-show="'+name+'"]')
    const table = page.locator('#programs table:visible')
    assert.deepEqual(await table.locator('tbody th').allTextContents(),labels)
    assert.deepEqual(await table.locator('tbody td').allTextContents(),
      labels.flatMap(lang=>jobs.map(job=>measure(snapshot.tasks[job].programs[lang]))))
  }
  for (const job of jobs) {
    const section = page.locator('details:has(> #'+job+')')
    assert.deepEqual(await section.locator('tbody th').allTextContents(),labels)
    assert.equal(await section.locator('circle').count(),labels.length*snapshot.method.runs)
    assert.deepEqual(await section.locator('.side-by-side pre code').allTextContents(),labels.map(lang=>snapshot.sources[job][lang]))
  }
  await page.waitForLoadState('load')
  assert.equal(terrainRequests,0)
  // Stop loading just after the map script arrives. The embedded grid should still work.
  await page.evaluate(()=>{
    const src = new URL(document.getElementById('terrain').closest('details').dataset.src,document.baseURI).href
    document.addEventListener('load',function stop(event) {
      if (event.target.src!==src) return
      document.removeEventListener('load',stop,true)
      window.stop()
      window.stoppedTerrain = true
    },true)
  })
  await page.locator('#programs a[href$="#terrain"]:visible').click()
  await page.waitForSelector('#terrain-map')
  assert(await page.evaluate(()=>window.stoppedTerrain))
  assert.equal(terrainRequests,1)
  page.off('request',countTerrain)
  const map = page.locator('#terrain-map')
  for (const [key,route] of [
    ['ArrowUp','(767, 510) · 1,291 steps · cost 2,354'],
    ['Home','(0, 0) · 0 steps · cost 0'],
    ['ArrowRight','(1, 0) · 1 step · cost 3'],
    ['End','(767, 511) · 1,290 steps · cost 2,351']
  ]) {
    await map.press(key)
    assert.equal(await page.textContent('#route'),route)
  }
  await require('./agent_trials.cjs')(page,output)
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
}
