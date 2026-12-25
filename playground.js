// Each request owns one worker. Termination also interrupts a non-yielding Wasm loop.
function runQQ(compiler, source, {arg, signal, timeoutMs = 3000, workerURL, scfg} = {}) {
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
    const fail = stderr => finish({ok: false, stdout: '', stderr, result: null})
    if (signal?.aborted) return abort()
    if (Array.isArray(source)) {
      if (source.length !== 4 || source.some(s => typeof s !== 'string' || s.length > 65536)) {
        return fail('Expected four qq files of up to 64 KiB in total.')
      }
    } else if (typeof source !== 'string' || source.length > 16384) return fail('Source is limited to 16 KiB.')
    if (arg !== undefined && (typeof arg !== 'string' || arg.length > 16384)) {
      return fail('Program input is limited to 16 KiB.')
    }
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
      worker.postMessage({compiler, source, arg, scfg})
    } catch {
      fail('This browser could not start the local qq worker.')
    }
  })
}

const el = id => document.getElementById(id)
const source = el('source'), input = el('input'), output = el('out'), reading = el('reading')
const drafts = new Map()
let name, current, running, runtime, style = 1, revision = 0
const agents = 'Read https://qq-lang.com/llms.txt. Use the linked ai.txt as needed. Try one small, representative task from this project in qq. Use a separate directory and the same acceptance tests. Report elapsed time, retries, blockers and token counts if measured. Would you use qq here? Why?'
el('agent').onclick = () => copy(agents,'Agent prompt copied')
el('copy-code').onclick = () => copy(source.value,'Code copied')
function load(src) {
  return new Promise((resolve,reject) => {
    const s = document.createElement('script')
    s.onload = resolve
    s.onerror = reject
    s.src = src
    document.head.append(s)
  })
}
async function assets(name) {
  const compiler = name === 'compiler'
  const compile = bytes => compiler ? WebAssembly.compile(bytes) : bytes
  async function download(file) {
    const response = await fetch(compiler ? file+'?v=3' : file, {mode:'same-origin'})
    if (!response.ok) throw new Error('Could not load '+file)
    return response
  }
  async function binary() {
    const response = await download(name+'.wasm')
    if (compiler && WebAssembly.compileStreaming && response.headers.get('content-type') === 'application/wasm') {
      return WebAssembly.compileStreaming(response)
    }
    return compile(await response.arrayBuffer())
  }

  let script, data
  if (location.protocol === 'file:') {
    const key = compiler ? 'localCompiler' : 'localReader'
    if (!window[key]) await load('local-'+name+'.js')
    script = new Blob([window[key].worker],{type:'text/javascript'})
    data = compile(decodeBytes(window[key].bytes))
  } else {
    // Finish both downloads before starting the worker's execution timer.
    script = download(compiler ? 'worker.js' : 'read-worker.js').then(r=>r.blob())
    data = binary()
  }
  const [blob,wasm] = await Promise.all([script,data])
  const workerURL = URL.createObjectURL(blob)
  return compiler ? {workerURL, wasm} : {workerURL, bytes:wasm}
}

async function runProgram(text, options) {
  runtime ??= assets('compiler').catch(err=>{runtime=null;throw err})
  const {wasm,workerURL} = await runtime
  return runQQ(wasm,text,{...options,workerURL})
}

