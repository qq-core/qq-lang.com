const browserFiles={"compiler.wasm":"compiler-characters.wasm?v=ee56cd65a573","worker.js":"run-worker.js?v=b3acfafee233","reader.wasm":"reader.wasm?v=4331fea42669","read-worker.js":"read-worker.js?v=332df72efe7d","dead-shift.js":"dead-shift.js?v=cbb117105aa7"}
const columnSection="qq.character-columns"
function decodeBytes(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s)
  const raw = atob(s), bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

const runEncoder = new TextEncoder()
function utf8Length(text) {
  return /[^\x00-\x7f]/.test(text) ? runEncoder.encode(text).length : text.length
}
function exceedsLimit(text, limit) {
  return typeof text !== 'string' || text.length > limit ||
    (text.length * 3 > limit && utf8Length(text) > limit)
}
function runInputError(source, arg) {
  if (Array.isArray(source)) {
    if (source.length !== 4) return 'Expected four qq files.'
    let units = 0
    for (const text of source) {
      if (typeof text !== 'string') return 'Expected four qq files.'
      units += text.length
    }
    if (units > 65536 || (units * 3 > 65536 && source.reduce((n,text) => n+utf8Length(text),0) > 65536)) {
      return 'The four qq files are limited to 64 KiB in total.'
    }
  } else if (exceedsLimit(source,16384)) return 'Source is limited to 16 KiB.'
  if (arg !== undefined && exceedsLimit(arg,16384)) return 'Program input is limited to 16 KiB.'
}
function runFailure(stderr) {
  return {ok:false,stdout:'',stderr,output:stderr,result:null}
}

// Each request owns one worker. Termination also interrupts a non-yielding Wasm loop.
function runQQ(compiler, source, {arg, signal, timeoutMs = 3000, workerURL} = {}) {
  return new Promise((resolve, reject) => {
    let worker, timer
    function stop() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      worker?.terminate()
    }
    function abort() {
      stop()
      reject(new DOMException('Run stopped', 'AbortError'))
    }
    function finish(value) {
      stop()
      resolve(value)
    }
    const fail = stderr => finish(runFailure(stderr))
    if (signal?.aborted) return abort()
    try {
      worker = new Worker(workerURL)
      signal?.addEventListener('abort', abort, {once: true})
      worker.onmessage = event => finish({...event.data, ms:Math.round(performance.now()-start)})
      worker.onerror = worker.onmessageerror = event => {
        event.preventDefault()
        fail('Could not start the local qq worker.')
      }
      const limit = Number.isFinite(timeoutMs) ? Math.min(Math.max(timeoutMs, 1), 15000) : 3000
      timer = setTimeout(() => fail('Time limit reached. Check your loops or try a smaller example.'), limit)
      const start = performance.now()
      worker.postMessage({compiler, source, arg})
    } catch {
      fail('This browser could not start the local qq worker.')
    }
  })
}

const el = id => document.getElementById(id)
let runtime

function load(src) {
  return new Promise((resolve,reject) => {
    const s = document.createElement('script')
    s.onload = resolve
    s.onerror = reject
    s.src = src
    document.head.append(s)
  })
}
async function fetchAsset(file,signal) {
  const response = await fetch(browserFiles[file], {mode:'same-origin',signal})
  if (!response.ok) throw new Error('Could not load '+file)
  return response
}
async function withAssetDeadline(read,signal) {
  const downloads = new AbortController()
  const abort = () => downloads.abort()
  signal?.addEventListener('abort',abort,{once:true})
  if (signal?.aborted) abort()
  const timer = setTimeout(abort,30_000)
  try { return await read(downloads.signal) }
  finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort',abort)
    abort()
  }
}
async function loadGameScript() {
  if (location.protocol === 'file:') return load('dead-shift.js')
  const script = await withAssetDeadline(signal => fetchAsset('dead-shift.js',signal).then(r=>r.blob()))
  // Only complete downloads can run.
  const url = URL.createObjectURL(new Blob([script],{type:'text/javascript'}))
  try { await load(url) }
  finally { URL.revokeObjectURL(url) }
}
async function assets(name,downloadSignal) {
  const compiler = name === 'compiler'
  const compile = bytes => compiler ? WebAssembly.compile(bytes) : bytes
  async function binary(signal) {
    const response = await fetchAsset(name+'.wasm',signal)
    if (compiler && WebAssembly.compileStreaming && response.headers.get('content-type') === 'application/wasm') {
      return WebAssembly.compileStreaming(response)
    }
    return compile(await response.arrayBuffer())
  }
  async function bundled() {
    const key = compiler ? 'localCompiler' : 'localReader'
    if (!window[key]) await load('local-'+name+'.js')
    const script = new Blob([window[key].worker],{type:'text/javascript'})
    return [script,await compile(decodeBytes(window[key].bytes))]
  }
  function hosted() {
    // Download both assets before starting the worker.
    return withAssetDeadline(signal => Promise.all([
      fetchAsset(compiler ? 'worker.js' : 'read-worker.js',signal).then(r=>r.blob()), binary(signal)
    ]),downloadSignal)
  }
  const [blob,wasm] = await (location.protocol === 'file:' ? bundled() : hosted())
  const workerURL = URL.createObjectURL(blob)
  return compiler
    ? {workerURL, wasm, byteColumns:WebAssembly.Module.customSections(wasm,columnSection).length === 0}
    : {workerURL, bytes:wasm}
}

