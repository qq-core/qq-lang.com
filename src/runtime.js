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
async function withAssetDeadline(read) {
  const downloads = new AbortController()
  const timer = setTimeout(() => downloads.abort(),30_000)
  try { return await read(downloads.signal) }
  finally {
    clearTimeout(timer)
    downloads.abort()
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
async function assets(name) {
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
    ]))
  }
  const [blob,wasm] = await (location.protocol === 'file:' ? bundled() : hosted())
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
