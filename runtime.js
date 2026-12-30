const browserFiles={"compiler.wasm":"compiler-characters.wasm?v=62958a988fe5","worker.js":"run-worker.js?v=1d6e4cfd5f27","reader.wasm":"reader.wasm?v=de628bae1a79","read-worker.js":"read-worker.js?v=332df72efe7d","dead-shift.js":"dead-shift.js?v=f7c1b1c52618"}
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