function compilerAssets(signal) {
  signal?.throwIfAborted()
  if (!runtime) {
    const download = location.protocol === 'file:' ? null : new AbortController()
    const load = runtime = {download,waiting:0}
    load.ready = assets('compiler',download?.signal).then(value=>{
      if (download?.signal.aborted) {
        URL.revokeObjectURL(value.workerURL)
        throw download.signal.reason
      }
      load.download = null
      return value
    },error=>{
      if (runtime === load) runtime = null
      throw error
    })
  }
  const load = runtime
  if (!load.download) return load.ready
  load.waiting++
  function abort() {
    // Leave the download running if another example is waiting for it.
    if (--load.waiting || !load.download || runtime !== load) return
    runtime = null
    load.download.abort()
  }
  signal?.addEventListener('abort',abort,{once:true})
  return load.ready.finally(()=>{
    signal?.removeEventListener('abort',abort)
    if (!signal?.aborted) load.waiting--
  })
}

async function runProgram(text, options) {
  const problem = runInputError(text,options?.arg)
  if (problem) {
    options?.signal?.throwIfAborted()
    return runFailure(problem)
  }
  const {wasm,workerURL,byteColumns} = await compilerAssets(options?.signal)
  return Object.assign(await runQQ(wasm,text,{...options,workerURL}),{byteColumns})
}

function fragmentId(hash) {
  const id = hash.slice(1)
  try { return decodeURIComponent(id) }
  catch { return id }
}
function tabDraft(name, edits, recover) {
  const key = 'qq.'+name+':'+new URL('./',document.baseURI).href
  let storage, previous, timer, failed
  function decode(value) {
    try { return JSON.parse(value ?? 'null') }
    catch { return undefined }
  }
  try {
    storage = window.sessionStorage
    previous = storage?.getItem(key)
  } catch { /* Editing still works with storage disabled. */ }
  function flush() {
    if (!timer) return
    clearTimeout(timer)
    timer = null
    try {
      const draft = edits()
      const value = Object.keys(draft).length ? JSON.stringify(draft) : null
      if (value !== null) storage.setItem(key,value)
      else storage.removeItem(key)
      previous = value
      failed = false
    } catch { failed = true }
  }
  if (storage) {
    window.addEventListener('pagehide',flush)
    document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
    // Another document in this tab may have changed the draft while this one was cached.
    window.addEventListener('pageshow',event=>{
      if (!event.persisted || failed) return
      let value
      try { value = storage.getItem(key) } catch { return }
      if (value === previous) return
      const saved = decode(value)
      if (saved === undefined) return
      previous = value
      recover(saved)
    })
  }
  return {saved:decode(previous),remember() {
    if (storage && !timer) timer = setTimeout(flush,200)
  }}
}
function draftText(value, limit, fallback) {
  return typeof value === 'string' && value.length <= limit ? value.replace(/\r\n?/g,'\n') : fallback
}