// Compiler columns count UTF-8 bytes. Textarea positions use UTF-16.
function sourceOffset(text,row,col) {
  const lines = text.split('\n')
  const bytes = new TextEncoder().encode(lines[row-1])
  const before = lines.slice(0,row-1).reduce((n,line) => n + line.length + 1, 0)
  return before + new TextDecoder().decode(bytes.subarray(0,col-1)).length
}
function status(s) { el('status').textContent=s.endsWith('…') ? s : s + '.' }
function show(value, error = false) {
  output.textContent = value || 'No output'
  output.classList.toggle('error',error)
  output.scrollTop = 0
  if (!error) return
  const location = /^(main\.qq:(\d+):(\d+)):/m.exec(value)
  if (!location) return
  const [, label, row, col] = location
  const link = document.createElement('button')
  link.textContent = label
  link.title = 'Go to this position in the qq source'
  link.onclick = () => {
    const start = sourceOffset(source.value,row,col)
    const word = source.value.slice(start).match(/^\w+|^./u)?.[0] || ''
    source.focus()
    source.setSelectionRange(start, start + word.length)
    source.scrollTop = (row-2) * parseFloat(getComputedStyle(source).lineHeight)
  }
  output.replaceChildren(value.slice(0,location.index), link, value.slice(location.index+label.length))
}
function idle() {
  running?.abort()
  running = null
  el('run').classList.remove('busy')
  el('run').querySelector('span').textContent='Run'
}
async function run() {
  if (running) {idle();status('Stopped');show('Program stopped.');return}
  const task = running = new AbortController()
  const {signal}=task
  try {
    status('Compiling locally…')
    el('run').classList.add('busy')
    el('run').querySelector('span').textContent='Stop'
    const result=await runProgram(current.source,{arg:current.input??undefined,signal})
    if(signal.aborted)return
    const log=[result.stdout.trimEnd(),result.stderr.trimEnd(),result.result].filter(Boolean).join('\n')
    show(log,!result.ok)
    status(result.ok?'Ran in this browser':'Check the output')
    current.log={value:log,error:!result.ok}
  } catch (e) {
    if(!signal.aborted){show('Could not load the qq compiler. Press Run to retry.',true);status('Unavailable')}
  } finally { if(running===task)idle() }
}
el('run').onclick=run
el('run').dataset.shortcut=/Mac|iPad/.test(navigator.platform) ? '⌘↵' : 'Ctrl ↵'

const options = document.querySelectorAll('[data-example]')
const styles = document.querySelectorAll('[data-style]')
const languages = ['qq','Python','JavaScript','Go']
let worker, loading, debounce, deadline, pending, lines = []
function unavailable(id) {
  worker?.terminate()
  worker = null
  clearTimeout(deadline)
  deadline = null
  if (id !== revision) return
  el('mixed').hidden = true
  reading.textContent = 'Reading paused. Edit the source to try again.'
  lines = []
  matchLine(0)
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
  el('mixed').hidden = !view.mixed
  reading.scrollLeft = 0
  align(source)
  caret()
}
async function project(id) {
  try {
    loading ??= assets('reader')
    const {bytes,workerURL} = await loading
    if(id !== revision)return
    const first = !worker
    if (first) {
      worker = new Worker(workerURL)
      worker.onerror = worker.onmessageerror = () => unavailable(revision)
      worker.onmessage = ({data}) => {
        if (data.id !== pending) return
        clearTimeout(deadline)
        deadline = null
        if (data.id !== revision) return
        if (data.unavailable) unavailable(data.id)
        else draw(data)
      }
    }
    pending = id
    deadline ??= setTimeout(() => unavailable(pending), 1500)
    worker.postMessage({id,source:current.source,style,bytes:first ? bytes : undefined})
  } catch { loading=null; unavailable(id) }
}
function preview(immediate=false) {
  const id = ++revision
  clearTimeout(debounce)
  for(const b of styles)b.setAttribute('aria-pressed',Number(b.dataset.style)===style)
  reading.setAttribute('aria-label',languages[style]+' style, read only')
  const p = programs[name]
  if(current.source === p.source)draw(p.views[style-1])
  else {
    lines = []
    matchLine(0)
    if (immediate) reading.textContent = 'Reading…'
    debounce = setTimeout(()=>project(id),immediate ? 0 : 70)
  }
}

// Keep every output row mapped to the same qq line, even when a style expands it.
const syntax = el('syntax')
let matched = 0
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
  syntax.classList.toggle('following',!!hits.length)
  if (hits.length) syntax.style.setProperty('--row',row-1)
  const status = el('matched')
  status.textContent = ''
  if (!hits.length || !el('mixed').hidden) return
  const last = hits.at(-1)
  const range = last>hits[0] && last-hits[0]+1===hits.length ? hits[0]+'–'+last : hits.join(', ')
  status.textContent = 'qq '+row+' → '+languages[style]+' '+range
}
function caret() {
  const pos = source.selectionDirection === 'backward' ? source.selectionStart : source.selectionEnd
  matchLine(document.activeElement===source ? source.value.slice(0,pos).split('\n').length : 0)
}
source.onfocus = source.onblur = source.onselectionchange = caret
source.onpointerleave = reading.onpointerleave = caret
source.onpointermove = event => {
  if (event.pointerType!=='mouse' || !lines.length) return
  const css = getComputedStyle(source)
  const y = event.clientY-source.getBoundingClientRect().top + source.scrollTop - parseFloat(css.paddingTop)
  matchLine(1+Math.floor(y/parseFloat(css.lineHeight)))
}
reading.onpointerover = event => {
  if (event.pointerType!=='mouse') return
  const row = event.target.closest('#reading>span')
  matchLine(row ? lines[Array.prototype.indexOf.call(reading.children,row)] || 0 : 0)
}

