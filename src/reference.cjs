const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const docLine = /^\s*\/\/\/(?!\/)/
function doc(lines, end) {
  let start = end
  while (start && docLine.test(lines[start - 1])) start--
  return lines.slice(start, end).map(s => s.replace(/^\s*\/\/\/ ?/, '').trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function reference(root, qq = path.resolve(root, 'bin/qq')) {
  const std = path.resolve(root, 'std')
  const files = fs.readdirSync(std).filter(f => !f.startsWith('_') && f.endsWith('.qq')).sort().map(f => 'std/' + f)
  // Text mode renders complete signatures, including error aliases and externs.
  const text = execFileSync(qq, ['sigs', '--pub', '--no-deps', '--lines', ...files], {
    cwd: root, env: {...process.env, QQ_STD: std}, encoding: 'utf8'
  })
  const modules = []
  let lines, symbols, names
  for (const row of text.trimEnd().split(/\r?\n/)) {
    if (row === '# dir: std') continue
    if (row.endsWith('.qq')) {
      const name = path.basename(row, '.qq'), file = 'std/' + name + '.qq'
      assert.equal(file, files[modules.length])
      lines = fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/)
      const first = lines.findIndex(s => !docLine.test(s))
      const summary = /^(?:\s*$|import |\/\/)/.test(lines[first]) ? doc(lines, first) : ''
      symbols = []
      names = new Set()
      modules.push({name, file, doc: summary, symbols})
      continue
    }
    const sep = row.lastIndexOf(':'), sig = row.slice(0, sep), line = Number(row.slice(sep + 1))
    const head = sig.replace(/^(?:@non_exhaustive (?=enum )|packed (?=struct ))/, '').split('(', 1)[0].replace(/<[^>]+>/g, '')
    const decl = /^(const|type|struct|enum|iface|mut|extern) (?:".*?" )?(\w+)/.exec(head)
    const name = decl ? decl[2] : head
    const kind = decl ? decl[1] : name.includes('.') ? 'method' : 'fn'
    assert.match(name, /^[A-Za-z]\w*(?:\.[A-Za-z]\w*)?$/, row)
    let declaration = lines[line - 1]
    assert(!names.has(name) && declaration, row)
    if (kind === 'enum' && /^\s*@non_exhaustive\s*(?:\/\/.*)?$/.test(declaration)) {
      declaration = lines.slice(line).find(s => !/^\s*(?:\/\/.*)?$/.test(s))
    }
    assert.match(declaration ?? '', new RegExp('\\b' + name.split('.').at(-1) + '\\b'), row)
    names.add(name)
    symbols.push({name, kind, sig, doc: doc(lines, line - 1), line})
  }
  assert(modules.length && modules.length === files.length)
  for (const m of modules) m.symbols.sort((a, b) => a.line - b.line)
  return modules
}

module.exports = {reference}