// Convert the compiler's byte or character column to a UTF-16 textarea offset.
function sourceOffset(text,row,col,byteColumns = true) {
  const lines = text.split('\n')
  let offset = lines.slice(0,row-1).reduce((n,line) => n + line.length + 1, 0)
  let remaining = col-1
  for (const ch of lines[row-1] || '') {
    const cp = ch.codePointAt(0)
    const width = !byteColumns || cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4
    if (remaining < width) break
    remaining -= width
    offset += ch.length
  }
  return offset
}

// Read the painted text positions so tabs and fallback glyphs keep their widths.
function selectDiagnostic(source,syntax,row,col,byteColumns,line) {
  const start = sourceOffset(source.value,row,col,byteColumns)
  const word = source.value.slice(start).match(/^\w+|^./u)?.[0] || ''
  const end = start + word.length
  source.setSelectionRange(start,end)
  // Project files paint a span per line without the newlines between them.
  const text = document.createTreeWalker(line || syntax, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = line ? source.value.lastIndexOf('\n',start-1)+1 : 0
  let found = false
  for (let node = text.nextNode(); node; node = text.nextNode()) {
    const next = offset + node.length
    if (!found && start < next) {
      range.setStart(node,start-offset)
      found = true
    }
    if (found && end <= next) {
      range.setEnd(node,end-offset)
      const {left,right} = range.getBoundingClientRect()
      const origin = syntax.getBoundingClientRect().left
      const x = left - origin, width = source.clientWidth
      if (x < source.scrollLeft || right-origin > source.scrollLeft+width) {
        source.scrollLeft = x - Math.max(0,(width-(right-left))/2)
      }
      return
    }
    offset = next
  }
}

// Only locations in editable files can open an editor.
function diagnosticLinks(value,files,visit,preview) {
  const text = document.createDocumentFragment()
  // An older tab can load this script without the list of reference entries.
  const {href,codes,stabilityHref,stabilityCodes} = document.getElementById('out').dataset
  const reference = new Set(codes?.split(' '))
  const stability = new Set(stabilityCodes?.split(' '))
  let end = 0
  const locations = /^((\w+\.qq):(\d+):(\d+))(?:(: error\[)(E\d{3})(?=\]:)|:)/gm
  for (const location of value.matchAll(locations)) {
    const [, label, name, row, col, prefix, code] = location
    if (!files.includes(name)) continue
    if (!end) preview?.(name,row)
    const link = document.createElement('button')
    link.textContent = label
    link.title = 'Go to this position in the qq source'
    link.onclick = () => visit(name,row,col)
    text.append(value.slice(end,location.index),link)
    end = location.index + label.length
    const page = reference.has(code) ? href : stability.has(code) ? stabilityHref : null
    if (!page) continue
    const help = document.createElement('a')
    help.textContent = code
    help.href = page+'#'+code
    help.target = '_blank'
    help.rel = 'noopener'
    help.setAttribute('aria-label',help.title='Explain '+code+' in a new tab')
    text.append(prefix,help)
    end += prefix.length + code.length
  }
  text.append(value.slice(end))
  return text
}

// Keyboard focus can leave a control under the sticky header or clip its outline.
function revealPlayControl({target}) {
  if (!target.matches(':is(.samples,.pad) :focus-visible') || target.matches(':active')) return
  const nav = document.querySelector('.nav')
  const top = !expanded() && getComputedStyle(nav).position === 'sticky' ? nav.getBoundingClientRect().height : 0
  target.style.scrollMarginTop = Math.ceil(top)+7+'px'
  target.scrollIntoView({block:'nearest',inline:'nearest'})
}

function diagnosticOutput(value,byteColumns) {
  return diagnosticLinks(value,['main.qq'],(_,row,col) => {
    source.focus()
    selectDiagnostic(source,syntax,row,col,byteColumns)
    source.scrollTop = (row-2) * parseFloat(getComputedStyle(source).lineHeight)
    scrollSource()
  })
}

// Ranges use the text node offsets after the syntax colours have been painted.
function textPositions(node) {
  const walker = document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
  const positions = []
  let length = 0
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.length) continue
    positions.push([length,text])
    length += text.length
  }
  return (start,end) => {
    if (start<0 || end>length || start>=end) return
    const [from,first] = positions[after(positions,start)-1]
    const [to,last] = positions[after(positions,end-1)-1]
    const range = document.createRange()
    range.setStart(first,start-from)
    range.setEnd(last,end-to)
    return range
  }
}
function after(positions,offset) {
  let lo = 0, hi = positions.length
  while (lo<hi) {
    const mid = (lo+hi)>>>1
    if (positions[mid][0]<=offset) lo = mid+1
    else hi = mid
  }
  return lo
}
function readingWords(node) {
  const highlights = globalThis.CSS?.highlights
  if (!highlights || typeof Highlight !== 'function') return
  const name = 'reading-word'
  let words = [], locate, active = 0
  function clear() {
    if (active) highlights.delete(name)
    active = 0
  }
  return {
    replace(next = []) {
      clear()
      words = next
      locate = undefined
    },
    select(offset) {
      const next = after(words,offset)
      if (!next || offset>=words[next-1][1]) return clear()
      if (next===active) return
      locate ??= textPositions(node)
      const ranges = []
      // A renderer can print the same source name in several places.
      const start = words[next-1][0]
      for (let i=next-1; i>=0 && words[i][0]===start; i--) {
        const range = locate(words[i][2],words[i][3])
        if (range) ranges.push(range)
      }
      highlights.set(name,new Highlight(...ranges))
      active = next
    }
  }
}

