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

function signatures(root, qq, files) {
  const std = path.resolve(root, 'std')
  // Text mode renders complete signatures, including error aliases and externs.
  const text = execFileSync(qq, ['sigs', '--pub', '--no-deps', '--lines', ...files], {
    cwd: root, env: {...process.env, QQ_STD: std}, encoding: 'utf8'
  })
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
  return files.map(file => {
    const {reexports, ...module} = modules.get(file)
    if (!reexports.size) return module
    const symbols = new Map(module.symbols.map(s => [s.name, s]))
    for (const name of reexports.keys()) {
      const owner = exportOwner(modules, file, name)
      for (const symbol of owner.symbols) {
        if ((symbol.name === name || symbol.name.startsWith(name + '.')) && !symbols.has(symbol.name)) {
          symbols.set(symbol.name, symbol)
        }
      }
    }
    return {...module, symbols: [...symbols.values()]}
  })
}

module.exports = {reference}
