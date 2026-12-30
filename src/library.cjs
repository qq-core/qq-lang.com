const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const {reference} = require('./reference.cjs')

function moduleNote(doc, note) {
  return doc.split('\n\n').map(block => {
    const items = block.split(/\n(?=[*-] )/)
    const lead = /^[*-] /.test(items[0]) ? '' : '<p>'+note(items.shift())+'</p>'
    return lead + (items.length ? '<ul>'+items.map(item=>'<li>'+note(item.slice(2))+'</li>').join('')+'</ul>' : '')
  }).join('')
}
// Built-ins in qq find have no module or source line. Get their notes from the same compiler.
function builtins(root, qq, html) {
  if (!fs.existsSync(path.join(root,'selfhost/src/doc_builtin.qq'))) return ''
  const names = ['assert','sizeof','drop_val']
  const text = execFileSync(qq, ['doc', ...names.map(name=>'builtin/'+name)], {
    cwd:root, env:{...process.env,QQ_STD:path.join(root,'std')}, encoding:'utf8'
  })
  const blocks = text.trim().replaceAll('\r\n','\n').split('\n\n')
  assert.equal(blocks.length,names.length)
  return names.map((name,i) => {
    const [target,signature,...notes] = blocks[i].split('\n')
    assert.equal(target,'builtin/'+name)
    assert(signature.startsWith('Signature: '+name+'(') && notes.length,blocks[i])
    return `<dl hidden data-builtin="${name}"><div><dt><code>${html(signature.slice('Signature: '.length))}</code></dt><dd>${html(notes.join(' '))}</dd></div></dl>`
  }).join('')
}

function library(root, qq, source, html) {
  const files = reference(root, qq)
  const moduleSizes = new Map(files.map(m => [m.name, m.symbols.length]))
  const modules = files.filter(m => m.symbols.length)
  const note = str => html(str).replace(/`([^`\n]+)`/g, '<code>$1</code>')
  const sections = modules.map(({name, doc, symbols}) => {
    const rows = symbols.map(s => `<div id="${name}.${s.name}"><dt><code>${html(s.sig)}</code> <a href="${source}/${s.file}#L${s.line}">source</a></dt>${s.doc?'<dd>'+note(s.doc)+'</dd>':''}</div>`)
    return `<details id="${name}"><summary><code>${name}</code> <small>${symbols.length}</small></summary>${doc?moduleNote(doc,note):''}<dl>${rows.join('')}</dl></details>`
  })
  const body = `<h1>Standard library</h1><p>This page follows the compiler source. Run <code>qq std</code> to list modules in your installed version. Use <code>qq std bytes</code> for signatures and notes or <code>qq doc --compact std/bytes</code> for a quick overview.</p>
<div id="name-search">
<label class="lookup">Find a module or function<input id="filter" type="search" placeholder="html, split_once, Reader.take…" autocapitalize="off" autocomplete="off" spellcheck="false" aria-describedby="find-help" oninput="this.dataset.edited=''"></label>
<p id="find-help">You can also paste a file name like <code>std/bufio.qq</code> or a result from <code>qq find</code>.</p>
<div id="matches" role="status"></div>
<p id="task-search" hidden><a href="docs.html#lookup">Search by task with <code>qq find</code></a></p>
</div>
<p id="browse-library">Open a module below or <a href="docs.html#lookup">search from your terminal</a>. Try <code>qq find "read line"</code>.</p>
<div id="modules">${builtins(root,qq,html)}${sections.join('')}</div><script src="library.js" onerror="document.getElementById('name-search').hidden=true"></script>`
  const hasSymbol = (module, name) => modules.some(m => m.name === module && m.symbols.some(s => s.name === name))
  return {slug:'library', title:'Standard library', body, toc:[], hasSymbol, moduleSizes}
}
module.exports = {library}
