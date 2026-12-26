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