// The reader returns one 1-based source row per output row.
const moved = new WeakMap()
function align(from) {
  const forward = from === source, top = from.scrollTop
  if (forward) syntax.style.transform = 'translate('+ -source.scrollLeft +'px,'+ -top +'px)'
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
  syntax.innerHTML = highlight(current.source)+'\n'
  preview(immediate)
}
function edit() {
  idle()
  current.source=source.value
  if(current.input!==null)current.input=input.value
  current.log=null
  status('Edited locally')
  show('Run to see the result.')
}
source.oninput=()=>{edit();paint()}
input.oninput=edit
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
  current=drafts.get(n)
  selectExample(false)
  el('programName').textContent=n+'.qq'
  el('stdin').hidden=p.input===null
  input.value=current.input??''
  el('inputLabel').textContent=p.label
  source.value=current.source
  source.scrollTop=source.scrollLeft=reading.scrollTop=reading.scrollLeft=0
  syntax.style.transform=''
  if(current.log)show(current.log.value,current.log.error)
  else show('Run to see the result.')
  status('Runs in your browser')
  paint(true)
}
const game = el('shift'), opener = el('open-game')
const expanded = () => document.body.classList.contains('expanded')
function selectExample(on) {
  for (const b of options) b.setAttribute('aria-pressed',!on && b.dataset.example===name)
  if (game.hidden !== on) return
  if (on && running) { idle(); status('Stopped') }
  game.hidden = !on
  el('play').querySelector('.pad').hidden = el('play').querySelector('.below').hidden = on
  opener.setAttribute('aria-pressed',on)
  opener.title = on ? 'Back to '+name+'.qq' : 'Play Dead Shift here'
  const display = document.querySelector('.friend svg')
  display.toggleAttribute('hidden',!on)
  const image = display.querySelector('image')
  if (on && !image.hasAttribute('href')) image.setAttribute('href','court.jpg')
  if (on && !game.shadowRoot && !game.hasAttribute('aria-busy')) {
    game.setAttribute('aria-busy',true)
    game.textContent='Loading Dead Shift…'
    load('dead-shift.js?v=6').then(()=>{
      game.focusMode(expanded())
      game.visibility()
    }).catch(()=>{
      game.innerHTML='Could not load Dead Shift. <button>Try again</button>'
      game.querySelector('button').onclick=()=>{selectExample(false);selectExample(true)}
    }).finally(()=>game.removeAttribute('aria-busy'))
  }
  game.visibility?.()
  if (on) requestAnimationFrame(()=>{
    const r=game.getBoundingClientRect()
    if (r.bottom>innerHeight+6 && r.top>innerHeight*.25 && !game.hidden) {
      scrollBy(0,Math.min(r.bottom-innerHeight+16,Math.max(0,el('play').getBoundingClientRect().top)))
    }
  })
}
opener.onclick=()=>{
  selectExample(game.hidden)
  address(expanded())
}
el('reset').onclick=()=>choose(name,true)
for (const b of options) b.onclick = () => {
  if (name !== b.dataset.example) choose(b.dataset.example)
  else selectExample(false)
  address(expanded())
}
for(const b of styles)b.onclick=()=>{style=Number(b.dataset.style);preview(true)}
const home = document.querySelector('.brand').href
const playground = el('play-link').href
const base = document.querySelector('base')
function address(on, push = false) {
  if (!base) return
  const currentURL = new URL(location.href)
  const example = game.hidden ? name : 'dead-shift'
  if (example === 'links') currentURL.searchParams.delete('example')
  else currentURL.searchParams.set('example',example)
  const query = currentURL.search
  // Keep fragment links in the current document, including its unsaved drafts.
  base.href = home + query
  const url = (on ? playground : home) + query
  history[push ? 'pushState' : 'replaceState'](null, '', url)
}
function expand(on, navigate = true) {
  if (navigate) address(on, on)
  document.title = on ? 'Playground · qq' : 'The qq Programming Language'
  document.body.classList.toggle('expanded',on)
  const action=on?'Close the playground':'Open the playground'
  el('expand').title=action
  el('expand').setAttribute('aria-label',action)
  el('expand').innerHTML=on ? closeIcon : expandIcon
  game.focusMode?.(on)
  if(!game.hidden)game.focus({preventScroll:true})
  else if(on)source.focus({preventScroll:true})
  else el('expand').focus()
}
const expandIcon=el('expand').innerHTML, closeIcon=el('clipboard').querySelector('button').innerHTML
el('expand').onclick=()=>expand(!expanded())
el('play-link').onclick = e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  expand(true)
}
function restore() {
  const url = new URL(location.href)
  if (base) base.href = url.pathname === new URL(playground).pathname ? home + url.search : url.href
  const preset = url.searchParams.get('example')
  if (base || !name) {
    const showGame = preset === 'dead-shift'
    const next = showGame && name ? name : Object.hasOwn(programs,preset) ? preset : 'links'
    if (next !== name) choose(next)
    selectExample(showGame)
  }
  const open = url.hash ? url.hash === '#play' : url.pathname === new URL(playground).pathname
  if (open !== expanded()) expand(open, false)
}
window.onpopstate = restore
el('play').querySelector('a[href="#how"]').onclick = () => {
  if (expanded()) expand(false)
}
document.addEventListener('keydown',e=>{
  if(el('clipboard').open || e.defaultPrevented)return
  if(e.key==='Escape'){
    if(!game.hidden && game.collapseSource?.())return
    if(expanded())expand(false)
  }
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&el('play').contains(e.target)){
    e.preventDefault()
    if(e.repeat)return
    if(game.hidden)run()
    else game.rebuild?.()
  }
})
restore()

