const browserFiles={"compiler.wasm":"compiler-characters.wasm?v=5035388fb04f","worker.js":"worker.js?v=6f24f7d8472e","reader.wasm":"reader.wasm?v=f53acd5ee8d1","read-worker.js":"read-worker.js?v=5d82195315c6","dead-shift.js":"dead-shift.js?v=0ea24b7cbd74"}
const columnSection="qq.character-columns"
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
    const fail = stderr => finish({ok: false, stdout: '', stderr, output: stderr, result: null})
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
async function assets(name) {
  const compiler = name === 'compiler'
  const compile = bytes => compiler ? WebAssembly.compile(bytes) : bytes
  async function download(file) {
    const response = await fetch(browserFiles[file], {mode:'same-origin'})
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
  return compiler
    ? {workerURL, wasm, byteColumns:WebAssembly.Module.customSections(wasm,columnSection).length === 0}
    : {workerURL, bytes:wasm}
}

async function runProgram(text, options) {
  runtime ??= assets('compiler').catch(err=>{runtime=null;throw err})
  const {wasm,workerURL,byteColumns} = await runtime
  return Object.assign(await runQQ(wasm,text,{...options,workerURL}),{byteColumns})
}
