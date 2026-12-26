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
