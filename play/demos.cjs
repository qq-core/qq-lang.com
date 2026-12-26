// Check generated online and offline demos with headless Chromium.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const flame = require('./flame.cjs')
const rawHighlight = require('./highlight.cjs')
const navigation = require('./navigation.cjs')
const readQueue = require('./reader_queue.cjs')
const gameDownload = require('./game_load.cjs')
const {chromium} = require(process.argv[2] || 'playwright')
const root = path.resolve(__dirname, '..')
const server = require('./site_server.cjs')(root)

const checkDeviceRecovery = require('./gpu_loss.cjs')

async function run(browser, name, gpu, offline, origin) {
  const page = await browser.newPage({viewport:{width:1024,height:1080}})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(({gpu}) => {
    window.siteDevices = []
    window.siteCopies = 0
    if (gpu) {
      const request = GPUAdapter.prototype.requestDevice
      GPUAdapter.prototype.requestDevice = async function(...args) {
        if (window.siteDeviceGate) {
          window.siteReplacementRequested = true
          await window.siteDeviceGate
        }
        const device = await request.apply(this,args)
        siteDevices.push(device)
        return device
      }
    } else Object.defineProperty(navigator,'gpu',{value:undefined})
    const drawImage = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function(...a) { siteCopies++; return drawImage.apply(this,a) }
  }, {gpu})
  const url = offline === 'file' ? pathToFileURL(path.join(root,'out',name+'.html')).href
    : origin + (offline ? '/offline/'+name+'.html' : '/'+name+'/')
  await page.goto(url)
  const id = name === 'orbit' ? '#particle-field' : '#ui'
  const status = name === 'orbit' ? '#orbit-status' : '#status'
  await page.waitForFunction(selector => {
    const e = document.querySelector(selector)
    return e && (e.dataset.backend || e.textContent.includes('WEB_UI_OK'))
  }, status)
  const mode = () => page.locator(status).evaluate(e => e.dataset.backend || (/webgpu/.test(e.textContent) ? 'webgpu' : 'canvas2d'))
  assert.equal(await mode(), gpu ? 'webgpu' : 'canvas2d')
  await page.locator(id).evaluate(e => { window.original = e; window.savedChildren = [...e.querySelectorAll('*')] })
  assert.equal(await page.locator(id+' canvas').count(),2)
  assert.equal(await page.locator('title').textContent(), name === 'orbit' ? 'Orbit lab · qq' : 'Reflected UI · qq')
  const links = await page.locator('body > div a').evaluateAll(els => els.map(e => ({text:e.textContent,href:e.href})))
  assert.equal(links.length,2)
  assert(links[1].href.endsWith('examples'+(offline?'.html':'/')+'#'+(name==='orbit'?'move-96-bodies-under-gravity':'edit-controls-generated-from-types')),JSON.stringify(links))
  if (name === 'orbit') {
    await page.locator('#pause').click()
    const before = await page.locator(status).getAttribute('data-ticks')
    await page.locator('#step').click()
    assert.equal(Number(await page.locator(status).getAttribute('data-ticks')),Number(before)+1)
    await page.locator('#preset').click()
    assert.equal(Number(await page.locator(status).getAttribute('data-preset')),1)
  }
  const gesture = async () => {
    const box = await page.locator(id).boundingBox()
    await page.mouse.click(box.x+24,box.y+113)
  }
  if (name === 'ui') {
    const before = await page.locator(status).textContent()
    await gesture()
    assert.notEqual(await page.locator(status).textContent(),before)
  }
  if (gpu) await checkDeviceRecovery(page,name,id,mode)
  assert(await page.locator(id).evaluate(e => e === original && savedChildren.every((c,i) => c === [...e.querySelectorAll('*')][i])))
  assert.equal(await page.evaluate(() => siteCopies),0)
  assert.deepEqual(errors,[])
  console.log(`SITE_DEMO_OK demo=${name} gpu=${gpu} offline=${offline || false} copies=0`)
  await page.close()
}

