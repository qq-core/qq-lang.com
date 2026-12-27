const module={exports:{}}
const randomBytes = n => {
  const bytes = new Uint8Array(n)
  globalThis.crypto.getRandomValues(bytes)
  return {readBigUInt64LE: () => new DataView(bytes.buffer).getBigUint64(0,true)}
}

// Run the compiler’s parser locally. No source text leaves the editor.
async function makeReader(bytes, { linesOnly = false } = {}) {
  const module = await WebAssembly.compile(bytes)
  const maxBytes = 128 * 1024
  const encode = new TextEncoder(), decode = new TextDecoder('utf-8', { fatal: true })
  let app, ptr, size, result
  const env = {
    arg_ptr: () => ptr, arg_len: () => size,
    print_str(p, n) { result = decode.decode(new Uint8Array(app.memory.buffer, p, n)) },
    write_fd: (_, p, n) => n,
    sys_hash_seed: () => randomBytes(8).readBigUInt64LE() || 1n,
    eprint_str() { },
    trap() { throw new Error('qq could not render this file.') }
  }
  return function project(src, style) {
    if (![1, 2, 3].includes(style)) throw new Error('Unknown reading style.')
    // The first byte is a style digit. Bit 2 skips navigation metadata.
    const mode = linesOnly ? style | 4 : style
    const input = src.length <= maxBytes && encode.encode(mode + src)
    if (!input || input.length > maxBytes + 1) return paused('This file exceeds 128 KiB.')
    if (!app) {
      app = new WebAssembly.Instance(module, { env }).exports
      app.__qq_init?.()
    }
    try {
      size = input.length
      ptr = app.qq_alloc(size + 1)
      const memory = new Uint8Array(app.memory.buffer)
      memory.set(input, ptr)
      memory[ptr + size] = 0
      result = ''
      const status = app.main()
      app.qq_free?.(ptr)
      if (status || !result) return paused('Finish the qq expression to resume.')
      const view = JSON.parse(result)
      view.mixed ??= /^(?:#|\/\/) qq \| /m.test(view.text)
      if (!linesOnly) mapSites(src, view)
      return view
    } catch (error) {
      app = undefined
      return paused(error.message)
    }
  }
}

function paused(reason) {
  return { text: 'Reading paused. ' + reason, lines: [], sites: [], paused: true }
}

// The compiler reports UTF-8 byte offsets. VS Code counts UTF-16 code units.
function offsets(s) {
  const start = s.search(/[^\x00-\x7F]/)
  if (start < 0) return i => i
  const points = new Uint32Array((s.length - start) * 3 + 1)
  for (let i = start, byte = 0; i < s.length;) {
    const n = s.codePointAt(i)
    byte += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4
    points[byte] = i += n > 65535 ? 2 : 1
  }
  return i => i <= start ? i : points[i - start]
}

function mapSites(source, view) {
  const src = offsets(source), dst = offsets(view.text)
  // The two streams are ordered by rendered position. Source order can differ.
  const sites = view.sites, links = view.links
  const merged = links ? new Array(sites.length + links.length) : sites
  let i = 0, j = 0
  for (let k = 0; k < merged.length; k++) {
    const translated = links && j < links.length && (i === sites.length || links[j][0] < sites[i][0])
    const span = translated ? links[j++] : sites[i++]
    const v = span[0], s = span[1], n = span[2]
    const at = dst(v), start = src(s)
    const value = view.text.slice(at, dst(v + (translated ? span[3] : n)))
    if (translated) {
      merged[k] = { at, start, value, symbol: false, sourceValue: source.slice(start, src(s + n)) }
    } else {
      const symbol = /^[a-zA-Z_]\w*$/.test(value) && value !== 'true' && value !== 'false' &&
        value.length === n && source.startsWith(value, start)
      merged[k] = { at, start, value, symbol }
    }
  }
  if (links) {
    view.sites = merged
    delete view.links
  }
}

function starts(text) {
  const list = [0]
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) list.push(i + 1)
  return list
}
function bound(items, test) {
  let lo = 0, hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (test(items[mid])) hi = mid
    else lo = mid + 1
  }
  return lo
}

module.exports = { makeReader, starts, bound }

function readSpans(sites = []) {
  const spans = []
  for (const {start,at,value,symbol,sourceValue} of sites) {
    const word = sourceValue ?? (symbol ? value : '')
    if (word && value) spans.push([start,start+word.length,at,at+value.length])
  }
  return spans.sort((a,b)=>a[0]-b[0])
}

if (typeof self === 'undefined') module.exports = readSpans
else {
  let reader
  self.onmessage = async ({data:{id,source,style,words,bytes}}) => {
    try {
      reader ??= module.exports.makeReader(bytes, {linesOnly:!words})
      const project = await reader
      const {text,lines,mixed,paused,sites} = project(source,style)
      self.postMessage({id,text:text.trimEnd(),lines,mixed,paused,words:words ? readSpans(sites) : undefined})
    } catch {
      reader = null
      self.postMessage({id,unavailable:true})
    }
  }
}
