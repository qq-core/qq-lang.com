(() => {
  const tabs = [...document.querySelectorAll('.sections [role="tab"]')]
  const workspace = document.querySelector('.aperture')
  const projects = document.querySelector('.projects')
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
    projects.hidden = sample.hidden = view !== 'try'
    match.hidden = view !== 'speed'
  })

  // Keep the landscape still. The game positions itself when its frame loads.
  function position(view, initial = false) {
    if (view === 'game' || expanded()) return
    const behavior = initial || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    if (view === 'speed' && innerWidth > 760) scrollTo({top:0, behavior})
    else if (view !== 'speed' || workspace.getBoundingClientRect().top < 0) workspace.scrollIntoView({behavior})
  }
  const first = tabs.find(tab=>tab.tabIndex === 0).id.slice(4)
  if (first !== 'speed') requestAnimationFrame(() => {
    const target = el(location.hash.slice(1))
    if (target?.getBoundingClientRect().height) target.scrollIntoView()
    else position(first,true)
  })
  for (const [i,tab] of tabs.entries()) {
    tab.onclick = () => {
      const view = tab.id.slice(4)
      visit(view)
      position(view)
    }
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