async function wave(browser, offline, origin) {
  const page = await browser.newPage({viewport:{width:960,height:720}})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const url = offline === 'file' ? pathToFileURL(path.join(root,'out','wave.html')).href
    : origin + (offline ? '/offline/wave.html' : '/wave/')
  await page.goto(url)
  await page.waitForFunction(() => document.getElementById('status')?.textContent.includes('512 samples at 32 kHz'))
  assert.equal(await page.locator('title').textContent(), 'A4 waveform · qq')
  const canvas = page.locator('#wave')
  assert.equal(await canvas.getAttribute('role'), 'img')
  assert.match(await canvas.getAttribute('aria-label'), /440 Hz sine wave/)
  assert.equal(await canvas.evaluate(el => !!el.getContext('webgl2')), true)
  await page.getByRole('button', {name:'Play A4'}).click()
  await page.waitForFunction(() => document.getElementById('status')?.textContent.includes('Playing A4 at 440 Hz.'))
  assert.deepEqual(errors, [])
  console.log(`SITE_DEMO_OK demo=wave offline=${offline || false} samples=512 audio=playing`)
  await page.close()
}

async function narrow(browser, name, width, gpu, origin) {
  const page = await browser.newPage({viewport:{width,height:960}})
  const errors = []
  page.on('pageerror',e => errors.push(e.message))
  if (!gpu) await page.addInitScript(() => Object.defineProperty(navigator,'gpu',{value:undefined}))
  await page.goto(origin+'/'+name+'/')
  const id = name === 'orbit' ? '#particle-field' : '#ui'
  await page.waitForFunction(id => document.querySelector(id+' canvas[style*="visible"]'), id)
  const layout = await page.locator(id).evaluate(e => {
    const b = e.getBoundingClientRect(), child = [...e.querySelectorAll('canvas')].find(c => c.style.visibility === 'visible').getBoundingClientRect()
    return {overflow:document.documentElement.scrollWidth > innerWidth,width:b.width,height:b.height,childWidth:child.width,childHeight:child.height}
  })
  assert.equal(layout.overflow,false,JSON.stringify({name,width,layout}))
  assert(layout.width <= width)
  assert(Math.abs(layout.width-layout.childWidth)<.1 && Math.abs(layout.height-layout.childHeight)<.1,JSON.stringify(layout))
  if (name === 'orbit') {
    assert(Math.abs(layout.height/layout.width-520/840)<.001,JSON.stringify(layout))
    for (const button of await page.locator('#orbit-toolbar button').all()) {
      const box = await button.boundingBox()
      assert(box.x >= 0 && box.x+box.width <= width+.1,JSON.stringify(box))
    }
  }
  assert.deepEqual(errors,[])
  console.log(`SITE_NARROW_OK demo=${name} gpu=${gpu} viewport=${width}`)
  await page.close()
}

