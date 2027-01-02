const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const {library} = require('../src/library.cjs')

test('the library index preserves module notes and links to the defining source', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-site-reference-'))
  t.after(() => fs.rmSync(root, {recursive:true, force:true}))
  const std = path.join(root, 'std')
  fs.mkdirSync(std)
  const files = {
    'tables.qq': {source:['pkg value() uint: 1'], rows:[]},
    'runes.qq': {source:['pub import std/_codec: next'], rows:['pub import "std/_codec": next:1']},
    'str.qq': {
      source: ['/// Validate the encoded bytes.', '@ intrinsic(utf8_valid)',
        'is_utf8(s str) bool: s.len==0', '', '/// A check result.',
        '@non_exhaustive // More results may be added.', '', 'enum Result: Ready',
        '/// A response.', '@non_exhaustive pub enum Response: Accepted',
        '/// A small record.', '@zero_valid pub packed struct Header: value uint',
        '/// One possible state.', '@non_exhaustive // More states may follow.',
        '@zero_valid', 'pub enum State: Ready', 'iface Sink:', '  write(s str)', '  _flush()'],
      rows: ['is_utf8(s str) bool:2', '@non_exhaustive enum Result:6', '@non_exhaustive enum Response:10',
        '@zero_valid packed struct Header {value}:12', '@zero_valid @non_exhaustive enum State: Ready:14',
        'iface Sink: write(s str); _flush():17'],
      structs: [{name:'Header', fields:[{name:'value'}]}],
      enums: [{name:'Result', variants:['Ready']}, {name:'Response', variants:['Accepted']},
        {name:'State', variants:['Ready']}],
      ifaces: [{name:'Sink', methods:[{name:'write'}, {name:'_flush'}]}]
    },
    'packet.qq': {
      source: ['struct _Meta: offset uint', 'type Missing=missing(_Meta)',
        'struct Item: info _Meta, read fn() uint!Missing', 'struct Callback: call fn() uint!Missing',
        'struct Legacy: info _Meta'],
      rows: ['struct Item {info _Meta, read fn() uint!Missing} [module-private type in .info, .read]:3',
        'struct Callback {call fn() uint!Missing} [module-private type in .call]:4',
        'struct Legacy {info _Meta}:5'],
      privateStructs: [{name:'_Meta'}],
      structs: [{name:'Item',fields:[{name:'info',ty:'_Meta',has_private_type:true},
        {name:'read',ty:'fn() uint!Missing',has_private_type:true}]},
        {name:'Callback',fields:[{name:'call',ty:'fn() uint!Missing',has_private_type:true}]},
        {name:'Legacy',fields:[{name:'info',ty:'_Meta'}]}]
    },
    'unicode.qq': {
      source: ['/// Unicode scalar operations.', '///', '/// Read and check a value.',
        '/// - `next` reads a scalar.', '///   It advances by one value.', '/// - `valid` checks `cp < 128`.',
        '///', '/// See the public signatures below.', 'pub import std/_bridge: next, Scalar',
        'pub import "./_relay.qq": next, Scalar', '', '/// Check one value.',
        'valid(cp uint) bool: cp<128', 'Scalar.is_zero() bool: self.cp==0'],
      rows: ['pub import "std/_bridge": next, Scalar:9', 'pub import "./_relay.qq": next, Scalar:10',
        'valid(cp uint) bool:13', 'Scalar.is_zero() bool:14']
    },
    '_bridge.qq': {
      source: ['pub import std/_codec: next, Scalar'],
      rows: ['pub import "std/_codec": next, Scalar:1']
    },
    '_relay.qq': {
      source: ['pub import std/_codec: next, Scalar'],
      rows: ['pub import "std/_codec": next, Scalar:1']
    },
    '_codec.qq': {
      source: ['/// Read the next scalar.', 'next(cp uint, _end uint, step uint=_STEP, limit uint=_bounds.MAX) uint req cp <= _END && cp <= _end: cp+step', '',
        'struct Scalar: cp uint, cells vec.Vec<_Cell>, bytes byte[_WIDTH]', 'Scalar.value() uint: self.cp',
        'Scalar.is_zero() bool: false', 'other() uint: 0', 'const _STEP uint=0x02',
        'const _END uint=_LARGE - 8', 'const _LARGE uint=9007199254740993', 'import std/_limits as _bounds', 'const _end uint=3',
        'struct _Cell: offset uint', 'const _WIDTH uint=4'],
      rows: ['next(cp uint, _end uint, step = _STEP, limit = _bounds.MAX) uint req cp <= _END && cp <= _end:2',
        'struct Scalar {cp, cells vec.Vec<_Cell>, bytes byte[_WIDTH]} [module-private type in .cells]:4', 'Scalar.value() uint:5', 'Scalar.is_zero() bool:6', 'other() uint:7'],
      structs: [{name:'Scalar', fields:[{name:'cp'}, {name:'cells',ty:'vec.Vec<_Cell>',has_private_type:true}, {name:'bytes',ty:'byte[_WIDTH]'}]}],
      privateStructs: [{name:'_Cell'}],
      consts: [{name:'_STEP',val:'2',line:8}, {name:'_END',val:'_LARGE - 8',line:9},
        {name:'_LARGE',val:'9007199254740993',line:10}, {name:'_end',val:'3',line:12}],
      fns: [{name:'next',line:2,params:[{name:'cp'},{name:'_end'},{name:'step',default:'_STEP'},{name:'limit',default:'_bounds.MAX'}],
        req:['cp <= _END && cp <= _end']}]
    },
    '_limits.qq': {source:['const MAX uint=0x2a'], consts:[{name:'MAX',val:'42',line:1}]}
  }
  files['unicode.qq'].source.push('const _STEP uint=7')
  files['unicode.qq'].consts = [{name:'_STEP',val:'7'}]
  const rows = {}
  const declarations = {}, types = {}
  for (const [file, fixture] of Object.entries(files)) {
    fs.writeFileSync(path.join(std, file), fixture.source.join('\n') + '\n')
    rows['std/' + file] = fixture.rows
    const {consts, fns, structs, enums, ifaces} = fixture
    declarations['std/' + file] = {file:'std/'+file, consts, fns,
      structs:[...structs ?? [], ...fixture.privateStructs ?? []]}
    types['std/' + file] = {file:'std/'+file, structs, enums, ifaces}
  }
  const qq = path.join(root, 'qq')
  const script = [
    '#!/usr/bin/env node',
    'const rows = ' + JSON.stringify(rows),
    'if (process.argv[2] === "find") {',
    '  console.log(JSON.stringify([{hits:[{mod:"unicode",name:"next",line:9},{mod:"unicode",name:"Scalar.cp",line:9}]}]))',
    '  process.exit()',
    '}',
    'if (process.argv.includes("--json")) {',
    '  const declarations = process.argv.includes("--pub") ? ' + JSON.stringify(types) + ' : ' + JSON.stringify(declarations),
    '  if (!process.argv.includes("--no-deps")) process.exit(1)',
    '  const modules = process.argv.filter(arg => arg.startsWith("std/")).map(file => declarations[file])',
    '  console.log(JSON.stringify({modules}))',
    '  process.exit()',
    '}',
    'console.log("# dir: std")',
    'for (const file of process.argv.slice(6)) console.log([file.slice(4), ...rows[file]].join("\\n"))'
  ].join('\n') + '\n'
  fs.writeFileSync(qq, script, {mode:0o755})

  const html = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const index = library(root, qq, 'https://example.test/source', html)
  const {body} = index
  const entry = (name, mod = 'unicode') => (body.split('<div id="' + mod + '.' + name + '"')[1] || '').split('</div>', 1)[0]
  assert.match(body, /<p>Unicode scalar operations\.<\/p><p>Read and check a value\.<\/p><ul>/)
  assert.match(body, /<li><code>next<\/code> reads a scalar\.\s+It advances by one value\.<\/li>/)
  assert.match(body, /<li><code>valid<\/code> checks <code>cp &lt; 128<\/code>\.<\/li><\/ul><p>See the public signatures below\.<\/p>/)
  assert.match(entry('valid'), /\/std\/unicode\.qq#L13/)
  assert.equal(body.match(/id="unicode\.next"/g)?.length, 1)
  assert.match(entry('next'), /<code>next\(cp uint, _end uint, step = _STEP, limit = _bounds\.MAX\) uint req cp &lt;= _END &amp;&amp; cp &lt;= _end<\/code>/)
  assert.match(entry('next'), /\/std\/_codec\.qq#L2">source<\/a><\/dt><dd>Read the next scalar\./)
  assert.match(entry('next'), /<code>step<\/code> defaults to <code>0x02<\/code>\. <code>limit<\/code> defaults to <code>0x2a<\/code>\./)
  assert.match(entry('next'), /<code>_END<\/code> is <code>9007199254740993 - 8<\/code>\.<\/dd>/)
  assert.match(entry('next'), /data-via="std\/_bridge\.qq std\/_relay\.qq"/)
  assert.match(entry('next'), /data-find="std\/unicode\.qq:9"/)
  assert.match(entry('Scalar'), /data-members="cp cells bytes".*data-find="std\/unicode\.qq:9" href=".*\/std\/_codec\.qq#L4/)
  assert.match(entry('Scalar'), /<dd><code>cells<\/code> is a public field\. <code>_Cell<\/code> is private to <code>std\/_codec\.qq<\/code>\.<\/dd>$/)
  assert.doesNotMatch(body, /\[module-private type in /)
  const info = '<code>info</code> is a public field. <code>_Meta</code> is private to <code>std/packet.qq</code>.'
  const alias = name => '<code>' + name + '</code> is a public field that uses a private type.'
  const item = entry('Item', 'packet')
  assert.match(item, /data-members="info read"><dt><code>struct Item \{info _Meta, read fn\(\) uint!Missing\}<\/code>/)
  assert(item.endsWith('<dd>' + info + ' ' + alias('read') + '</dd>'))
  assert(entry('Callback', 'packet').endsWith('<dd>' + alias('call') + '</dd>'))
  assert(entry('Legacy', 'packet').endsWith('<dd>' + info + '</dd>'))
  assert.match(entry('Scalar.value'), /\/std\/_codec\.qq#L5/)
  assert.match(entry('Scalar.is_zero'), /\/std\/unicode\.qq#L14/)
  assert.doesNotMatch(body, /id="_(?:codec|bridge|relay|limits)"|id="unicode\.(?:other|_STEP|MAX)"/)
  assert.match(body, /id="str\.is_utf8".*?\/std\/str\.qq#L2">source<\/a><\/dt><dd>Validate the encoded bytes\.<\/dd>/)
  assert.match(body, /id="str\.Result".*?\/std\/str\.qq#L6">source<\/a><\/dt><dd>A check result\.<\/dd>/)
  assert.match(body, /id="str\.Response".*?\/std\/str\.qq#L10">source<\/a><\/dt><dd>A response\.<\/dd>/)
  assert.match(body, /id="str\.Header" data-members="value"><dt><code>@zero_valid packed struct Header .*?\/std\/str\.qq#L12">source<\/a><\/dt><dd>A small record\.<\/dd>/)
  assert.match(body, /id="str\.State" data-members="Ready"><dt><code>@zero_valid @non_exhaustive enum State: Ready.*?\/std\/str\.qq#L14">source<\/a><\/dt><dd>One possible state\.<\/dd>/)
  assert.match(body, /id="str\.Sink" data-members="write">/)

  const {docs} = require('../src/markdown.cjs')
  for (const file of ['SPEC.md','CONTRIBUTING.md','examples/README.md','editors/vscode/README.md',
    'llms.txt','ai.txt','skills/qq/SKILL.md']) {
    fs.mkdirSync(path.dirname(path.join(root,file)), {recursive:true})
    fs.writeFileSync(path.join(root,file), '# Guide\n')
  }
  const render = library => docs(root,{},'https://example.test/',()=>{},false,library).find(p=>p.slug==='stability').body
  const tiers = (rows, keywords=[]) => {
    const note = 'These tiers describe API stability, not implementation-audit completion. Passing an implementation audit does not freeze an API. Files whose names start with `_` are internal.'
    const table = [note, '', '| Tier | Modules | Verification baseline |', '| --- | --- | --- |', ...rows]
    fs.writeFileSync(path.join(root,'STABILITY.md'), [...table, '', ...keywords].join('\r\n'))
    return render(index)
  }
  const publicRow = '| `Evolving` | `str`, `runes`, `unicode`, `packet` | Tests |'
  const helperRow = '| `Internal` | `tables` | Package helpers with no public declarations. Check a file with `qq sigs --pub --no-deps std/tables.qq`. |'
  const oldRow = '| `Evolving` | `str`, `tables`, `runes`, `unicode`, `packet` | Tests |'
  const old = tiers([oldRow])
  const skill = 'skills/qq/SKILL.md'
  const guide = ['<!-- qq guide std -->', '```text',
    'std/unicode  next(cp uint, _end uint, step uint = _STEP, limit uint = _bounds.MAX) uint req cp <= _END && cp <= _end',
    '```'].join('\r\n')
  const tail = '\r\n\r\n## Examples\r\n'
  const note = '`_STEP` is `0x02`. `_bounds.MAX` is `0x2a`. `_END` is `9007199254740993 - 8`.'
  fs.writeFileSync(path.join(root,skill), guide+tail)
  for (const [version,preview] of [['v0.8.24',false],['v0.8.24',true],['v0.8.25',false]]) {
    const saved = new Map()
    docs(root,{version},'https://example.test/',(file,text)=>saved.set(file,text),preview,index)
    const extra = !preview && version==='v0.8.24' ? '\r\n\r\n'+note : ''
    assert(saved.get(skill).endsWith(guide+extra+tail),saved.get(skill))
  }
  // Standalone Markdown rendering has no compiler inventory.
  const plain = render()
  assert.match(plain, /<code>str<\/code>, <code>tables<\/code>, <code>runes<\/code>/)
  assert.doesNotMatch(plain, /library\.html#|<code>Internal<\/code>|files with no public declarations/)
  assert.match(old, /files with no public declarations/)
  assert.match(old, /<a href="library.html#runes"><code>runes<\/code><\/a>/)
  assert.match(old, /<code>Internal<\/code>[\s\S]*<td data-label="Modules"><code>tables<\/code><\/td>/)
  assert.equal(tiers([publicRow,helperRow]), old)
  assert.throws(() => tiers([oldRow,helperRow]), /Internal helper.*tables/)
  assert.throws(() => tiers([publicRow]), /Missing modules.*tables/)
  assert.throws(() => tiers([publicRow,publicRow]), /repeated module.*str/)
  const words = tiers([oldRow], [
    '- **Reserved keywords (31 total, exact parity across `selfhost/src/lex.qq` and `src/lexer/token.rs`):** `as`, `break`, `catch`, `const`, `continue`, `defer`, `elif`, `else`, `enum`, `extern`, `fail`, `false`, `fn`, `for`, `if`, `iface`, `import`, `in`, `match`, `mut`, `none`, `packed`, `pub`, `return`, `struct`, `test`, `true`, `trust`, `type`, `uses`, `while`. Reserved keywords cannot be used as identifiers.',
    '- **Contextual keywords (usable as normal identifiers outside their syntactic positions):**'
  ])
  const [reserved,contextual] = words.slice(old.length).split('Contextual keywords')
  assert.equal(reserved.match(/<code>/g).length, 30)
  assert.doesNotMatch(reserved, /packed/)
  assert.match(contextual, /<code>packed<\/code> is a keyword just before <code>struct<\/code>/)

  const target = path.join(std, 'str.qq')
  const changed = [...files['str.qq'].source]
  changed.splice(2, 0, 'valid(s str) bool: is_utf8(s)')
  fs.writeFileSync(target, changed.join('\n') + '\n')
  assert.throws(() => library(root, qq, 'https://example.test/source', html), /is_utf8\(s str\) bool:2/)
})

test('only the published 0.8.25 manuals fill in the missing completion request', t => {
  const {docs} = require('../src/markdown.cjs')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-serve-'))
  t.after(() => fs.rmSync(root, {recursive:true, force:true}))
  const files = {
    'ai.txt':'Paste names without shell quotes. Close stdin to finish.',
    'SPEC.md':'Invalid requests and compiler errors return `ok: false` with `errors` or `err`.',
    'STABILITY.md':'- **Error replies** for oversized lines use `request exceeds 4096 bytes`. Try `x Name [-b N] | refs Name`.'
  }
  for (const file of [...Object.keys(files),'CONTRIBUTING.md','examples/README.md','editors/vscode/README.md','llms.txt','skills/qq/SKILL.md']) {
    fs.mkdirSync(path.dirname(path.join(root,file)), {recursive:true})
    fs.writeFileSync(path.join(root,file), '# Guide\n\n'+(files[file] || ''))
  }
  for (const [version,preview] of [['v0.8.24',false],['v0.8.25',false],['v0.8.25',true]]) {
    const saved = new Map()
    const pages = docs(root,{version},'https://example.test/',(file,text)=>saved.set(file,text),preview)
    const page = slug => pages.find(p=>p.slug===slug).body
    const update = version==='v0.8.25' && !preview
    for (const text of [saved.get('ai.txt'),page('reference'),page('stability')]) {
      assert.equal(text.includes('complete FILE:LINE:COL [-b N] [--after K]'), update)
    }
    assert.equal(page('stability').includes('request exceeds 4096 bytes'), !update)
    assert.equal(page('stability').includes('over 4096 bytes'), update)
    assert.equal(saved.get('ai.txt').includes('{"ok":false,"min":M}'), update)
  }
})
