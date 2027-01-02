const filter = document.getElementById('filter')
const taskSearch = document.getElementById('task-search')
const builtins = [...document.querySelectorAll('#modules [data-builtin]')]
function moduleId(section) {
  return section.id || section.querySelector(':scope > summary').id
}
const modules = [...document.querySelectorAll('#modules details')].map(section => ({
  section, id:moduleId(section),
  entries: [...section.querySelectorAll('dl>div')].map(row => [row,row.id.toLowerCase()])
}))
const moduleSections = new Map(modules.map(({id,section})=>[id,section]))
const guideSections = new Map()
for (const {section} of modules) {
  for (const topic of section.dataset.guide?.split(' ') ?? []) {
    if (!guideSections.has(topic)) guideSections.set(topic,[])
    guideSections.get(topic).push(section)
  }
}
const declarationPrefix = /^(?:@zero_valid )?(?:@non_exhaustive |packed )?(?:struct|enum|iface|type|const|mut|extern) (?:"[^"]+" )?/
// A title inside a declaration can keep a bookmark for a name that has since changed.
function declarationRow(id) {
  const row = document.getElementById(id)
  return row?.matches('dl > div') ? row : null
}
// A method has its own row. Other members appear in the type declaration.
function hasMember(row, name) {
  return row?.dataset.members?.split(' ').includes(name) && !declarationRow(row.id+'.'+name)
}
function declarationQuery(signature, module) {
  const name = /^\w+(?:\.\w+)?/.exec(signature.replace(declarationPrefix,''))?.[0]
  if (!name) return
  const [type,member] = name.split('.')
  const q = module ? module+'.'+name : name
  return {q,matches:node=>{
    const dot = node.id.indexOf('.')
    if (dot<0 || module && node.id.slice(0,dot)!==module) return false
    const row = node.id.slice(dot+1)
    if (row===name) return true
    return member && row===type && hasMember(node,member)
  }}
}
function sourceQuery(text) {
  const file = /^std\/(\w+)\.qq(?::(\d+)(?:\s+(.+))?)?$/.exec(text)
  if (!file) return
  const [,module,line,signature] = file
  // A file can supply public declarations without having a module of its own.
  if (!line && moduleSections.has(module)) return {q:module,matches:(_,name)=>name===module}
  if (!signature) {
    const links = document.querySelectorAll(line
      ? '#modules dt a[href$="/std/'+module+'.qq#L'+line+'"], #modules a[data-find~="'+text+'"]'
      : '#modules dt a[href*="/'+text+'#L"]')
    const rows = new Set([...links].map(link=>link.closest('div')))
    return {q:text,matches:node=>rows.has(node)}
  }
  // qq find reports the public name. Re-exports and other editions can have different source lines.
  return declarationQuery(signature,module) || {q:text,matches:()=>false}
}
function symbolRow(path) {
  const symbol = /^std\/(\w+\.\w+)(?:\.(\w+))?$/.exec(path)
  if (!symbol) return null
  const [,name,member] = symbol
  const row = declarationRow(name)
  return member && !hasMember(row,member) ? declarationRow(name+'.'+member) : row
}
// The SDK pages a listing by byte count. A pasted command opens the named modules.
function docTargets(args) {
  const roots = args.includes('--no-deps')
  const paged = args.includes('-b') || args.includes('--bytes')
  const flags = new Set(roots ? ['--no-deps'] : ['--compact','--all'])
  if (paged && !roots && document.getElementById('modules').hasAttribute('data-doc-pages')) {
    flags.add('--bytes')
    flags.add('--after')
  }
  const paths = []
  for (let i=0; i<args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith('-')) {
      paths.push(arg)
      continue
    }
    const flag = arg==='-b' ? '--bytes' : arg
    if (!flags.delete(flag)) return
    if (flag==='--bytes' || flag==='--after') {
      const n = args[++i]?.replace(/^0+(?=\d)/,'')
      if (!/^\d{1,20}$/.test(n) || BigInt(n)>0xffffffffffffffffn || flag==='--bytes' && n==='0') return
    }
  }
  return {paths,symbols:!roots && !paged && !args.includes('--all')}
}
function commandQuery(line, cmd, input) {
  const args = input ? input.split(/\s+/) : []
  const doc = cmd==='doc'
  const miss = {q:line,matches:()=>false}
  const targets = doc ? docTargets(args) : {paths:args}
  if (!targets) return miss
  let {paths,symbols} = targets
  if (cmd==='guide' && paths[0]==='std') paths.shift()
  if (cmd==='std') paths = paths.filter(arg=>!['--lines','--all','--json'].includes(arg))
  // A command without a module lists the index. Leave the sections collapsed.
  if (!doc && !paths.length) {
    return {q:'',matches:node=>cmd==='std' || node.hasAttribute('data-guide')}
  }
  const rows = new Set()
  for (const path of paths) {
    // A bare file name in qq doc denotes a local file, outside the SDK.
    const name = doc && !path.startsWith('std/') ? path : path.replace(/^std\//,'').replace(/\.qq$/,'')
    if (cmd==='guide') {
      const sections = guideSections.get(name)
      if (!sections) return miss
      for (const section of sections) rows.add(section)
    } else {
      const row = moduleSections.get(name)
        || symbols && (symbolRow(path) || builtins.find(node=>'builtin/'+node.dataset.builtin===path))
      if (!row) return miss
      rows.add(row)
    }
  }
  return {q:line,exact:true,matches:node=>rows.has(node)}
}
function libraryQuery(value) {
  // A module listing from qq doc wraps each signature in a Markdown heading.
  const line = value.trim().replace(/^### `([^`]+)`$/,'Signature: $1')
  // Module headings from qq doc and qq std, and a row from qq guide std.
  const module = /^# (\w+)$/.exec(line)?.[1] || /^(\w+)\.qq$/.exec(line)?.[1]
    || /^std\/(\w+)  \w+(?:<[^>]+>)?\([^)]*\)/.exec(line)?.[1]
  if (module) return commandQuery(line,'std',module)
  // The Guide uses the installed path when the reader keeps PATH unchanged.
  const command = /^(?:(?:\S*\/)?qq|& "[^"]*\\qq\.exe")\s+(doc|std|guide)(?:\s+(.+))?$/.exec(line)
  if (command) return commandQuery(...command)
  const builtin = /^builtin\/(\w+)(?:\s+\1\(.*\).*)?$/.exec(line)
  if (builtin) return {q:value,builtin:builtin[1],matches:()=>false}
  const text = line.split('(', 1)[0].replace(/<[^>]+>/g, '').trimEnd()
  // A public import lists several names and gives their source module.
  const exported = /^pub import "(?:std\/|\.\/)?(\w+)(?:\.qq)?": (\w+(?:, \w+)*):\d+(?: +\/\/\/.*)?$/.exec(line)
  if (exported) {
    const file = 'std/'+exported[1]+'.qq'
    const names = new Set(exported[2].split(', '))
    return {q:line,matches:node=>{
      const dot = node.id.indexOf('.')
      if (dot<0 || !names.has(node.id.slice(dot+1))) return false
      const source = node.querySelector('dt a')
      return source.pathname.endsWith('/'+file) || source.dataset.via?.split(' ').includes(file)
    }}
  }
  // qq std and qq doc omit the module in a signature. Match the full name.
  const doc = text.startsWith('Signature: ')
  const callable = /^[\w.]+$/.test(text)
  const std = callable && /:\d+(?: +\/\/\/.*)?$/.test(line)
  // qq doc --compact drops both the label and the line number. Keep a
  // partial or module-qualified search if no declaration has this name.
  const compact = callable && line.includes(')') && modules.some(({id})=>declarationRow(id+'.'+text))
  if (doc || std || compact || declarationPrefix.test(text)) {
    const query = declarationQuery(doc ? text.slice('Signature: '.length) : text)
    if (query) return {...query,builtin:doc ? query.q : undefined}
  }
  // qq doc --compact groups methods by type. A Reader in another module
  // can have some of the same methods. Keep the whole group together.
  const group = /^(\w+):\s+(\w+(?:\s+\w+)*)$/.exec(line)
  if (group) {
    const methods = group[2].split(/\s+/)
    const rows = new Set()
    for (const {id} of modules) {
      const prefix = id+'.'+group[1]+'.'
      if (methods.every(name=>declarationRow(prefix+name))) {
        for (const name of methods) rows.add(prefix+name)
      }
    }
    return {q:line,matches:node=>rows.has(node.id)}
  }
  const source = sourceQuery(text)
  if (source) return source
  // qq doc prints a case-sensitive path. Keep prefix search for unfinished names.
  const row = symbolRow(text)
  if (row) return {q:text,matches:node=>node===row}
  const input = text.toLowerCase()
  const anchored = input.startsWith('std/')
  const q = anchored ? input.slice(4) : input
  const matches = (node,name) => anchored ? name.startsWith(q) : name.includes(q)
  return {q,matches,builtin:input}
}
function search(open) {
  const active = document.activeElement
  const {q,matches,builtin,exact} = libraryQuery(filter.value)
  let found = 0
  for (const row of builtins) {
    row.hidden = exact ? !matches(row) : row.dataset.builtin!==builtin
    if (!row.hidden) found++
  }
  let shown = 0
  for (const {section,id,entries} of modules) {
    const all = matches(section,id)
    // A hidden module hides every row. Refresh its rows when it matches again.
    const hidden = !all && !entries.some(([row,name])=>matches(row,name))
    if (section.hidden !== hidden) section.hidden = hidden
    section.open = !hidden && (open ? open.has(id) : !!q && (exact || !all || q===id))
    if (hidden) continue
    shown++
    let count = 0
    for (const [row,name] of entries) {
      const hide = !all && !matches(row,name)
      if (row.hidden !== hide) row.hidden = hide
      if (!hide) count++
    }
    section.querySelector('small').textContent = count
  }
  // Ignore the changes made by the filter itself.
  choices.takeRecords()
  const counts = []
  if (found) counts.push(found+(found===1?' compiler built-in':' compiler built-ins'))
  if (shown) counts.push(shown+(shown===1?' module':' modules'))
  document.getElementById('matches').textContent = counts.join(', ') || 'No matching names.'
  if (taskSearch) taskSearch.hidden = counts.length > 0
  // A pending search or a restored URL can hide the row the reader tabbed to.
  if (active !== filter && active?.closest('#modules [hidden]')) filter.focus()
}
function libraryTarget(hash = location.hash) {
  let id
  try { id = decodeURIComponent(hash.slice(1)) }
  catch { return null }
  const target = document.getElementById(id)
  return target?.closest('#modules details') ? target : null
}
// The same symbol can appear twice in history at different positions.
// An address bar edit can change the entry without a navigate event.
const symbolOffsets = new Map()
window.navigation?.addEventListener('currententrychange',({from,navigationType}) => {
  if (navigationType !== 'push' && navigationType !== 'traverse') return
  leaveEdit(from)
  if (!from.url || history.scrollRestoration === 'manual') return
  const box = libraryTarget(new URL(from.url).hash)?.getBoundingClientRect()
  if (!box?.height) return
  const {id} = from
  if (!symbolOffsets.has(id)) from.addEventListener('dispose',() => symbolOffsets.delete(id),{once:true})
  symbolOffsets.set(id,box.top)
})
const visit = window.libraryVisit || {}
visit.pending?.abort()
function restore(event) {
  cancelEdit()
  const edit = takeEdit()
  if (edit != null) {
    filter.value = edit
    applySearch()
    return
  }
  const target = libraryTarget()
  filter.value = target ? '' : new URLSearchParams(location.search).get('q') || ''
  const section = target?.closest('details')
  // A symbol link opens its module in the browser. A module link can leave it closed.
  const used = !event && (visit.signal?.aborted || document.activeElement !== document.body)
  const closed = visit.closed === section || used && target?.matches('dl > div')
  if (!event && section && !section.open && closed) saveChoices()
  const saved = history.state?.openModules
  const reading = !event && section?.open && scrollY
  const open = Array.isArray(saved) ? new Set(saved) : section && new Set([moduleId(section)])
  search(open)
  if (!section?.open || reading || used) return
  // Reload and Back can restore the reader's place before this script runs.
  const navigation = event ? null : performance.getEntriesByType('navigation')[0]?.type
  if (navigation === 'reload' || navigation === 'back_forward') return
  // The browser can still scroll after popstate. Schedule just once,
  // even if the URL change also fires hashchange.
  const top = event && symbolOffsets.get(window.navigation?.currentEntry?.id)
  if (top !== undefined && window.afterLoad && history.scrollRestoration !== 'manual') {
    if (event.type === 'popstate') {
      let y
      // Sample after native restoration. A later move can come from dragging the scrollbar.
      requestAnimationFrame(() => { y = scrollY })
      window.afterLoad(() => {
        if (y === scrollY) scrollBy(0,Math.round(target.getBoundingClientRect().top - top))
      },location.href)
    }
    return
  }
  target.scrollIntoView()
  if (navigation === 'navigate') visit.align = () => {
    const {top} = target.getBoundingClientRect()
    if (top < 0 || top >= innerHeight) target.scrollIntoView()
  }
}
function remember(openModules) {
  const url = new URL(location.href)
  const target = libraryTarget()
  // A symbol link takes precedence on reload. Drop it when the reader closes its module or edits the search.
  if (!openModules || editTimer || target && !target.closest('details').open) {
    const value = filter.value.trim()
    if (value) url.searchParams.set('q',value)
    else url.searchParams.delete('q')
    if (target) url.hash = ''
  }
  cancelEdit()
  if (!openModules && !history.state?.openModules && history.state?.libraryEdit == null && url.href === location.href) return
  const state = {...history.state}
  delete state.libraryEdit
  if (openModules) state.openModules = openModules
  else delete state.openModules
  history.replaceState(state,'',url)
}
// A reload can start before the browser dispatches a toggle event.
function saveChoices() {
  remember(modules.filter(m => m.section.open).map(m => m.id))
}
const choices = new MutationObserver(records => {
  // A fragment can open its own module before Back restores the previous choices.
  const section = records[0].target
  if (records.length === 1 && section.open && section.contains(libraryTarget())) return
  saveChoices()
})
choices.observe(document.getElementById('modules'),{subtree:true,attributeFilter:['open']})
// Browsers limit how often a page can rewrite its address. Filter on every
// edit, then update the address when the reader pauses or leaves the field.
let editTimer
function cancelEdit() {
  removeEventListener('beforeunload',visit.saveEdit)
  clearTimeout(editTimer)
  editTimer = 0
}
function commitEdit() {
  if (editTimer) remember()
}
function applySearch(event) {
  search()
  if (!event || !filter.value || libraryTarget() || history.state?.openModules) return remember()
  if (!editTimer) addEventListener('beforeunload',visit.saveEdit)
  clearTimeout(editTimer)
  editTimer = setTimeout(commitEdit,250)
}
// A reload or a symbol link can arrive before the pause. Save the edit for
// this entry. Replacing the address during navigation can cancel the link.
const edits = new Map()
const editKey = entry => 'qq.library.edit.'+entry.key
function leaveEdit(entry) {
  if (!editTimer || !entry) return
  cancelEdit()
  const key = editKey(entry)
  try { sessionStorage.setItem(key,filter.value) }
  catch { edits.set(key,filter.value) }
}
function takeEdit() {
  const pending = history.state?.libraryEdit
  const entry = window.navigation?.currentEntry
  if (!entry) return pending
  const key = editKey(entry)
  let value = edits.get(key)
  edits.delete(key)
  try {
    value ??= sessionStorage.getItem(key)
    if (value != null) sessionStorage.removeItem(key)
  } catch {} // With storage disabled, Back can still return to the same document.
  return pending ?? value
}
filter.addEventListener('input',applySearch)
filter.addEventListener('blur',commitEdit)
filter.addEventListener('keydown',event => { if (event.key === 'Enter' && !event.isComposing) commitEdit() })
window.addEventListener('pagehide',() => leaveEdit(window.navigation?.currentEntry))
window.addEventListener('popstate',restore)
window.addEventListener('hashchange',restore)
// Back from a source file can leave the reader at the top or at an old fragment.
// Keep one link per tab and use it only on return to the same history entry.
const sourceKey = 'qq.library.source'
let leavingForSource = false
function takePosition() {
  leavingForSource = false
  const key = window.navigation?.currentEntry?.key
  if (!key) return
  try {
    const saved = JSON.parse(sessionStorage.getItem(sourceKey))
    if (saved?.key === key) {
      sessionStorage.removeItem(sourceKey)
      return saved
    }
  } catch {} // The browser can disable storage, including for local files.
}
window.navigation?.addEventListener('navigate',event => {
  // A response with no content can leave this page active without an abort.
  if (leavingForSource) takePosition()
  const link = event.sourceElement
  const key = navigation.currentEntry?.key
  if (!key || !link?.matches('#modules dt a') || event.defaultPrevented || event.destination.sameDocument) return
  const saved = {key,id:link.closest('div').id,top:link.getBoundingClientRect().top}
  try { sessionStorage.setItem(sourceKey,JSON.stringify(saved)) } catch { return }
  leavingForSource = true
  event.signal.addEventListener('abort',takePosition,{once:true})
})
addEventListener('pageshow',event => {
  if (!event.persisted) return
  takePosition()
  if (takeEdit() != null) remember()
})
function restorePosition(saved) {
  const row = document.getElementById(saved.id)
  const link = row?.querySelector('dt a')
  if (!link || !Number.isFinite(saved.top) || history.scrollRestoration === 'manual') return
  const {top,bottom,height} = link.getBoundingClientRect()
  if (!height) return
  const target = libraryTarget()
  // A fragment can open its own module before this script loads.
  // Leave the reader at any other module they opened in the meantime.
  if (early.some(({section}) => !section.contains(target))) return
  const margin = target && parseFloat(getComputedStyle(target).scrollMarginTop)
  const atFragment = target && Math.abs(target.getBoundingClientRect().top - margin) < 2
  if (top >= 0 && bottom <= innerHeight && !(atFragment && target === row)) return
  if (saved.top < 0 || saved.top+height > innerHeight) link.scrollIntoView({block:'center'})
  else if (!scrollY || atFragment) scrollBy(0,top-saved.top)
}
// Someone can start typing or open a module before this script arrives.
const early = modules.filter(m => m.section.open)
const position = takePosition()
// A symbol link followed after the last edit supersedes that search.
if (visit.editedAt !== undefined && (visit.editedAt === location.hash || !libraryTarget())) {
  takeEdit()
  applySearch()
} else {
  restore()
  if (position && performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
    visit.align = () => restorePosition(position)
  }
}
for (const {section} of early) if (!section.hidden && !section.open) section.open = true