// Check what reaches the game when the frame gets touch events without pointer events.
async function touchDrag(page,frame) {
  const game=await frame.contentFrame()
  // Start can arrive before the parent sees the scrolled-in frame.
  const pause=pauseDemo=>frame.evaluate((f,pauseDemo)=>f.contentWindow.postMessage({pauseDemo},'*'),pauseDemo)
  await frame.scrollIntoViewIfNeeded()
  await game.evaluate(()=>new Promise(requestAnimationFrame))
  await pause(true)
  await game.locator('#action').tap()
  await pause(false)
  await game.evaluate(()=>{
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel']) {
      addEventListener(type,e=>e.stopImmediatePropagation(),true)
    }
  })
  // Only the sandboxed game has an opaque origin on the HTTP page.
  const player=page.workers().findLast(w=>w.url().startsWith('blob:null/'))
  const controls=(strafe,fire)=>player.evaluate(([x,f])=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error(`Missing strafe=${x} fire=${f}`)),3000)
    function check({data}){
      const direction=data[3]<-.9 ? -1 : data[3]
      if(direction!==x||data[6]!==f)return
      clearTimeout(timer)
      removeEventListener('message',check)
      resolve()
    }
    addEventListener('message',check)
  }),[strafe,fire])
  const stick=game.locator('#stick'), atRest=await stick.boundingBox()
  const area=await game.locator('#screen').boundingBox()
  const fire=await game.locator('#shoot').boundingBox()
  const cdp=await page.context().newCDPSession(page)
  const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const thumb={id:0,x:area.x+area.width*.44,y:area.y+area.height*.65}
  const trigger={id:1,x:fire.x+fire.width/2,y:fire.y+fire.height/2}
  await send('touchStart',[thumb])
  const start=await stick.boundingBox()
  assert(Math.abs(start.x+start.width/2-thumb.x)<1)
  await send('touchStart',[thumb,trigger])
  await send('touchMove',[{...thumb,x:area.x-5},trigger])
  await controls(-1,1)
  await send('touchEnd',[trigger])
  await controls(-1,0)
  await send('touchCancel',[])
  await controls(0,0)
  assert.deepEqual(await stick.boundingBox(),atRest)
  await cdp.detach()
  await game.locator('#hold').tap()
}

async function downloads(page, origin) {
  await page.goto(origin+'/')
  const download = page.locator('.release > a')
  assert.equal((await download.textContent()).trim(),'Download')
  const version = await page.locator('.release > code').textContent()
  assert.match(version,/^v\d+\.\d+\.\d+$/)
  await download.click()
  await page.waitForURL(origin+'/download/')
  const vsix = await page.locator('main a[href$=".vsix"]').getAttribute('href')
  assert(vsix.endsWith('/'+version+'/qq-'+version+'.vsix'))
  await page.locator('main a[href="editor/"]').click()
  assert.equal(await page.locator('article a[href$=".vsix"]').getAttribute('href'),vsix)
  for (const [style,keyword] of [['Go','func'],['JavaScript','function'],['Python','def']]) {
    await page.click('.paired [data-show='+style+']')
    assert((await page.locator('.paired [data-panel]:visible').textContent()).startsWith(keyword+' fib('))
  }
  await page.locator('article a[href*="examples/#where-did-the-time-go"]').click()
  await page.waitForSelector('#where-did-the-time-go[open]')
}

