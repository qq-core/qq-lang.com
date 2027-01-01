const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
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
  async function expectRecovery(part,check) {
    try {
      await page.waitForFunction(check,null,{timeout:8000})
    } catch (cause) {
      const outputs = await page.evaluate(() => Object.fromEntries(
        ['out','reading','status'].map(id=>[id,document.getElementById(id)?.textContent])
      )).catch(()=>null)
      throw new Error(part+' retry did not recover. '+JSON.stringify({outputs,requests:[...tries]}),{cause})
    }
  }
  try {
    await page.route(/\/(reader|compiler(?:-characters)?)\.wasm\b/, async route => {
      const file = new URL(route.request().url()).pathname
      const previous = tries.get(file) || 0
      tries.set(file,previous+1)
      if (previous) return route.continue()
      await stalled
      await route.abort().catch(()=>{})
    })
    await page.goto(origin+'/play/')
    const restoreTimer = await page.evaluateHandle(() => {
      const schedule = window.setTimeout
      window.setTimeout = (fn,ms,...args) => schedule(fn,ms===30_000 ? 600 : ms,...args)
      return () => { window.setTimeout = schedule }
    })
    const source = page.locator('#source')
    // Choose the reading before the edit starts its first download.
    await page.locator('[data-style="3"]').click()
    await source.fill(sample('retry'))
    await page.locator('#run').click()
    await page.waitForFunction(() => /Could not load the qq compiler/.test(document.getElementById('out').textContent),null,{timeout:4000})
    await page.waitForFunction(() => /^Reading paused/.test(document.getElementById('reading').textContent),null,{timeout:4000})
    assert.equal(await page.locator('#reading').getAttribute('aria-busy'),'false')
    assert.equal(await page.locator('#read-status').textContent(),'')
    await restoreTimer.evaluate(restore=>restore())
    await restoreTimer.dispose()
    await source.fill(sample('recovered'))
    await page.locator('#run').click()
    await expectRecovery('Compiler',() => document.getElementById('out').textContent==='recovered read')
    await expectRecovery('Reader',() => /func main[\s\S]+recovered read/.test(document.getElementById('reading').textContent))
    assert.equal(tries.size,2)
    assert.deepEqual([...tries.values()],[2,2])
    console.log('SITE_ASSET_RETRY_OK stalled compiler and reader downloads recover without reload')
  } finally { release(); await page.close() }
}

async function checkControls(page,origin) {
  await page.goto(origin+'/?example=requests#play')
  await page.addStyleTag({content:'.play .pad :is(.tools,#programName,#status,#run,.terminal strong),.play .pad .tools button{font-size:24px}'})
  await page.evaluate(async () => {
    await document.fonts.ready
    const data = new DataTransfer()
    data.setData('text/plain','a'.repeat(16385))
    document.getElementById('source').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true}))
  })
  assert.match(await page.locator('#status').textContent(),/Paste cancelled/)
  for (const [width,height,from,id] of [[540,320,'reset','copy-code'],[320,640,'out','run']]) {
    await page.setViewportSize({width,height})
    await page.locator('#'+from).press('Tab')
    assert(await page.locator('#'+id).evaluate(button => {
      const pad = button.closest('.pad')
      const box = button.getBoundingClientRect()
      const hit = document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)
      return button.matches(':focus-visible') && button.contains(hit) &&
        pad.scrollLeft === 0 && pad.scrollWidth <= pad.clientWidth+1
    }),id+' must be reachable without panning the editor')
  }
}

