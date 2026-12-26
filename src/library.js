const filter = document.getElementById('filter')
const modules = [...document.querySelectorAll('#modules details')].map(section => ({
  section,
  entries: [...section.querySelectorAll('dl>div')].map(row => [row,row.id.toLowerCase()])
}))
function search() {
  const input = filter.value.split('(', 1)[0].replace(/<[^>]+>/g, '').trim().toLowerCase()
  const anchored = input.startsWith('std/')
  const q = anchored ? input.slice(4) : input
  const matches = name => anchored ? name.startsWith(q) : name.includes(q)
  let shown = 0
  for (const {section,entries} of modules) {
    const all = matches(section.id)
    let count = 0
    for (const [row,name] of entries) {
      const hide = !all && !matches(name)
      if (row.hidden !== hide) row.hidden = hide
      if (!hide) count++
    }
    section.hidden = !count && !all
    section.querySelector('small').textContent = count
    section.open = !!q && !section.hidden && (!all || q===section.id)
    if (!section.hidden) shown++
  }
  document.getElementById('matches').textContent = shown ? shown+(shown===1?' module':' modules') : 'No matching names.'
}
function reveal() {
  const target = document.getElementById(location.hash.slice(1))
  const section = target?.closest('#modules details')
  if (!section) return
  filter.value = ''
  search()
  section.open = true
  target.scrollIntoView()
}
filter.value = new URLSearchParams(location.search).get('q') || ''
filter.oninput = search
window.addEventListener('hashchange',reveal)
search()
reveal()