async function benchmarks(page, origin) {
  let terrainRequests = 0
  const countTerrain = r => { if (new URL(r.url()).pathname.endsWith('/terrain.js')) terrainRequests++ }
  page.on('request',countTerrain)
  const snapshot = JSON.parse(fs.readFileSync(path.join(root,'public/results.json'),'utf8'))
  const labels = ['qq','Rust','Go','Python']
  const jobs = ['reports','stacks','terrain']
  const count = n=>n.toLocaleString('en-US')
  const runtime = p=>{
    const sorted = p.ns.toSorted((a,b)=>a-b)
    return (Math.round((sorted[5]+sorted[6])/20000)/100).toFixed(2)
  }
  const tokens = p=>count(p.qq_pretty_prod_o200k ?? p.prod_o200k)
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
  await page.waitForSelector('#reports .program-source [data-panel=Python]')
  assert.equal(await page.locator('#method a[href*="/tree/"]').getAttribute('href'),
    'https://github.com/qq-core/qq/tree/'+snapshot.compiler_revision)
  const command = await page.locator('#method pre code').textContent()
  assert(command.includes(`GOTOOLCHAIN=${snapshot.versions.Go} taskset -c ${snapshot.method.cpu_affinity[0]} python3 -B bench/apps/run.py --runs ${snapshot.method.runs} --rss --json`))
  assert.match(await page.locator('#method').textContent(),/qq build --release/)
  assert.match(await page.locator('#runners a').getAttribute('href'),/\/bench\/apps\/README\.md#separate-runners$/)
  await require('./benchmark_pilot.cjs')(page)
  for (const [name,measure] of [['Run time',runtime],['Source tokens',tokens],['Peak memory',p=>count(p.peak_kib)]]) {
    await page.click('#programs [data-show="'+name+'"]')
    const table = page.locator('#programs table:visible')
    assert.deepEqual(await table.locator('tbody th').allTextContents(),labels)
    assert.deepEqual(await table.locator('tbody td').allTextContents(),
      labels.flatMap(lang=>jobs.map(job=>measure(snapshot.tasks[job].programs[lang]))))
  }
  for (const job of jobs) {
    const section = page.locator('#'+job)
    assert.deepEqual(await section.locator('tbody th').allTextContents(),labels)
    assert.equal(await section.locator('circle').count(),labels.length*snapshot.method.runs)
    assert.deepEqual(await section.locator('.side-by-side pre code').allTextContents(),labels.map(lang=>snapshot.sources[job][lang]))
  }
  await page.waitForLoadState('load')
  assert.equal(terrainRequests,0)
  await page.locator('#programs a[href$="#terrain"]:visible').click()
  await page.waitForSelector('#terrain-map')
  assert.equal(terrainRequests,1)
  page.off('request',countTerrain)
  await page.locator('#terrain-map').press('ArrowUp')
  assert((await page.textContent('#route')).startsWith('('+(snapshot.width-1)+', '+(snapshot.height-2)+')'))
  assert.match(await page.locator('#agent-method').textContent({timeout:2000}),/effort settings.*three interleaved runs.*warmup policy.*Only the CSV rules checker report records CPU pinning/s)
  const trials = JSON.parse(fs.readFileSync(path.join(root,'public/trials.json'),'utf8')).trials
  const main = arms=>arms.filter(a=>a.id!=='qq_skill')
  const languages = ['qq','Rust','Go','Blood']
  await page.click('#totals summary')
  const totals = page.locator('#totals .effort')
  assert.deepEqual(await totals.locator('thead th').allTextContents(),['Measure',...languages])
  const sum = (i,key)=>trials.reduce((n,t)=>n+main(t.arms)[i][key],0)
  for (const [name,key] of [['Source tokens','sourceTokens'],['Elapsed time (s)','wallSeconds'],['Input tokens','inputTokens'],['Output tokens','outputTokens']]) {
    const row = totals.locator('tbody tr').filter({hasText:name})
    assert.deepEqual(await row.locator('td').allTextContents(),languages.map((_,i)=>count(sum(i,key))))
  }
  for (const trial of trials) {
    const section = page.locator('#trial-'+trial.id)
    await section.locator('summary').click()
    const table = section.locator('table').last()
    assert.deepEqual(await table.locator('tbody th').allTextContents(),languages)
    assert.deepEqual(await table.locator('tbody td:first-of-type').allTextContents(),
      main(trial.arms).map(a=>a.runtimeMs.toSorted((a,b)=>a-b)[1].toFixed(1)))
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
}

async function lessons(page, origin) {
  await require('./install.cjs')(page)
  await page.goto(origin+'/learn/')
  await page.click('[data-os=windows]')
  await page.check('#ci')
  assert.match(await page.textContent('#commands'),/-Json/)
  assert.match(await page.textContent('#starter'),/Set-Location hello/)
  assert.equal(await page.locator('#navbar a[href="docs/"]').evaluate(a=>a.href),origin+'/docs/')
  await page.locator('a[href="tour/"]').click()
  const [input,source] = await page.locator('article pre code').allTextContents()
  const emptyHref = await page.textContent('#empty-href')
  await page.locator('article a[href*="example=links"]').first().click()
  const original = await page.inputValue('#source')
  assert.equal(original.trim(),source.trim())
  // Multiline results and examples without arguments share one console.
  await page.evaluate(()=>document.fonts.ready)
  const layout = () => page.locator('#input,#run,#out').evaluateAll(fields =>
    fields.map(f=>[f.offsetLeft,f.offsetTop,f.offsetWidth,f.offsetHeight]))
  const initial = await layout()
  for (const name of ['latency','hello','links']) {
    await page.click('[data-example='+name+']')
    assert.deepEqual(await layout(),initial,name)
  }
  async function execute() {
    await page.click('#run')
    await page.waitForSelector('#run:not(.busy)')
    return page.textContent('#out')
  }
  // Keep all three events in one task so the worker cannot finish between key presses.
  const shortcuts = await page.locator('#source').evaluate(source =>
    ['ctrlKey','metaKey'].map(key => [false,true,false].map(repeat => {
      const event = new KeyboardEvent('keydown',{key:'Enter',[key]:true,repeat,bubbles:true,cancelable:true})
      source.dispatchEvent(event)
      return event.defaultPrevented ? document.querySelector('#run span').textContent : 'ignored'
    })))
  assert.deepEqual(shortcuts,[['Stop','Stop','Run'],['Stop','Stop','Run']])
  assert.equal(await page.textContent('#out'),'Program stopped.')
  await page.fill('#input',input.replace('href="/docs"',''))
  assert.equal(await execute(),'No output')
  await page.fill('#input',input.replace('href="/docs"','href=""'))
  assert.equal(await execute(),'Read the docs ->')
  await page.fill('#source',original.replace('else continue','else continue\n'+emptyHref))
  assert.equal(await execute(),'Read the docs -> (empty)')
  assert.equal(await page.locator('#syntax .kw').filter({hasText:/^match$/}).count(),1)
  await page.fill('#source',original.replace('uses io alloc','uses alloc'))
  assert.match(await execute(),/E105[\s\S]*arg[\s\S]*io/)
  await page.click('#reset')
  assert.equal(await page.inputValue('#source'),original)
  assert.equal(await page.inputValue('#input'),input)
  assert.equal(await execute(),'Read the docs -> /docs')

  await page.goto(origin+'/docs/')
  await page.click('#changes summary')
  const packet = await page.textContent('#packet-input')
  const tail = await page.textContent('#packet-tail')
  const packetLink = page.locator('article a[href*="example=packet"]')
  await Promise.all([
    page.waitForURL(url=>(url.pathname.endsWith('/play.html') || url.pathname.endsWith('/play/')) && url.searchParams.get('example')==='packet',
      {waitUntil:'domcontentloaded'}),
    packetLink.click()
  ])
  const program = await page.inputValue('#source')
  await page.fill('#input',packet)
  assert.equal(await execute(),'5 B -> Cocoa')
  await page.fill('#source',program.slice(0,program.lastIndexOf('\n')+1)+tail)
  assert.equal(await execute(),'Cocoa!')
  await page.fill('#input',packet.slice(0,-2))
  assert.equal(await execute(),'Cocoa')

  await page.fill('#source','main() int uses io:\n eputs("first")\n puts("second")\n eputs("third")\n 7')
  assert.equal(await execute(),'first\nsecond\nthird\n7')

  const contracts = [
    ['guard(n int) int req n > 0: n + 1\nmain() int: guard(0)', 'Precondition failed (req).'],
    ['guard(n int) int ens ret > 0: n + 1\nmain() int: guard(-1)', 'Postcondition failed (ens).'],
    ['main() int:\n for i..2 inv i == 0: _=i\n 7', 'Loop invariant failed (inv).']
  ]
  for (const [program,message] of contracts) {
    await page.fill('#source',program)
    assert.equal(await execute(),message)
  }
}

// The agent guides can be downloaded separately from the site and checkout.
function checkGuideLinks() {
  for (const dir of ['public','out']) {
    for (const file of ['ai.txt','llms.txt','skills/qq/SKILL.md']) {
      const text = fs.readFileSync(path.join(root,dir,file),'utf8')
      for (const [,href] of text.matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g)) {
        assert(href.startsWith('#') || URL.canParse(href), dir+'/'+file+' needs an absolute link for '+href)
      }
    }
  }
}

async function showcases(page,origin) {
  for (const slug of Object.keys(require('../showcase/catalog.cjs'))) {
    await page.goto(origin+'/'+slug+'/')
    await page.waitForSelector('.instrument[data-ready=true]')
    assert.equal(await page.textContent('#startup-error'),'',slug)
    if (['galaxy','rings','ridge'].includes(slug)) {
      const scrolls = await page.$eval('#screen',canvas=>{
        const wheel = () => canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:40,cancelable:true}))
        const pageScroll = wheel()
        canvas.focus()
        return [pageScroll,wheel()]
      })
      assert.deepEqual(scrolls,[true,false],slug+' should only take wheel input after focus')
    }
    await page.click('#source summary')
    await page.waitForSelector('#source code:not(:empty)')
    const main = fs.readFileSync(path.join(root,'showcase',slug,'main.qq'),'utf8')
    assert.equal(await page.textContent('#source code'),main,slug+' source differs from the program')
  }
}