const source = el('source'), input = el('input'), output = el('out'), reading = el('reading')
const drafts = new Map()
let name, current, exampleDraft, running, style = 1, revision = 0
source.closest('.play').addEventListener('focusin',revealPlayControl)
const copyCode = el('copy-code')
if (typeof copy === 'function') copyCode.onclick = () => copy(source.value,'Code copied')
else copyCode.hidden = true

// A link to a particular example starts a separate draft for that history entry.
function playgroundDraft() {
  function restore(saved) {
    for (const [key,p] of Object.entries(programs)) {
      const code = draftText(saved?.[key]?.source,source.maxLength,p.source)
      const arg = draftText(saved?.[key]?.input,input.maxLength,p.input)
      const existing = drafts.get(key) || p
      if (existing.source === code && existing.input === arg) continue
      if (code === p.source && arg === p.input) drafts.delete(key)
      else drafts.set(key,{source:code,input:arg,log:null})
      if (key === name) choose(name)
    }
  }
  const example = new URLSearchParams(location.search).get('example')
  const entry = history.state?.draftEntry ?? (Object.hasOwn(programs,example)
    ? '-'+performance.timeOrigin+'-'+Math.random().toString(36).slice(2) : '')
  if (entry && history.state?.draftEntry !== entry) history.replaceState({...history.state,draftEntry:entry},'')
  const draft = tabDraft('playground'+entry,()=>{
    const changes = {}
    for (const [key,value] of drafts) {
      const p = programs[key]
      if (value.source !== p.source) changes[key] = {source:value.source}
      if (value.input !== p.input) (changes[key] ??= {}).input = value.input
    }
    return changes
  },restore)
  restore(draft.saved)
  return {entry,remember:draft.remember}
}

function status(message,timing) {
  const box=el('status')
  if (!timing) {
    box.removeAttribute('title')
    box.textContent=message.endsWith('…') ? message : message + '.'
    return
  }
  const time=ms=>{
    const value=document.createElement('b')
    const us=Math.round(ms*1000)
    if (!us) {
      value.textContent='—'
      value.title='The browser clock did not advance during this step.'
      value.setAttribute('aria-label',value.title)
    } else value.textContent=us<1000 ? us+' µs' : Math.round(us/100)/10+' ms'
    return value
  }
  box.title='Compile includes building and loading the WebAssembly program. Run includes initialization and execution. Both exclude downloading the compiler.'
  box.replaceChildren('Compile ',time(timing.compile),' · Run ',time(timing.run))
}

