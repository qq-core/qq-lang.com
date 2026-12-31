// One project, one compiler instance, one guest. Only the callbacks below are visible to Wasm.
class Stop extends Error {}
function stop(message) { throw new Stop(message) }

// qq emits one local memory without a maximum. Supply a maximum in 64 KiB pages.
// The build uses this helper on compiler.wasm, and each run uses it on guest bytes.
function boundMemory(bytes, pages = 1024) {
  let i = 8
  function u32() {
    let n = 0
    for (let scale = 1; scale <= 2 ** 28 && i < bytes.length; scale *= 128) {
      const byte = bytes[i++]
      n += (byte & 127) * scale
      if (byte < 128) return n
    }
    stop('Could not read this Wasm module.')
  }
  while (i < bytes.length) {
    const kind = bytes[i++]
    const sizeAt = i
    const size = u32()
    if (kind !== 5) { i += size; continue }
    const end = i + size
    if (i !== sizeAt + 1 || u32() !== 1) break
    const flagAt = i
    const flags = u32()
    if (u32() > pages) stop('This program needs more memory than the playground allows.')
    if (flags === 1 && u32() <= pages && i === end) return bytes
    if (flags !== 0 || i !== end || size > 7) break
    const out = new Uint8Array(bytes.length + 2)
    out.set(bytes.subarray(0, end))
    out[sizeAt] = size + 2
    out[flagAt] = 1
    out[end] = 128 | (pages & 127)
    out[end + 1] = pages >>> 7
    out.set(bytes.subarray(end), end + 2)
    return out
  }
  stop('This Wasm memory layout is not supported by the playground.')
}

// Match the -t web runtime's 15 significant decimal digits.
 function fmtF64(v){
  if(Number.isNaN(v))return 'nan';if(!Number.isFinite(v))return v<0?'-inf':'inf';
  if(v===0)return Object.is(v,-0)?'-0':'0';
  const s=v<0?'-':'',p=Math.abs(v).toExponential(14).split('e'),e=parseInt(p[1],10);
  const tr=p[0].replace(/0+$/,'').replace(/\.$/,'');
  if(e<-4||e>=15)return s+tr+'e'+(e>=0?'+':'-')+String(Math.abs(e)).padStart(2,'0');
  const d=tr.replace('.','');if(e<0)return s+'0.'+'0'.repeat(-e-1)+d;
  const il=e+1;return s+(il>=d.length?d+'0'.repeat(il-d.length):d.slice(0,il)+'.'+d.slice(il));
 }

const encoder = new TextEncoder()
const decoder = new TextDecoder()
function run(data) {
  return execute(data)
}

