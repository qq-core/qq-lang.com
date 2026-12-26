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
      worker.postMessage({compiler, source, arg, scfg})
    } catch {
      fail('This browser could not start the local qq worker.')
    }
  })
}
