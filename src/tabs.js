(() => {
  if (typeof startPlayground !== 'function') return
  const group = document.querySelector('.sections')
  const tabs = [...group.querySelectorAll('a')]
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
  if (!visit) return

  const nav = document.querySelector('.nav')
  function headerHeight() {
    return getComputedStyle(nav).position === 'sticky' ? nav.getBoundingClientRect().height : 0
  }

  // Show as much of the landscape as fits above Speed. The game positions itself when it loads.
  function position(view, initial = false) {
    if (view === 'game' || expanded()) return
    const behavior = initial || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    const tab = el('tab-'+view)
    if (view === 'speed') {
      tab.scrollIntoView({block:innerWidth > 760 ? 'end' : 'nearest', behavior})
      return
    }
    const ring = workspace.querySelector('.sections :focus-visible') ? parseFloat(getComputedStyle(tab).scrollMarginTop) : 0
    // The tabs can be taller than the window. Round outwards to keep the focus outline visible.
    const top = scrollY + workspace.getBoundingClientRect().top - headerHeight() - ring
    const bottom = scrollY + tab.getBoundingClientRect().bottom + ring - innerHeight
    scrollTo({top:Math.max(Math.floor(top),Math.ceil(bottom)), behavior})
  }
  // Native fragment navigation can run again after the panel opens or the header changes size.
  function fragment(resized = false) {
    // A cached page can still have older site and playground scripts.
    const target = el(window.fragmentId?.(location.hash) ?? location.hash.slice(1))
    if (!target?.offsetHeight || !target.matches('#how,#memory,#play')) return
    const header = Math.ceil(headerHeight())
    target.style.scrollMarginTop = header ? header+'px' : ''
    if (resized) {
      // Only correct a link that the header covers. Leave the reader's scroll position alone elsewhere.
      const top = target.getBoundingClientRect().top
      if (top < -.5 || top >= header - .5) return
    }
    return target
  }
  // The mobile menu collapses on DOMContentLoaded. A frame can run before that happens.
  const first = tabs.find(tab=>tab.tabIndex === 0)
  if (first.id !== 'tab-speed') document.addEventListener('DOMContentLoaded',() => {
    if (first.tabIndex !== 0) return
    const target = fragment()
    if (!target) return position(first.id.slice(4),true)
    target.scrollIntoView()
    const start = scrollY
    document.fonts.ready.then(() => {
      if (scrollY === start && fragment() === target) target.scrollIntoView()
    })
  })
  window.addEventListener('hashchange',() => fragment()?.scrollIntoView())
  // A font change can wrap the header without resizing the window.
  const realign = () => fragment(true)?.scrollIntoView()
  window.addEventListener('resize',realign)
  new ResizeObserver(realign).observe(nav)
  // Focus can leave a control partly off screen. A longer example can also add a line.
  function revealControl({target}) {
    if (!target.matches(':focus-visible')) return
    const ring = parseFloat(getComputedStyle(target).scrollMarginTop)
    const {top,bottom} = target.getBoundingClientRect()
    const above = top - headerHeight() - ring
    if (above < 0) scrollBy(0,Math.floor(above))
    else if (bottom + ring > innerHeight) scrollBy(0,Math.ceil(bottom + ring - innerHeight))
  }
  sample.onfocus = revealControl
  sample.addEventListener('change',revealControl)
  el('tab-try').onfocus = event => {
    if (event.relatedTarget === sample) revealControl(event)
  }
  group.setAttribute('role','tablist')
  el('benchmarks').setAttribute('role','tabpanel')
  for (const [i,tab] of tabs.entries()) {
    tab.setAttribute('role','tab')
    tab.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      const view = tab.id.slice(4)
      visit(view)
      position(view)
    }
    tab.onkeydown = event => {
      if (event.key === ' ') {
        event.preventDefault()
        if (!event.repeat) tab.click()
        return
      }
      const n = tabs.length
      const to = {ArrowRight:(i+1)%n, ArrowLeft:(i+n-1)%n, Home:0, End:n-1}[event.key]
      if (to == null) return
      event.preventDefault()
      tabs[to].click()
      tabs[to].focus({preventScroll:true})
    }
  }

  const compare = el('compare')
  compare.onclick = () => {
    const visible = el('comparison').classList.toggle('shown')
    compare.setAttribute('aria-expanded',visible)
    compare.textContent = visible ? 'Hide translation' : 'Read as Python, JS or Go'
    if (visible) align(source)
  }
})()