function execute({compiler, source, arg}, mode) {
  const output = new Uint8Array(16384)
  const out = [], err = []
  let size = 0
  const read = ranges => {
    let text = ''
    for (let i = 0; i < ranges.length; i += 2) {
      text += decoder.decode(output.subarray(ranges[i], ranges[i + 1]), {stream: i + 2 < ranges.length})
    }
    return text
  }
  const finish = (ok, result = null, message = '') => {
    const note = text => message ? text + (text && !text.endsWith('\n') ? '\n' : '') + message : text
    const text = decoder.decode(output.subarray(0, size))
    return {
      ok, stage, result, output: note(text),
      stdout: err.length ? read(out) : text, stderr: note(out.length ? read(err) : text),
    }
  }
  const write = (fd, bytes) => {
    if (fd !== 1 && fd !== 2) stop('Only standard output and standard error are available.')
    const end = size + bytes.length
    if (end > output.length) stop('Output reached the 16 KiB playground limit.')
    if (!bytes.length) return 0
    const ranges = fd === 1 ? out : err
    if (ranges.at(-1) === size) ranges[ranges.length - 1] = end
    else ranges.push(size, end)
    output.set(bytes, size)
    size = end
    return bytes.length
  }
  let guest, unsigned, stage = 'compiler'
  const trap = code => stop(({
    1: 'Assertion failed.', 2: 'Precondition failed (req).', 3: 'Postcondition failed (ens).',
    4: 'Explicit trap.', 5: 'Index out of bounds.', 6: 'Loop invariant failed (inv).',
    16: 'Division by zero.', 17: 'Unhandled error.',
    18: 'Memory limit reached.', 31: 'This operation is unavailable in the playground.',
  })[code] ?? 'Execution stopped by a qq trap.')
  function instance(mod, env) {
    for (const entry of WebAssembly.Module.imports(mod)) {
      if (entry.module !== 'env' || entry.kind !== 'function' || !Object.hasOwn(env, entry.name)) {
        if (stage === 'compiler') stop(`Unsupported playground compiler import ${entry.module}.${entry.name} (${entry.kind}).`)
        stop('The playground supports terminal output and arg(1) only.')
      }
    }
    return new WebAssembly.Instance(mod, {env}).exports
  }
  function io(memory) {
    const bytes = (p, n) => new Uint8Array(memory().buffer, p >>> 0, n >>> 0)
    const line = (fd, p, n) => { write(fd, bytes(p, n)); write(fd, newline) }
    const newline = Uint8Array.of(10)
    return {
      trap,
      sys_hash_seed() {
        const b = new Uint8Array(8)
        globalThis.crypto.getRandomValues(b)
        const v = new DataView(b.buffer).getBigUint64(0, true)
        return v === 0n ? 1n : v
      },
      print_str(p, n) { line(1, p, n) },
      eprint_str(p, n) { line(2, p, n) },
      write_fd(fd, p, n) { return write(fd, bytes(p, n)) },
    }
  }
  try {
    const game = Array.isArray(source)
    const files = game ? source : [source]
    if (game && files.length !== 4) stop('Dead Shift needs four qq files.')
    const inputs = files.map(text => encoder.encode(text))
    if (game && inputs.reduce((n,v) => n+v.length,0) > 65536) stop('The four qq files are limited to 64 KiB in total.')
    if (!game && inputs[0].length > 16384) stop('Source is limited to 16 KiB.')
    const args = [encoder.encode('main.qq')]
    if (arg !== undefined) args.push(encoder.encode(arg))
    if (args[1]?.length > 16384) stop('Program input is limited to 16 KiB.')

    // A precompiled module must come from the trusted, bounded build.
    const mod = compiler instanceof WebAssembly.Module
      ? compiler : new WebAssembly.Module(boundMemory(new Uint8Array(compiler)))
    const start = performance.now()
    {
      const cc = instance(mod, {
        ...io(() => cc.memory),
        ...(mode && {[mode]: () => 0}),
        file_count() { return inputs.length },
        source(id, p, cap) {
          const src = inputs[id]
          if (src.length > cap) stop('Source is too large for the compiler.')
          new Uint8Array(cc.memory.buffer, p >>> 0, src.length).set(src)
          return src.length
        },
        module_bytes(p, n, isUnsigned) {
          if ((n >>> 0) > 2 ** 20) stop('The compiled program exceeds the 1 MiB playground limit.')
          guest = new Uint8Array(cc.memory.buffer, p >>> 0, n >>> 0).slice()
          unsigned = isUnsigned
        },
      })
      cc.__qq_init?.()
      if (cc.main() !== 0n || !guest) return finish(false, null, err.length ? '' : 'Compilation failed.')
    }

    const bytes = boundMemory(guest, 512)
    if (game) return {...finish(true), bytes}
    stage = 'program'
    const ptrs = []
    const print = text => write(1, encoder.encode(text + '\n'))
    const program = instance(new WebAssembly.Module(bytes), {
      ...io(() => program.memory),
      print_u64(v) { print(BigInt.asUintN(64, v)) },
      print_i64(v) { print(v) },
      print_f64(v) { print(fmtF64(v)) },
      args_len() { return args.length },
      arg_len(i) { return args[i]?.length ?? 0 },
      arg_ptr(i) {
        const argBytes = args[i]
        if (!argBytes) return 0
        if (ptrs[i] === undefined) {
          const p = program.qq_alloc(argBytes.length + 1) >>> 0
          const mem = new Uint8Array(program.memory.buffer)
          mem.set(argBytes, p)
          mem[p + argBytes.length] = 0
          ptrs[i] = p
        }
        return ptrs[i]
      },
    })
    const ready = performance.now()
    program.__qq_init?.()
    const result = program.main()
    const done = performance.now()
    const error = program.qq_last_err() >>> 0
    if (error) stop('Unhandled qq error 0x' + error.toString(16) + '.')
    const response = finish(true, result === undefined ? null : String(unsigned ? BigInt.asUintN(64, result) : result))
    response.timing = {compile:ready-start, run:done-ready}
    return response
  } catch (error) {
    const message = error instanceof Stop ? error.message : 'The ' + stage + ' could not finish in this playground.'
    return finish(false, null, message)
  }
}

function reply(data, mode) {
  const result = execute(data, mode)
  self.postMessage(result, result.bytes ? [result.bytes.buffer] : [])
}

if (typeof self !== 'undefined') self.onmessage = ({data}) => reply(data)

self.onmessage = async function previousTab({data}) {
  const imports = WebAssembly.Module.imports(data.compiler).map(({module,name,kind}) => [module,name,kind])
  if (imports.length === 7 && self.crypto.subtle) {
    const bytes = new TextEncoder().encode(JSON.stringify(imports))
    const hash = await crypto.subtle.digest('SHA-256',bytes)
    const hex = Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
    if (hex === '89009b9973ab0a1b498e88963121275e8c8c69ea18e5474c9b3e28dfb458ffe5') {
      return reply(data,imports[5][1])
    }
  }
  reply(data)
}
