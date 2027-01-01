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

// qq find reports field and public import lines. Keep the source link on the declaration.
function findPositions(root, qq, modules) {
  const rows = new Map(modules.flatMap(m => m.symbols.map(s => [m.name+'.'+s.name,s])))
  const queries = modules.map(m => m.name+'.')
  const results = JSON.parse(execFileSync(qq, ['find','--all','--json',...queries], {
    cwd:root, env:{...process.env,QQ_STD:path.join(root,'std')}, encoding:'utf8', maxBuffer:8*1024*1024
  }))
  const positions = new Map()
  for (const {mod,name,line} of results.flatMap(batch => batch.hits ?? batch)) {
    if (!line) continue
    const key = mod+'.'+name
    const id = rows.has(key) ? key : mod+'.'+name.split('.')[0]
    const row = rows.get(id)
    assert(row && Number.isInteger(line),key)
    const file = 'std/'+mod+'.qq'
    if (row.file === file && row.line === line) continue
    if (!positions.has(id)) positions.set(id,new Set())
    positions.get(id).add(file+':'+line)
  }
  return positions
}

function library(root, qq, source, html) {
  const files = reference(root, qq)
  const signatureConstants = new Map()
  const moduleSizes = new Map(files.map(m => [m.name, m.symbols.length]))
  const modules = files.filter(m => m.symbols.length)
  const positions = findPositions(root,qq,modules)
  const note = str => html(str).replace(/`([^`\n]+)`/g, '<code>$1</code>')
  const sections = modules.map(({name, doc, symbols}) => {
    // Keep 0.8.24 bookmarks without adding a second result to search.
    const oldRead = 'TcpStream.read_once_deadline'
    const moved = name==='net' && !symbols.some(s=>s.name===oldRead)
    const rows = symbols.map(s => {
      const id = name+'.'+s.name
      if (s.constants) signatureConstants.set('std/'+id, s.constants)
      const members = s.members ? ' data-members="'+s.members.join(' ')+'"' : ''
      const via = s.via ? ' data-via="'+s.via.join(' ')+'"' : ''
      const extra = positions.get(id)
      const find = extra ? ' data-find="'+[...extra].join(' ')+'"' : ''
      const anchor = moved && s.name==='TcpStream.read_into_deadline' ? ' id="net.'+oldRead+'"' : ''
      return `<div id="${id}"${members}><dt${anchor}><code>${html(s.sig)}</code> <a aria-label="source for ${html(id)}"${via}${find} href="${source}/${s.file}#L${s.line}">source</a></dt>${s.doc?'<dd>'+note(s.doc)+'</dd>':''}</div>`
    })
    return `<details id="${name}"><summary><code>${name}</code> <small>${symbols.length}</small></summary>${doc?moduleNote(doc,note):''}<dl>${rows.join('')}</dl></details>`
  })
  const body = `<h1>Standard library</h1><p>This page follows the compiler source. Run <code>qq std</code> to list modules in your installed version. Use <code>qq std bytes</code> for signatures and notes or <code>qq doc --compact std/bytes</code> for a quick overview.</p>
<script>
  // A reader can press Home before search loads, even on the way back from a source file.
  window.libraryVisit = {signal:window.afterLoad?.(() => libraryVisit.align?.())}
  // A module link can land on a closed section. Remember if the reader closed it.
  const pendingLibrary = new AbortController()
  libraryVisit.pending = pendingLibrary
  addEventListener('click',event => {
    const section = event.target.closest?.('#modules details[open] > summary')?.parentElement
    if (section?.contains(document.querySelector(':target'))) libraryVisit.closed = section
  },{signal:pendingLibrary.signal})
  addEventListener('popstate',() => {
    libraryVisit.closed = null
    if (libraryVisit.editedAt !== undefined) {
      libraryVisit.editedAt = null
      removeEventListener('beforeunload',libraryVisit.saveEdit)
    }
  },{signal:pendingLibrary.signal})
  addEventListener('load',() => pendingLibrary.abort(),{once:true})
  // A reader can type and Tab away while the browser is still parsing a symbol link.
  if (location.hash) document.addEventListener('readystatechange', () => {
    const {editedAt} = libraryVisit
    if (editedAt === undefined) return
    // Keep a link the reader followed after typing.
    if (location.hash && location.hash === editedAt) history.replaceState(history.state,'',location.href.split('#')[0])
    // Some browsers still follow the original link when parsing finishes.
    const active = document.activeElement, top = scrollY
    document.addEventListener('DOMContentLoaded', () => {
      if (document.hasFocus() && document.activeElement === document.body && active !== document.body) {
        active.focus({preventScroll:true})
        if (document.activeElement === active) scrollTo(0,top)
      }
    },{once:true})
  },{once:true})
</script>
<div id="name-search">
<label class="lookup">Find a module or function<input id="filter" type="search" placeholder="html, split_once, Reader.take…" autocapitalize="off" autocomplete="off" spellcheck="false" aria-describedby="find-help"></label>
<script>
  // Show a search from Docs before library.js loads. Leave any edits in place.
  const docsQuery = history.state?.libraryEdit ?? new URLSearchParams(location.search).get('q')
  const libraryInput = document.getElementById('filter')
  if (docsQuery && (!location.hash || history.state?.libraryEdit != null)) libraryInput.defaultValue = docsQuery
  // A reload can start before search loads or writes the address. Keep the
  // edit on this entry without changing the URL the browser is loading.
  libraryVisit.saveEdit = () => history.replaceState({...history.state,libraryEdit:libraryInput.value},'')
  libraryInput.addEventListener('input',() => {
    libraryVisit.editedAt = location.hash
    addEventListener('beforeunload',libraryVisit.saveEdit,{signal:pendingLibrary.signal})
  },{signal:pendingLibrary.signal})
</script>
<p id="find-help">Paste a path like <code>std/bufio.qq</code>, a <code>qq find</code> result or a command like <code>qq doc std/bufio.Writer.flush</code>. Search across modules with a <code>Signature:</code> line from <code>qq doc</code> or a declaration from <code>qq std bytes</code>. From <code>qq doc --compact std/bufio</code>, try a declaration or the whole <code>Reader:</code> line. For an exact match, use <code>std/csv.Reader</code> for the type or <code>std/csv.reader</code> for the function.</p>
<div id="matches" role="status"></div>
<p id="task-search" hidden><a href="docs.html#lookup">Search by task with <code>qq find</code></a></p>
<p id="browse-library">Open a module below or <a href="docs.html#lookup">search from your terminal</a>. Try <code>qq find "read line"</code>.</p>
</div>
<div id="modules">${builtins(root,qq,html)}${sections.join('')}</div>
<script src="library.js" async onerror="
  const field = document.getElementById('filter')
  // A fragment can point into the module list, which takes priority over the search.
  if (docsQuery && location.hash && !document.querySelector('#modules :target')) field.defaultValue = docsQuery
  document.getElementById('name-search').classList.add('unavailable')
  if (field.value || field === document.activeElement) {
    field.readOnly = true
    field.setAttribute('aria-describedby','matches browse-library')
    document.getElementById('matches').textContent = 'Search didn’t load.'
  } else field.closest('label').style.visibility = 'hidden'
"></script>`
  const hasSymbol = (module, name) => modules.some(m => m.name === module && m.symbols.some(s => s.name === name))
  return {slug:'library', title:'Standard library', body, toc:[], hasSymbol, moduleSizes, signatureConstants}
}
module.exports = {library}
