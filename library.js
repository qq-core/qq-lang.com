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
  if (navigation === 'navigate') afterLoad(() => {
    const {top} = target.getBoundingClientRect()
    if (top < 0 || top >= innerHeight) target.scrollIntoView()
  })
}
function afterLoad(adjust) {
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
      adjust()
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
addEventListener('pageshow',event => { if (event.persisted) takePosition() })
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
if (Object.hasOwn(filter.dataset,'edited')) {
  preserveSearchFocus()
  filter.oninput()
} else {
  restore()
  if (position && performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
    afterLoad(() => restorePosition(position))
  }
}
for (const {section} of early) if (!section.hidden && !section.open) section.open = true
