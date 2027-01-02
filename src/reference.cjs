const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const docLine = /^\s*\/\/\/(?!\/)/
const annotation = /^\s*@\s*(zero_valid\b|non_exhaustive\b|intrinsic\s*\(\s*\w+\s*\))\s*/
const typePrefix = /^(?:@zero_valid )?(?:(?:packed )?(?=struct )|(?:@non_exhaustive )?(?=enum ))/
const blankOrComment = /^\s*(?:\/\/.*)?$/
function doc(lines, end) {
  let start = end
  while (start && docLine.test(lines[start - 1])) start--
  return lines.slice(start, end).map(s => s.replace(/^\s*\/\/\/ ?/, '').trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function sigs(root, qq, files, ...modes) {
  return execFileSync(qq, ['sigs', ...modes, '--no-deps', '--lines', ...files], {
    cwd: root, env: {...process.env, QQ_STD: path.resolve(root, 'std')}, encoding: 'utf8'
  })
}

function signatures(root, qq, files) {
  // Text mode renders complete signatures, including error aliases and externs.
  const text = sigs(root, qq, files, '--pub')
  const modules = []
  let lines, module, names
  for (const row of text.trimEnd().split(/\r?\n/)) {
    if (row === '# dir: std') continue
    if (row.endsWith('.qq')) {
      const name = path.basename(row, '.qq'), file = 'std/' + name + '.qq'
      assert.equal(file, files[modules.length])
      lines = fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/)
      const first = lines.findIndex(s => !docLine.test(s))
      const summary = /^(?:\s*$|(?:pub )?import |\/\/)/.test(lines[first]) ? doc(lines, first) : ''
      names = new Set()
      module = {name, file, doc: summary, symbols: [], reexports: new Map()}
      modules.push(module)
      continue
    }
    const sep = row.lastIndexOf(':'), sig = row.slice(0, sep), line = Number(row.slice(sep + 1))
    if (sig.startsWith('pub import ')) {
      const item = /^pub import "(?:std\/|\.\/)?([A-Za-z_]\w*)(?:\.qq)?": (\w+(?:, \w+)*)$/.exec(sig)
      assert(item, 'Unsupported standard library re-export in ' + module.file + ' ' + row)
      const file = 'std/' + item[1] + '.qq'
      for (const name of item[2].split(', ')) {
        if (!module.reexports.has(name)) module.reexports.set(name, new Set())
        module.reexports.get(name).add(file)
      }
      continue
    }
    const head = sig.replace(typePrefix, '').split('(', 1)[0].replace(/<[^>]+>/g, '')
    const decl = /^(const|type|struct|enum|iface|mut|extern) (?:".*?" )?(\w+)/.exec(head)
    const name = decl ? decl[2] : head
    const kind = decl ? decl[1] : name.includes('.') ? 'method' : 'fn'
    assert.match(name, /^[A-Za-z]\w*(?:\.[A-Za-z]\w*)?$/, row)
    let declaration = lines[line - 1]
    assert(!names.has(name) && declaration, row)
    let attr = annotation.exec(declaration)
    if (attr) {
      // Attributes can share a line or span several. Keep the first line for notes and links.
      let next = line
      while (attr) {
        if (attr[1] === 'zero_valid') assert(kind === 'struct' || kind === 'enum', row)
        else assert.equal(kind, attr[1] === 'non_exhaustive' ? 'enum' : 'fn', row)
        declaration = declaration.slice(attr[0].length)
        while (next < lines.length && blankOrComment.test(declaration)) declaration = lines[next++]
        attr = annotation.exec(declaration)
      }
      const type = kind === 'struct' ? '(?:packed\\s+)?struct' : 'enum'
      const start = kind === 'fn' ? name + '\\s*\\(' : type + '\\s+' + name + '\\b'
      assert.match(declaration, new RegExp('^\\s*(?:pub\\s+)?' + start), row)
    } else {
      assert.match(declaration, new RegExp('\\b' + name.split('.').at(-1) + '\\b'), row)
    }
    names.add(name)
    module.symbols.push({name, kind, sig, doc: doc(lines, line - 1), file: module.file, line})
  }
  assert(modules.length && modules.length === files.length)
  for (const m of modules) m.symbols.sort((a, b) => a.line - b.line)
  return modules
}

// qq doc gives each field, variant and interface method its own name.
// Keep those names on the defining type so its re-exports share them.
function addMembers(root, qq, modules) {
  const types = [...modules].flatMap(m => m.symbols.filter(s => ['struct', 'enum', 'iface'].includes(s.kind)))
  if (!types.length) return
  const files = new Set(types.map(s => s.file))
  const data = JSON.parse(sigs(root, qq, files, '--pub', '--json'))
  const declarations = new Map(data.modules.map(m => [m.file, m]))
  for (const type of types) {
    const item = declarations.get(type.file)[type.kind + 's']?.find(d => d.name === type.name)
    assert(item, type.sig)
    // Variants inherit visibility. The JSON can include private interface methods.
    const names = item.variants ?? item.fields?.map(f => f.name)
      ?? item.methods?.map(m => m.name).filter(name => !name.startsWith('_')) ?? []
    for (const name of names) assert.match(name, /^[A-Za-z_]\w*$/)
    if (names.length) type.members = names
    // The text form appends a note after the declaration. Match it against the
    // JSON fields before moving the explanation out of the code sample.
    const marked = item.fields?.filter(f => f.has_private_type).map(f => f.name)
    if (marked?.length) {
      const suffix = ' [module-private type in .' + marked.join(', .') + ']'
      assert(type.sig.endsWith(suffix), type.sig)
      type.sig = type.sig.slice(0, -suffix.length)
      type.privateFields = new Set(marked)
    }
  }
}

// Ordinary imports like std/_http_head need not appear in the public re-export graph.
function imports(source) {
  const result = new Map()
  for (const line of source) {
    if (!/^\s*import\s/.test(line)) continue
    for (const item of line.split('//', 1)[0].split(';')) {
      const match = /^\s*import\s+(?:"(?:std\/|\.\/)?(\w+)(?:\.qq)?"|std\/(\w+))(?:\s+as\s+(\w+))?\s*$/.exec(item)
      if (!match) continue
      const name = match[1] || match[2]
      result.set(match[3] || name, 'std/' + name + '.qq')
    }
  }
  return result
}

// A public field can use a type only its defining file can name.
// Check declarations so an array bound or an import alias won't count as a type.
function explainFields(row, module) {
  const record = module.structs.find(s => s.name === row.name)
  const local = new Set([...module.structs, ...module.enums ?? [], ...module.ifaces ?? []].map(t => t.name))
  for (const param of record.type_params ?? []) local.delete(param)
  for (const {name, ty} of record.fields ?? []) {
    if (row.privateFields ? !row.privateFields.has(name) : !row.members?.includes(name)) continue
    const notes = []
    for (const type of new Set(ty?.match(/(?<![\w.])_\w+(?![\w.])/g))) {
      if (!local.has(type)) continue
      notes.push('`' + name + '` is a public field. `' + type + '` is private to `' + row.file + '`.')
    }
    // An error alias can hide the private type entirely.
    if (row.privateFields && !notes.length) notes.push('`' + name + '` is a public field that uses a private type.')
    row.doc = [row.doc, ...notes].filter(Boolean).join(' ')
  }
}

// Explain private names at their definition, including re-exported declarations.
function explainPrivateNames(root, qq, modules) {
  const pending = [], files = new Set(), bindings = new Map(), sources = new Map()
  function source(file) {
    if (!sources.has(file)) sources.set(file, fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/))
    return sources.get(file)
  }
  for (const {file, symbols} of modules) {
    const rows = symbols.filter(s => s.kind === 'struct' ? s.privateFields || /\b_\w+/.test(s.sig)
      : ['fn', 'method'].includes(s.kind) && /(?:= | req .*)\b_\w+/.test(s.sig))
    if (!rows.length) continue
    files.add(file)
    pending.push(...rows)
    const names = imports(source(file))
    bindings.set(file, names)
    for (const {sig} of rows) {
      for (const [, name] of sig.matchAll(/\b(_\w+)\./g)) {
        if (names.has(name)) files.add(names.get(name))
      }
    }
  }
  if (!pending.length) return
  const data = JSON.parse(sigs(root, qq, files, '--json'))
  const declarations = new Map(data.modules.map(m => [m.file, m]))
  function value(file, key) {
    const [base, field] = key.split('.')
    const owner = field ? bindings.get(file).get(base) : file
    const constants = declarations.get(owner)?.consts || []
    const item = constants.find(c => c.name === (field || base))
    if (!item?.val) return
    // Retain hexadecimal literals such as packed colors. Never round a bound through Number.
    const line = source(owner)[item.line - 1]
    const hex = line?.match(/=\s*(0x[\da-f_]+)\b/i)?.[1]
    if (hex && /^\d+$/.test(item.val) && BigInt(hex.replaceAll('_', '')).toString() === item.val) return hex
    const expr = item.val.replace(/\b_\w+\b/g, name => {
      const literal = constants.find(c => c.name === name)?.val
      return /^\d+$/.test(literal) ? literal : name
    })
    if (/^[\d ()+*/%-]+$/.test(expr)) return expr
  }
  for (const row of pending) {
    const module = declarations.get(row.file)
    if (row.kind === 'struct') {
      explainFields(row, module)
      continue
    }
    const fn = module.fns.find(f => f.name === row.name && f.line === row.line)
    assert(fn, row.sig)
    const notes = []
    function resolve(name) {
      const literal = value(row.file, name)
      if (literal) (row.constants ??= new Map()).set(name, literal)
      return literal
    }
    for (const p of fn.params || []) {
      if (!/^_\w+(?:\.\w+)?$/.test(p.default)) continue
      const n = resolve(p.default)
      if (n) notes.push('`' + p.name + '` defaults to `' + n + '`.')
    }
    // A parameter or receiver field can hide a module constant with the same name.
    const fields = row.kind === 'method' && module.structs?.find(s => s.name === row.name.split('.')[0])?.fields
    const locals = new Set([...(fn.params || []), ...(fields || [])].map(p => p.name))
    const bounds = (fn.req || []).filter(r => !/["'`]/.test(r)).join(' ')
    for (const key of new Set(bounds.match(/(?<![\w.])_\w+(?:\.\w+)?(?![\w.])/g))) {
      if (locals.has(key.split('.')[0])) continue
      const n = resolve(key)
      if (n) notes.push('`' + key + '` is `' + n + '`.')
    }
    row.doc = [row.doc, ...notes].filter(Boolean).join(' ')
  }
}

function exportOwner(modules, file, name) {
  const pending = [file], seen = new Set()
  let owner
  while (pending.length) {
    const origin = pending.pop()
    if (seen.has(origin)) continue
    seen.add(origin)
    const module = modules.get(origin)
    const imports = module.reexports.get(name)
    if (module.symbols.some(s => s.name === name)) {
      assert(!owner || owner === module, 'Conflicting re-export of ' + name + ' in ' + file)
      owner = module
    } else {
      assert(imports, 'No public declaration for ' + name + ' in ' + origin)
    }
    if (imports) pending.push(...imports)
  }
  assert(owner, 'No public declaration for ' + name + ' re-exported by ' + file)
  return owner
}

function reference(root, qq = path.resolve(root, 'bin/qq')) {
  const std = path.resolve(root, 'std')
  const files = fs.readdirSync(std).filter(f => !f.startsWith('_') && f.endsWith('.qq')).sort().map(f => 'std/' + f)
  const modules = new Map()
  for (let batch = files; batch.length;) {
    const next = new Set()
    for (const module of signatures(root, qq, batch)) {
      modules.set(module.file, module)
      for (const imports of module.reexports.values()) {
        for (const file of imports) next.add(file)
      }
    }
    batch = [...next].filter(file => !modules.has(file)).sort()
  }
  addMembers(root, qq, modules.values())
  explainPrivateNames(root, qq, modules.values())
  return files.map(file => {
    const {reexports, ...module} = modules.get(file)
    if (!reexports.size) return module
    const symbols = new Map(module.symbols.map(s => [s.name, s]))
    for (const [name, paths] of reexports) {
      const owner = exportOwner(modules, file, name)
      // A public import can name a module that re-exports the same declaration.
      const via = [...paths].filter(path => path !== owner.file)
      for (const symbol of owner.symbols) {
        if ((symbol.name === name || symbol.name.startsWith(name + '.')) && !symbols.has(symbol.name)) {
          symbols.set(symbol.name, via.length && symbol.name === name ? {...symbol, via} : symbol)
        }
      }
    }
    return {...module, symbols: [...symbols.values()]}
  })
}

module.exports = {reference}