// Links written in HTML can point to sections generated from a different qq checkout.
async function checkSections(page, sitemap) {
  const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([,url])=>new URL(url).pathname)
  const offline = routes.map(route=>'/offline/'+(route.slice(1,-1)||'index')+'.html')
  const missing = await page.evaluate(async variants=>{
    const missing = []
    for (const paths of variants) {
      const pages = new Map(await Promise.all(paths.map(async path=>{
        const response = await fetch(path)
        if (!response.ok) throw Error(path+' returned '+response.status)
        return [path,new DOMParser().parseFromString(await response.text(),'text/html')]
      })))
      for (const [path,doc] of pages) {
        const base = new URL(doc.querySelector('base')?.getAttribute('href')||'',new URL(path,location.origin))
        for (const a of doc.links) {
          const href = a.getAttribute('href')
          const url = new URL(href,base)
          if (url.origin !== location.origin || !url.hash) continue
          if (!pages.get(url.pathname)?.getElementById(decodeURIComponent(url.hash.slice(1)))) missing.push(path+' -> '+href)
        }
      }
    }
    return missing
  },[routes,offline])
  assert.deepEqual(missing,[])
}

async function main() {
  checkGuideLinks()
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch({headless:true,...(process.argv[3]?{executablePath:process.argv[3]}:{}),args:[
    '--no-sandbox','--enable-unsafe-webgpu','--use-angle=swiftshader','--use-vulkan=swiftshader','--enable-features=Vulkan'
  ]})
  try {
    console.log('Browser '+browser.version())
    for (const name of ['orbit','ui']) for (const gpu of [false,true]) for (const offline of [false,'http','file']) await run(browser,name,gpu,offline,origin)
    for (const offline of [false,'http','file']) await wave(browser,offline,origin)
    for (const name of ['orbit','ui']) for (const width of [320,375,768]) for (const gpu of [false,true]) await narrow(browser,name,width,gpu,origin)
    await readQueue(browser,origin)
    await require('./diagnostic_position.cjs')(browser,origin)
    await require('./input_limits.cjs')(browser,origin)
    await navigation(browser,origin)
    await flame(browser,origin)
    await gameDownload(browser,root)
    await rawHighlight(browser,origin)
    const page = await browser.newPage({hasTouch:true})
    const errors = []
    page.on('pageerror', e=>errors.push(e.message))
    await downloads(page,origin)
    await page.goto(origin+'/')
    await page.locator('#tab-speed').press('ArrowRight')
    assert.equal(await page.locator('.sections [aria-selected=true]').getAttribute('id'),'tab-safe')
    assert.equal(await page.textContent('#passenger'),'Cocoa')
    await page.click('#ticket-action')
    await page.waitForSelector('#how [data-result=rejected]')
    await page.click('#diagnostic')
    assert(await page.isVisible('#ferry-log'))
    assert.match(await page.textContent('#ferry-log'),/main\.qq:6:\d+: error\[E130\]/)
    await page.click('#ticket-action')
    await page.waitForSelector('#how [data-result=moved]')
    assert.equal(await page.textContent('#passenger'),'Pip')
    await page.click('#early')
    await page.waitForSelector('#how [data-result=early]')
    assert(await page.isHidden('#ferry-log'))
    const ends = await page.locator('.branches code').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().left))
    assert.equal(ends.length,2)
    assert.equal(ends[0],ends[1])
    await page.click('#early')
    await page.waitForSelector('#how [data-result=rejected]')
    assert.match(await page.textContent('#ferry-log'),/main\.qq:7:\d+: error\[E130\]/)
    await page.click('#tab-try')
    await page.selectOption('#sample','packet')
    await page.click('#run')
    await page.waitForSelector('#run:not(.busy)')
    assert.equal(await page.textContent('#out'),'6 B -> hello!')
    assert.match(await page.textContent('#status'),/^Compile .+ · Run .+/)
    await page.selectOption('#sample','links')
    await page.locator('#source').evaluate(el=>el.setSelectionRange(0,0))
    await page.locator('#source').focus()
    await page.waitForSelector('.editor.following')
    assert((await page.locator('#reading > .peer').count())>1)
    await page.fill('#source','main() uses io:\n puts("Cocoa")')
    await page.waitForFunction(()=>document.getElementById('reading').textContent.includes('Cocoa'))
    await page.click('#expand')
    assert.equal(new URL(page.url()).pathname,'/play/')
    await page.click('#run')
    await page.waitForFunction(()=>document.getElementById('out').textContent==='Cocoa')
    await page.goBack()
    await page.waitForSelector('#tab-try[aria-selected=true]')
    assert.equal(await page.textContent('#out'),'Cocoa')
    await page.setViewportSize({width:932,height:430})
    await page.tap('#tab-game')
    const game = page.locator('qq-game')
    const ready = game.locator('#status[data-state=ready]'), rebuild = game.locator('#rebuild')
    await ready.waitFor()
    // The renderer is browsable, but only the game goes to the in-browser compiler.
    await game.getByRole('tab',{name:'renderer.qq'}).click()
    assert(!await game.locator('.sheet:visible textarea').isEditable())
    const present = game.locator('#outline option').filter({hasText:'present()'})
    await game.locator('#outline').selectOption({label:await present.textContent()})
    assert.match(await game.locator('.sheet:visible .hit').innerText(),/^present\(/)
    // Rotation into the stacked layout must release the source-only pause.
    await game.locator('#stretch').tap()
    await page.setViewportSize({width:390,height:844})
    await game.locator('#stretch[aria-pressed=false]').waitFor({state:'attached'})
    // Editing below the canvas can leave the entire player above the viewport.
    await rebuild.evaluate(button=>button.scrollIntoView({block:'start'}))
    await rebuild.tap()
    await ready.waitFor()
    const frame = await game.locator('iframe').elementHandle()
    await touchDrag(page,frame)
    await require('./game_build.cjs')(page,game,frame)
    await page.click('#tab-try')
    assert.equal(await page.textContent('#out'),'Cocoa')
    await benchmarks(page,origin)
    await lessons(page,origin)
    await showcases(page,origin)
    await page.goto(origin+'/examples/')
    assert.equal(await page.locator('article a[href="orbit/"]').count(),1)
    assert.equal(await page.locator('article a[href="ui/"]').count(),1)
    assert.equal(await page.locator('article a[href="wave/"]').count(),1)
    const map = fs.readFileSync(path.join(root,'public/sitemap.xml'),'utf8')
    await checkSections(page,map)
    for (const name of ['orbit','ui','wave','learn','tour','download','editor','play','benchmarks']) {
      assert(map.includes('https://qq-lang.com/'+name+'/'))
    }
    assert.deepEqual(errors,[])
  } finally { await browser.close() }
}
main().catch(error => {console.error(error);process.exitCode=1}).finally(() => server.close())