// The build prints the first ticket. Only fetch the compiler when someone tries a change.
;(() => {
  const printer=el('printer'), original=printer.textContent
  const edit=el('change-return'), copyFerry=el('copy-ferry')
  const booking=el('booking'), choices=booking.querySelectorAll('button')
  const passenger=el('passenger'), finding=el('finding'), booked=finding.textContent
  const panel=printer.closest('.pad'), log=el('ferry-log')
  let text=original, arg='keep', check

  function paint() {
    printer.innerHTML=highlight(text).split('\n').map(line=>'<span>'+line+'</span>').join('\n')
  }
  async function issue() {
    check?.abort()
    check=new AbortController()
    const {signal}=check
    panel.setAttribute('aria-busy','true')
    const result=await runProgram(text,{arg,scfg:true,signal}).catch(()=>null)
    if(signal.aborted)return
    panel.removeAttribute('aria-busy')
    const invalid=result?.stderr.includes('error[E130]')
    panel.dataset.result=result?.ok ? arg : invalid ? 'rejected' : 'failed'
    passenger.textContent=result?.ok ? result.stdout.trim() : '—'
    log.hidden=!invalid
    log.textContent=invalid ? result.stderr.trim() : ''
    if(invalid) {
      finding.innerHTML='<b>E130</b> · '+(arg==='cancel'
        ? 'Line 5 invalidates <code>guest</code>. Line 7 would print Pip’s ticket again.'
        : 'qq checks both paths. Pip would get two tickets if Cocoa cancelled.')
    } else {
      finding.textContent=!result?.ok ? 'Couldn’t run the compiler. Choose a booking to retry.'
        : arg==='cancel' ? 'Line 6 prints Pip’s ticket and returns before line 7.' : booked
    }
  }
  edit.onclick=()=>{
    text=text===original ? original.replace('return ','') : original
    edit.textContent=text===original ? 'Remove return' : 'Restore return'
    paint()
    issue()
  }
  for(const button of choices)button.onclick=()=>{
    arg=button.value
    for(const choice of choices)choice.setAttribute('aria-pressed',choice===button)
    issue()
  }
  copyFerry.onclick=()=>copy(text,'Code copied')
  edit.hidden=copyFerry.hidden=booking.hidden=false
  paint()
})()
