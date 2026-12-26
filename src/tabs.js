(() => {
  const tabs = [...document.querySelectorAll('.sections [role="tab"]')]
  const match = document.querySelector('.switch .match')
  const visit = startPlayground(view => {
    const active = el('tab-'+view)
    const panel = active.getAttribute('aria-controls')
    for (const tab of tabs) {
      tab.setAttribute('aria-selected',tab === active)
      tab.tabIndex = tab === active ? 0 : -1
      const id = tab.getAttribute('aria-controls')
      el(id).hidden = id !== panel
    }
    // Playground and Dead Shift share a panel so each keeps its state when hidden.
    el(panel).setAttribute('aria-labelledby',active.id)
    sample.hidden = view !== 'try'
    match.hidden = view !== 'speed'
  })
  for (const [i,tab] of tabs.entries()) {
    tab.onclick = () => visit(tab.id.slice(4))
    tab.onkeydown = event => {
      const n = tabs.length
      const to = {ArrowRight:(i+1)%n, ArrowLeft:(i+n-1)%n, Home:0, End:n-1}[event.key]
      if (to == null) return
      event.preventDefault()
      tabs[to].click()
      tabs[to].focus({preventScroll:true})
    }
  }

  el('copy-report').onclick = () => copy(el('report-code').content.textContent,'Copied reports.qq')
  const compare = el('compare')
  compare.onclick = () => {
    const visible = el('comparison').classList.toggle('shown')
    compare.setAttribute('aria-expanded',visible)
    compare.textContent = visible ? 'Hide translation' : 'Read as Python, JS or Go'
    if (visible) align(source)
  }
})()
