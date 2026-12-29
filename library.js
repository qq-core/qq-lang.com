const filter = document.getElementById('filter')
const taskSearch = document.getElementById('task-search')
const builtins = [...document.querySelectorAll('#modules [data-builtin]')]
const modules = [...document.querySelectorAll('#modules details')].map(section => ({
  section,
  entries: [...section.querySelectorAll('dl>div')].map(row => [row,row.id.toLowerCase()])
}))
function sourceQuery(text) {
  const file = /^std\/(\w+)\.qq(?::(\d+)(?:\s+(.+))?)?$/.exec(text)
  if (!file) return
  const [,module,line,signature] = file
  if (!line) return {q:module,matches:node=>node.id===module}
  if (!signature) {
    const links = document.querySelectorAll('#modules dt a[href$="/std/'+module+'.qq#L'+line+'"]')
    const rows = new Set([...links].map(link=>link.closest('div')))
    return {q:text,matches:node=>rows.has(node)}
  }
  // qq find reports the public name. Re-exports and other editions can have different source lines.
  const head = signature.replace(/^(?:@non_exhaustive |packed )?(?:struct|enum|iface|type|const|mut|extern) (?:"[^"]+" )?/,'')
  // Fields live in their type's declaration. Methods have their own entries.
  const field = /^(\w+)\.\w+:?\s/.exec(head)
  const name = field ? field[1] : /^\w+(?:\.\w+)?/.exec(head)?.[0]
  const q = name ? module+'.'+name : text
  return {q,matches:node=>node.id===q}
}
function libraryQuery(value) {
  const builtin = /^builtin\/(\w+)(?:\s+\1\(.*\).*)?$/.exec(value.trim())
  if (builtin) return {q:value,builtin:builtin[1],matches:()=>false}
  const text = value.split('(', 1)[0].replace(/<[^>]+>/g, '').trim()
  const source = sourceQuery(text)
  if (source) return source
  const input = text.toLowerCase()
  const anchored = input.startsWith('std/')
  const q = anchored ? input.slice(4) : input
  const matches = (node,name) => anchored ? name.startsWith(q) : name.includes(q)
  return {q,matches}
}
function search(open) {
  const {q,matches,builtin} = libraryQuery(filter.value)
  const result = builtins.find(row=>row.dataset.builtin===builtin)
  for (const row of builtins) row.hidden = row!==result
  let shown = 0
  for (const {section,entries} of modules) {
    const all = matches(section,section.id)
    let count = 0
    for (const [row,name] of entries) {
      const hide = !all && !matches(row,name)
      if (row.hidden !== hide) row.hidden = hide
      if (!hide) count++
    }
    section.hidden = !count && !all
    section.querySelector('small').textContent = count
    section.open = !section.hidden && (open ? open.has(section.id) : !!q && (!all || q===section.id))
    if (!section.hidden) shown++
  }
  // Ignore the changes made by the filter itself.
  choices.takeRecords()
  const status = shown ? shown+(shown===1?' module':' modules') : 'No matching names.'
  document.getElementById('matches').textContent = result ? '1 compiler built-in' : status
  if (taskSearch) taskSearch.hidden = shown > 0 || !!result
}
function libraryTarget() {
  let id
  try { id = decodeURIComponent(location.hash.slice(1)) }
  catch { return null }
  const target = document.getElementById(id)
  return target?.closest('#modules details') ? target : null
}
function restore(event) {
  const target = libraryTarget()
  filter.value = target ? '' : new URLSearchParams(location.search).get('q') || ''
  const saved = history.state?.openModules
  const section = target?.closest('details')
  const open = Array.isArray(saved) ? new Set(saved) : section && new Set([section.id])
  search(open)
  if (!section?.open) return
  // Reload and Back can restore the reader's place before this script runs.
  const navigation = event ? null : performance.getEntriesByType('navigation')[0]?.type
  if (navigation === 'reload' || navigation === 'back_forward') return
  target.scrollIntoView()
  if (navigation === 'navigate') alignAfterLoad(target)
}
function alignAfterLoad(target) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  // The narrow Browse docs disclosure and web fonts can move a deep link after the first scroll.
  // Leave the reader in control as soon as they interact or navigate away.
  for (const type of ['wheel','pointerdown','touchstart','keydown','input','hashchange','popstate','pagehide']) {
    addEventListener(type,stop,{capture:true,passive:true,signal:controller.signal})
  }
  function align() {
    document.fonts.ready.then(() => requestAnimationFrame(() => {
      if (controller.signal.aborted) return
      stop()
      const {top} = target.getBoundingClientRect()
      if (top < 0 || top >= innerHeight) target.scrollIntoView()
    }))
  }
  if (document.readyState === 'complete') align()
  else addEventListener('load',align,{once:true,signal:controller.signal})
}
function preserveSearchFocus() {
  if (document.readyState !== 'loading' || document.activeElement !== filter || !libraryTarget()) return
  // The browser can finish the original fragment navigation after an edit removes the hash.
  const controller = new AbortController()
  const options = {capture:true,signal:controller.signal}
  const stop = () => controller.abort()
  addEventListener('pointerdown',event => { if (event.target !== filter) stop() },options)
  addEventListener('keydown',event => { if (event.key === 'Tab') stop() },options)
  addEventListener('focusin',event => { if (event.target !== filter && event.target !== document.body) stop() },options)
  document.addEventListener('DOMContentLoaded',() => {
    stop()
    if (document.hasFocus() && document.activeElement === document.body) filter.focus({preventScroll:true})
  },{once:true,signal:controller.signal})
}
function remember(openModules) {
  const url = new URL(location.href)
  const target = libraryTarget()
  // A symbol link takes precedence on reload. Drop it when the reader closes its module or edits the search.
  if (!openModules || target && !target.closest('details').open) {
    const value = filter.value.trim()
    if (value) url.searchParams.set('q',value)
    else url.searchParams.delete('q')
    if (target) url.hash = ''
  }
  if (!openModules && !history.state?.openModules && url.href === location.href) return
  const state = {...history.state}
  if (openModules) state.openModules = openModules
  else delete state.openModules
  history.replaceState(state,'',url)
}
// A reload can start before the browser dispatches a toggle event.
const choices = new MutationObserver(() => {
  remember(modules.filter(m => m.section.open).map(m => m.section.id))
})
choices.observe(document.getElementById('modules'),{subtree:true,attributeFilter:['open']})
filter.oninput = () => {
  search()
  remember()
}
window.addEventListener('popstate',restore)
window.addEventListener('hashchange',restore)
// Someone can start typing or open a module before this script arrives.
const early = modules.filter(m => m.section.open)
if (Object.hasOwn(filter.dataset,'edited')) {
  preserveSearchFocus()
  filter.oninput()
} else restore()
for (const {section} of early) if (!section.hidden && !section.open) section.open = true