function show(log) {
  const {value, error = false, stage, byteColumns} = log ?? {value:'Run to see the result.'}
  const text = value || 'No output'
  output.replaceChildren(error && stage === 'compiler' ? diagnosticOutput(text,byteColumns) : text)
  output.classList.toggle('error',error)
  output.scrollTop = 0
}
function idle() {
  running?.abort()
  running = null
  el('run').classList.remove('busy')
  el('run').querySelector('span').textContent='Run'
}
async function run() {
  if (running) {idle();status('Stopped');show({value:'Program stopped.'});return}
  const task = running = new AbortController()
  const {signal}=task
  try {
    status('Compiling locally…')
    el('run').classList.add('busy')
    el('run').querySelector('span').textContent='Stop'
    const result=await runProgram(current.source,{arg:current.input??undefined,signal})
    if(signal.aborted)return
    const {ok,stage,byteColumns,timing}=result
    const value=[result.output.trimEnd(),result.result].filter(Boolean).join('\n')
    current.log={value,error:!ok,stage,byteColumns,timing}
    show(current.log)
    status(ok?'Ran in this browser':'Check the output',ok && timing)
  } catch (e) {
    if(!signal.aborted){show({value:'Could not load the qq compiler. Press Run to retry.',error:true});status('Unavailable')}
  } finally { if(running===task)idle() }
}
el('run').onclick=run
el('run').dataset.shortcut=/Mac|iPad/.test(navigator.platform) ? '⌘↵' : 'Ctrl ↵'

const options = document.querySelectorAll('[data-example]')
const styles = document.querySelectorAll('[data-style]'), readStatus = el('read-status')
const languages = ['qq','Python','JavaScript','Go']
const mappedWords = readingWords(reading)
let worker, loading, debounce, pending, queued, lines = []
function readingBusy(on) {
  if (reading.getAttribute('aria-busy') === String(on)) return
  reading.setAttribute('aria-busy',on)
  readStatus.textContent = on ? readStatus.dataset.message : ''
}
function finishRead() {
  clearTimeout(pending?.deadline)
  pending = null
}
function nextRead() {
  const id = queued
  queued = null
  if (id === revision) project(id)
}
function unavailable(id) {
  worker?.terminate()
  worker = null
  finishRead()
  if (id !== revision) return nextRead()
  el('mixed').hidden = true
  reading.textContent = 'Reading paused. Edit the source to try again.'
  mappedWords?.replace()
  lines = []
  matchLine(0)
  readingBusy(false)
}
function draw(view) {
  moved.delete(source)
  moved.delete(reading)
  matchLine(0)
  lines = view.lines
  reading.innerHTML = highlight(view.text).split('\n').map(line => {
    const indent = line.match(/^\s*/)[0].replaceAll('\t','    ').length
    return '<span style="--indent:'+Math.min(indent+3,16)+'ch">'+line+'</span>'
  }).join('\n')
  mappedWords?.replace(view.words)
  reading.style.setProperty('--digits',String(reading.childElementCount).length)
  el('mixed').hidden = !view.mixed
  reading.scrollLeft = 0
  align(source)
  caret()
  readingBusy(false)
}
async function project(id) {
  try {
    loading ??= assets('reader')
    const {bytes,workerURL} = await loading
    if(id !== revision)return
    // A read has its own deadline. Keep just the latest edit waiting behind it.
    if (pending) { queued = id; return }
    const first = !worker
    if (first) {
      const reader = worker = new Worker(workerURL)
      reader.onerror = reader.onmessageerror = () => {
        if (worker === reader) unavailable(pending?.id)
      }
      reader.onmessage = ({data}) => {
        if (worker !== reader || !pending || data.id !== pending.id) return
        if (data.unavailable) return unavailable(data.id)
        finishRead()
        if (data.id === revision) draw(data)
        else nextRead()
      }
    }
    pending = {id,deadline:setTimeout(() => unavailable(id), 1500)}
    worker.postMessage({id,source:current.source,style,words:!!mappedWords,bytes:first ? bytes : undefined})
  } catch {
    loading = null
    if (id === revision) unavailable(id)
  }
}
function preview(immediate=false) {
  const id = ++revision, p = programs[name]
  clearTimeout(debounce)
  for(const b of styles)b.setAttribute('aria-pressed',Number(b.dataset.style)===style)
  reading.setAttribute('aria-label',languages[style]+' style, read only')
  if (current.source === p.source) return draw(p.views[style-1])
  readingBusy(true)
  mappedWords?.replace()
  lines = []
  matchLine(0)
  if (immediate) reading.textContent = 'Reading…'
  debounce = setTimeout(()=>project(id),immediate ? 0 : 70)
}
// Keep every output row mapped to the same qq line, even when a style expands it.
const syntax = el('syntax'), editor = syntax.parentElement
let matched = 0, lineCount = 0, caretRow = 0, caretOffset = 0
function scrollSource() {
  editor.style.setProperty('--shift', -source.scrollTop + 'px')
  syntax.style.setProperty('--pan', source.scrollLeft + 'px')
}
function matchLine(row) {
  if (row === matched) return
  matched = row
  for (const span of reading.querySelectorAll('.peer')) span.classList.remove('peer')
  const rows = reading.children
  const hits = []
  for (let i=lines.indexOf(row); row>0 && i>=0 && i<rows.length; i=lines.indexOf(row,i+1)) {
    rows[i].classList.add('peer')
    hits.push(i+1)
  }
  editor.classList.toggle('following',!!hits.length)
  if (hits.length) editor.style.setProperty('--row',row-1)
  const status = el('matched')
  status.textContent = ''
  if (!hits.length || !el('mixed').hidden) return
  const last = hits.at(-1)
  const range = last>hits[0] && last-hits[0]+1===hits.length ? hits[0]+'–'+last : hits.join(', ')
  status.textContent = 'qq '+row+' → '+languages[style]+' '+range
}
function follow(row) {
  matchLine(row)
  mappedWords?.select(row && row===caretRow ? caretOffset : -1)
}
function caret() {
  caretOffset = source.selectionDirection === 'backward' ? source.selectionStart : source.selectionEnd
  caretRow = document.activeElement === source ? source.value.slice(0,caretOffset).split('\n').length : 0
  follow(caretRow)
}
source.onfocus = source.onblur = source.onselectionchange = caret
editor.onpointerleave = reading.onpointerleave = caret
editor.onpointermove = event => {
  if (event.pointerType!=='mouse' || !lines.length) return
  const css = getComputedStyle(source)
  const y = event.clientY-source.getBoundingClientRect().top + source.scrollTop
  follow(1+Math.floor(y/parseFloat(css.lineHeight)))
}
reading.onpointerover = event => {
  if (event.pointerType!=='mouse') return
  const row = event.target.closest('#reading>span')
  follow(row ? lines[Array.prototype.indexOf.call(reading.children,row)] || 0 : 0)
}