async function readQueue(browser,origin) {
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
      const box = document.getElementById('reading')
      window.reads = {attempts:0,posts:[],draws:[]}
      new MutationObserver(()=>reads.draws.push(box.textContent)).observe(box,{childList:true})
      window.project = async id => { await start(id); reads.attempts++ }
      Worker.prototype.postMessage = function(data,...args) {
        if (data.id) {
          // This fixture holds the first reply until the edits reach the queue.
          if (!reads.posts.length) clearTimeout(pending.deadline)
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
    assert(await page.evaluate(()=>reads.draws.every(text=>!/first read|middle read/.test(text))))
    await checkControls(page,origin)
    console.log('SITE_READER_QUEUE_OK pending edits mark the previous reading until the latest one arrives')
  } finally { await page.close() }
}

const vector = `step(n uint) uint: n+1
demo() uint uses alloc:
 ids Vec<uint>=[1]
 ids.push(
  // 🌲 argument
  step(6)
 )
 ids[1]
`
const python = `_apply(a Fn(uint) uint,b Fn(uint) uint) uint: a(2)+b(5)
main() int:
 result=_apply( // call
  // before first
  |x uint| { // first header
   first=x+1
   first+1 // first tail
   // first trailer
  }, // separator
  // before second
  |y uint| { // second header
   second=y+2
   second+3
   // second trailer
  }) // closing
 (result-14) as int
`
const moved = `import std/par
struct Counter: total uint
main() int uses alloc sync:
 lock=par.shared_lock(Counter{})
 shared=lock.clone()
 use group=par.scope()
 group.spawn(move || { // entry 🚦
  // before lock λ
  label="λ🚦} // literal"
  _=label
  shared.mutate(|c *Counter| {
   c.total++ // one increment
  }) // released
 }) !thread: return 7 // spawn failure
 group.wait() // joined
 (lock.get().total-1) as int
`
const parameterDefault = `score(
 scale uint=(
  2+1
 ),
) uint: scale
`
const rowCases = [
  {name:'vector', style:3, source:vector, mixed:false, rows:[
    ['  step(6)', /\bstep\(6\)/]
  ]},
  {name:'headers', style:1, source:python, mixed:false, rows:[
    ['|x uint|', /^\s*def \w+\(x: uint\):/],
    ['|y uint|', /^\s*def \w+\(y: uint\):/],
    ['// closing', /^\s*result = _apply\(/]
  ]},
  {name:'moved', style:3, source:moved, mixed:true,
    projected:/^\s*defer group\.close\(\)\s*$/, rows:[
      ['c.total++', /^\s*c\.total\+\+ \/\/ one increment\s*$/]
    ]},
  ...[1,2,3].map(style => ({name:'parameter default, style '+style, style, source:parameterDefault,
    mixed:false, rows:[['2+1', /\b2\b/]]}))
]

function placeCaret(source, offset) {
  return source.evaluate((source,offset) => {
    source.focus()
    source.setSelectionRange(offset,offset)
    source.dispatchEvent(new Event('selectionchange'))
  },offset)
}

async function checkSourceRows(browser,origin) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  try {
    await page.goto(origin+'/play/')
    const source = page.locator('#source')
    for (const {name,style,source:code,mixed,projected,rows} of rowCases) {
      await source.evaluate((source,[style,code])=>{
        document.querySelector('[data-style="'+style+'"]').click()
        source.value = code
        source.dispatchEvent(new InputEvent('input'))
      },[style,code])
      await page.locator('#reading[aria-busy=false]').waitFor()
      assert.equal(await page.locator('#mixed').evaluate(el=>!el.hidden),mixed,name)
      const reading = page.locator('#reading > span')
      if (projected) assert.equal(await reading.filter({hasText:projected}).count(),1,'The enclosing function must remain projected')
      for (const [anchor,pattern] of rows) {
        const offset = code.indexOf(anchor)
        assert(offset >= 0 && offset === code.lastIndexOf(anchor),anchor)
        const row = code.slice(0,offset).split('\n').length
        await placeCaret(source,offset+anchor.length-1)
        const match = reading.filter({hasText:pattern})
        const label = name+' at qq row '+row
        assert.equal(await match.count(),1,label)
        assert(await match.evaluate(row=>row.classList.contains('peer')),label+' did not highlight its reading')
      }
    }
    assert.deepEqual(errors,[])
    console.log('SITE_READER_ROWS_OK calls, defaults, callback headers and mixed Go reading')
  } finally { await page.close() }
}

async function checkWords(browser,origin,file = path.join(__dirname,'../out/play.html')) {
  const program = 'import std/str\n// a NUL \0 in a comment\nprobe(s str) bool:\n str.ends_with(s,"🌲")||str.starts_with(s,"𝄞")\n'
  for (const url of [origin+'/play/',origin+'/offline/play.html',pathToFileURL(file).href]) {
    const page = await browser.newPage({viewport:{width:375,height:700}})
    const errors = []
    page.on('pageerror',error=>errors.push(String(error)))
    try {
      await page.goto(url)
      const source = page.locator('#source')
      const place = offset => placeCaret(source,offset)
      const words = () => page.evaluate(() => Array.from(CSS.highlights.get('reading-word') ?? [],range=>range.toString()))
      await source.evaluate((source,program) => {
        source.value = program
        source.dispatchEvent(new InputEvent('input'))
      },program)
      assert.equal(await source.inputValue(),program)
      for (const [style,first,second] of [[1,'endswith','startswith'],[2,'endsWith','startsWith'],[3,'HasSuffix','HasPrefix']]) {
        await page.locator('[data-style="'+style+'"]').click()
        await page.waitForFunction(name => {
          const reading = document.querySelector('#reading')
          return reading.getAttribute('aria-busy')==='false' && reading.textContent.includes(name)
        },second)
        await place(program.indexOf('ends_with')+1)
        assert.deepEqual(await words(),[first],url)
        await place(program.indexOf('starts_with')-1)
        await source.press('ArrowRight')
        await page.waitForFunction(word => [...(CSS.highlights.get('reading-word') ?? [])].some(range=>range.toString()===word),second)
        assert.deepEqual(await words(),[second],url)
        await place(program.indexOf('||'))
        assert.deepEqual(await words(),[],url)
        assert(await page.locator('#reading > .peer').count(),url)
      }
      await place(program.indexOf('starts_with')+1)
      await page.locator('#reading > span').first().hover()
      assert.deepEqual(await words(),[],url)
      await page.locator('#reset').click()
      const preset = await source.inputValue()
      await place(preset.indexOf('main')+1)
      assert.deepEqual(await words(),['main'],url)
      const tag = preset.indexOf('tag:')+1
      // Reset keeps Go selected. The guard may check a temporary before binding tag.
      for (const [style,guard] of [[3,'nil'],[2,'null'],[1,'None']]) {
        if (style!==3) await page.locator('[data-style="'+style+'"]').click()
        const checkTag = async () => {
          await place(tag)
          assert.deepEqual(await words(),style===1?['tag']:['tag','tag'],url)
          const binding = await page.evaluate(() => {
            const rows = Array.from(CSS.highlights.get('reading-word'),
              range=>range.startContainer.parentElement.closest('#reading > .peer'))
            return rows.every(Boolean) && new Set(rows).size===rows.length
          })
          assert(binding,url)
          const rows = await page.locator('#reading > .peer').allTextContents()
          assert(rows.some(row=>row.includes('page.next(')) && rows.some(row=>row.includes(guard)),url)
        }
        await checkTag()
        const reading = page.locator('#reading')
        const original = await reading.textContent()
        const edited = await source.evaluate(source => {
          const attribute = source.value.indexOf('"href"')+1
          source.setRangeText('data-',attribute,attribute,'preserve')
          source.dispatchEvent(new InputEvent('input'))
          return [source.selectionStart,CSS.highlights.has('reading-word')]
        })
        assert.deepEqual(edited,[tag,false],url)
        await page.locator('#reading[aria-busy=false]').waitFor()
        assert((await reading.textContent()).includes('data-href'),url)
        await checkTag()
        await page.locator('#reset').click()
        assert.equal(await source.inputValue(),preset)
        assert.equal(await reading.textContent(),original,url)
        assert.equal(await page.locator('[data-style][aria-pressed=true]').getAttribute('data-style'),String(style))
      }
      assert.deepEqual(errors,[])
    } finally { await page.close() }
  }
  const fallback = await browser.newPage(), errors = []
  fallback.on('pageerror',error=>errors.push(String(error)))
  try {
    await fallback.addInitScript(() => Object.defineProperty(CSS,'highlights',{value:undefined}))
    await fallback.goto(origin+'/play/')
    await fallback.locator('#source').evaluate((source,program) => {
      source.value = program
      source.dispatchEvent(new InputEvent('input'))
    },program)
    await fallback.waitForFunction(() => {
      const reading = document.querySelector('#reading')
      return reading.getAttribute('aria-busy')==='false' && reading.textContent.includes('startswith')
    })
    await fallback.locator('#source').evaluate((source,offset) => {
      source.focus()
      source.setSelectionRange(offset,offset)
      source.dispatchEvent(new Event('selectionchange'))
    },program.indexOf('starts_with')+1)
    assert(await fallback.locator('#reading > .peer').count())
    assert.deepEqual(errors,[])
  } finally { await fallback.close() }
  console.log('SITE_READER_WORDS_OK exact translated words and row fallback in all three editions')
}

module.exports = async function readerChecks(browser,origin) {
  await readQueue(browser,origin)
  await checkWords(browser,origin)
  await checkSourceRows(browser,origin)
}
module.exports.checkWords = checkWords
module.exports.checkSourceRows = checkSourceRows