// The reader returns one 1-based source row per output row.
const moved = new WeakMap()
function align(from) {
  const forward = from === source, top = from.scrollTop
  if (forward) scrollSource()
  if (!lines.length || moved.get(from) === top) return
  const to = forward ? reading : source, rows = reading.children
  if (!rows.length || to.scrollHeight === to.clientHeight) return
  const height = parseFloat(getComputedStyle(from).lineHeight)
  const origin = rows[0].offsetTop
  const y = i => rows[i].offsetTop - origin
  if (top > 0 && from.scrollHeight - from.clientHeight - top < 1) to.scrollTop = to.scrollHeight
  else if (forward) {
    // A hoisted Python callback can precede an argument from an earlier line.
    const line = Math.floor(top / height), row = lines.findIndex(n => n > line)
    to.scrollTop = row < 0 || row >= rows.length ? to.scrollHeight : y(row) + top % height
  } else {
    // Reading rows may wrap, so look up the last row at or above this pixel.
    let lo = 0, hi = rows.length
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (y(mid) <= top) lo = mid
      else hi = mid
    }
    to.scrollTop = ((lines[lo] || 1) - 1) * height + Math.min(height, top - y(lo))
  }
  moved.set(to,to.scrollTop)
  moved.delete(from)
}
source.onscroll = () => align(source)
reading.onscroll = () => align(reading)
function paint(immediate = false) {
  const count = current.source.split('\n').length
  if (lineCount !== count) {
    editor.dataset.lines = Array.from({length:count}, (_,i) => i+1).join('\n')
    editor.style.setProperty('--digits',String(count).length)
    lineCount = count
  }
  scrollSource()
  syntax.innerHTML = highlight(current.source)+'\n'
  preview(immediate)
}
const localRun = el('local-run')
function updateCommand() {
  if (!localRun?.open || !current) return
  const file = name+'.qq', arg = current.input
  el('local-file').textContent = file
  const zero = !!arg?.includes('\0')
  el('local-zero').hidden = !zero
  localRun.querySelector('.shell').hidden = zero
  // Bash reads $'…' escapes, so a multiline input still fits on one command line.
  const text = arg?.replace(/['\\\x01-\x1f\x7f]/g,c=>
    c==='\n' ? '\\n' : c==="'" || c==='\\' ? '\\'+c : '\\'+c.charCodeAt(0).toString(8).padStart(3,'0'))
  const tail = arg===null ? '' : ' -- '+(arg===text ? '' : '$')+"'"+text+"'"
  el('local-command').textContent = zero ? '' : 'qq run -t interp '+file+tail
}
function updateInput() {
  input.disabled=current.input===null && current.source===programs[name].source
  input.placeholder=input.disabled?'No input needed':''
}
function edit(readInput=false) {
  idle()
  current.source=source.value
  if(readInput){current.input=input.value;updateCommand()}
  updateInput()
  exampleDraft.remember()
  current.log=null
  status('Edited locally')
  show(current.log)
}
source.oninput=()=>{edit();paint()}
input.oninput=()=>edit(true)
// Check the whole replacement before maxlength can silently cut off a paste.
source.onpaste = input.onpaste = event => checkPaste(event,status)
function checkPaste(event, report) {
  const {value, selectionStart, selectionEnd, maxLength} = event.target
  const text = event.clipboardData.getData('text/plain').replaceAll('\r\n','\n')
  const next = value.slice(0,selectionStart) + text + value.slice(selectionEnd)
  if (next.length <= maxLength && new TextEncoder().encode(next).length <= maxLength) return
  event.preventDefault()
  report('Paste cancelled. Limit '+maxLength/1024+' KiB')
}
function choose(n,reset=false) {
  idle()
  name=n
  const p=programs[n]
  if(reset||!drafts.has(n))drafts.set(n,{source:p.source,input:p.input,log:{value:p.output}})
  if(reset)exampleDraft.remember()
  current=drafts.get(n)
  el('programName').textContent=n+'.qq'
  input.value=current.input??''
  updateInput()
  updateCommand()
  el('inputLabel').textContent=p.label?' · '+p.label:''
  source.value=current.source
  source.scrollTop=source.scrollLeft=reading.scrollTop=reading.scrollLeft=0
  show(current.log)
  status(current.log?.error?'Check the output':current.log?'Runs in your browser':'Edited locally',current.log?.timing)
  paint(true)
}

const play = el('play'), game = el('shift'), openGame = el('open-game')
const sample = el('sample') // The home page also has a picker beside the tabs.
const expanded = () => document.body.classList.contains('expanded')
const expandIcon = el('expand').innerHTML
const closeIcon = el('clipboard').querySelector('button').innerHTML
const pageTitle = document.title
const base = document.querySelector('base')
const home = new URL('./',document.baseURI)
const playground = new URL(location.protocol === 'file:' ? 'play.html' : 'play/',document.baseURI)
let closingExpansion = false
function revealGame() {
  if (game.hidden || expanded()) return
  if (document.readyState === 'loading') return document.addEventListener('DOMContentLoaded',revealGame,{once:true})
  const panel = play.closest('.aperture') || play
  panel.scrollIntoView()
  panel.querySelector('#tab-game')?.scrollIntoView({block:'nearest'})
}
async function loadGame() {
  if (game.hasAttribute('aria-busy')) return
  game.setAttribute('aria-busy',true)
  game.textContent = 'Loading Dead Shift…'
  try {
    await loadGameScript()
    game.focusMode(expanded())
    game.visibility()
  } catch {
    game.innerHTML = 'Could not load Dead Shift. <button>Try again</button>'
    game.querySelector('button').onclick = loadGame
  } finally {
    game.removeAttribute('aria-busy')
  }
  revealGame()
}
function selectExample(on) {
  for (const b of options) b.setAttribute('aria-pressed',!on && b.dataset.example===name)
  if (sample) sample.value = name
  if (game.hidden === !on) return
  if (on && running) { idle(); status('Stopped') }
  game.hidden = !on
  play.querySelector('.pad').hidden = play.querySelector('.below').hidden = on
  openGame.setAttribute('aria-pressed',on)
  openGame.title = on ? 'Back to '+name+'.qq' : 'Play Dead Shift here'
  if (on && !game.shadowRoot) loadGame()
  else {
    game.visibility?.()
    if (on) revealGame()
  }
}
// Keep both editors in this document when expanding. Back and Forward retain their drafts.
function address(view, on, push=false) {
  const url = new URL(location.href)
  if (base) {
    // A relative base would move the worker and compiler URLs when switching to /play/.
    base.href = home.href
    url.pathname = sample && !on ? home.pathname : playground.pathname
  }
  url.hash = ''
  url.searchParams.delete('view')
  url.searchParams.delete('example')
  if (view === 'safe') url.searchParams.set('view','memory')
  if (view === 'game') url.searchParams.set('example','dead-shift')
  if (view === 'try' && (name !== 'links' || (sample && !on))) url.searchParams.set('example',name)
  const expandedFrom = on && (push ? performance.timeOrigin : history.state?.expandedFrom)
  history[push ? 'pushState' : 'replaceState']({expanded:on,expandedFrom,draftEntry:exampleDraft.entry},'',url)
}
function expand(on, navigate=true) {
  if (navigate) {
    // Only return to an entry created by this document.
    if (!on && history.state?.expandedFrom === performance.timeOrigin) {
      if (!closingExpansion) {
        closingExpansion = true
        history.back()
      }
      return
    }
    address(game.hidden ? 'try' : 'game',on,on)
  }
  document.title = on ? 'Playground · qq' : pageTitle
  document.body.classList.toggle('expanded',on)
  const button = el('expand')
  button.title = on ? 'Close the playground' : 'Open the playground'
  button.setAttribute('aria-label',button.title)
  button.innerHTML = on ? closeIcon : expandIcon
  game.focusMode?.(on)
  if (play.hidden) return
  if (!game.hidden) game.focus({preventScroll:true})
  else if (on) source.focus({preventScroll:true})
  else button.focus()
}
el('expand').onclick = () => expand(!expanded())
el('reset').onclick = () => choose(name,true)
for (const b of styles) b.onclick = () => { style=Number(b.dataset.style); preview(true) }

function startPlayground(selectTab) {
  if (typeof programs === 'undefined' || typeof highlight !== 'function') return
  exampleDraft = playgroundDraft()
  function showView(view, example=name) {
    selectTab?.(view)
    if (example !== name) choose(example)
    selectExample(view === 'game')
  }
  function visit(view, example) {
    showView(view, example)
    address(view, expanded())
  }
  openGame.onclick = () => visit(game.hidden ? 'game' : 'try')
  for (const b of options) b.onclick = () => visit('try',b.dataset.example)
  if (sample) sample.onchange = () => visit('try',sample.value)

  function restore(event) {
    if (closingExpansion && event?.type === 'popstate') {
      closingExpansion = false
      // Keep the current example or game on the collapsed entry.
      address(game.hidden ? 'try' : 'game',false)
    }
    const url = new URL(location.href)
    const preset = url.searchParams.get('example')
    const topic = url.searchParams.get('view') || fragmentId(url.hash)
    const on = sample && base ? url.pathname === playground.pathname : history.state?.expanded === true
    let view = 'try'
    if (topic === 'dead-shift' || topic === 'shift' || preset === 'dead-shift') view = 'game'
    else if (sample && !on && (topic === 'how' || topic === 'memory')) view = 'safe'
    else if (sample && !on && topic !== 'play' && !preset) view = 'speed'
    const fallback = view === 'try' ? 'links' : name || 'links'
    showView(view,Object.hasOwn(programs,preset) ? preset : fallback)
    if (on !== expanded()) expand(on,false)
  }
  window.addEventListener('popstate',restore)
  window.addEventListener('hashchange',restore)
  restore()
  source.readOnly = input.readOnly = false
  if (localRun) {localRun.ontoggle=updateCommand;localRun.hidden=false}
  const hint = el('source-hint')
  if (hint) hint.textContent = 'Editable'
  return visit
}
if (!sample) startPlayground()

document.addEventListener('keydown',e=>{
  if(source.readOnly || el('clipboard').open || e.defaultPrevented)return
  if(e.key==='Escape'){
    if(!game.hidden && game.collapseSource?.())return
    if(expanded())expand(false)
  }
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&play.contains(e.target)&&!e.target.closest('a[href]')){
    e.preventDefault()
    if(e.repeat)return
    if(game.hidden)run()
    else game.rebuild?.()
  }
})
