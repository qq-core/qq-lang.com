function fragmentId(hash) {
  const id = hash.slice(1)
  try { return decodeURIComponent(id) }
  catch { return id }
}
(() => {
  const root = document.documentElement
  const system = matchMedia('(prefers-color-scheme: dark)')
  const preferred = () => system.matches ? 'dark' : 'light'
  let mode
  try { mode = localStorage.getItem('qq-theme') } catch {}
  function refresh() {
    const dark = (mode === 'dark' || mode === 'light' ? mode : preferred()) === 'dark'
    root.dataset.theme = dark ? 'dark' : 'light'
    const button = document.getElementById('theme')
    if (!button) return
    button.setAttribute('aria-checked', dark)
    button.title = dark ? 'Switch to light mode' : 'Switch to dark mode'
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--paper').trim()
  }
  refresh()
  system.addEventListener('change', refresh)
  document.addEventListener('DOMContentLoaded', () => {
    const skip = document.querySelector('.skip')
    if (skip) skip.onclick = event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const main = document.getElementById('main')
      if (!main) return
      event.preventDefault()
      main.focus({preventScroll:true})
      main.scrollIntoView()
    }
    const theme = document.getElementById('theme')
    theme.onclick = () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
      mode = next === preferred() ? null : next
      try {
        if (mode) localStorage.setItem('qq-theme', mode)
        else localStorage.removeItem('qq-theme')
      } catch {}
      refresh()
    }
    const menu = document.getElementById('menu')
    const links = document.getElementById('navbar')
    function toggle(open) {
      links.classList.toggle('open', open)
      menu.setAttribute('aria-expanded', open)
    }
    menu.onclick = () => toggle(!links.classList.contains('open'))
    function close() { if (links.classList.contains('open')) toggle(false) }
    document.addEventListener('click', e => { if (!menu.contains(e.target)) close() })
    document.addEventListener('focusin', e => {
      if (!menu.contains(e.target) && !links.contains(e.target)) close()
    })
    const narrow = matchMedia('(max-width:850px)')
    narrow.addEventListener('change', e => { if (!e.matches) close() })
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && links.classList.contains('open')) { toggle(false); menu.focus() }
    })
    const query=new URLSearchParams(location.search)
    const pickers=[...document.querySelectorAll('[data-picker]')]
    const fragments=[]
    function updateLinks() {
      for (const link of fragments) link.search=location.search
    }
    for (const picker of pickers) {
      const key=picker.dataset.picker
      // The benchmark listings share an initial language but switch independently.
      const unique=pickers.filter(p=>p.dataset.picker===key).length===1
      const owned = attr => [...picker.querySelectorAll('['+attr+']')].filter(el=>el.closest('[data-picker]')===picker)
      const buttons=owned('data-show'), panels=owned('data-panel')
      function select(value,save=false) {
        const button=buttons.find(b=>b.dataset.show===value) || buttons[0]
        for (const other of buttons) other.setAttribute('aria-pressed',other===button)
        for (const panel of panels) panel.hidden=panel.dataset.panel!==button.dataset.show
        if (!save || !unique) return
        const url=new URL(location.href)
        if (url.searchParams.get(key)===value) return
        url.searchParams.set(key,value)
        try { history.replaceState(history.state,'',url) } catch { return }
        updateLinks()
      }
      for (const button of buttons) button.onclick=()=>select(button.dataset.show,true)
      // Keep a listing the reader has already reached with the keyboard.
      const focus=panels.find(panel=>panel.contains(document.activeElement))
      select(focus?.dataset.panel || query.get(key),!!focus)
      if (unique) addEventListener('popstate',()=>{
        select(new URLSearchParams(location.search).get(key))
        updateLinks()
      })
      picker.classList.add('picker-ready')
    }
    function offerCopy(button, read, message) {
      if (!button) return
      button.onclick = () => copy(read(),button.dataset.copied || message)
      button.hidden = false
    }
    for (const block of document.querySelectorAll('.clip,.shell')) {
      const message = block.classList.contains('shell') ? 'Commands copied' : 'Copied'
      offerCopy(block.querySelector('button'), () => block.querySelector('pre').textContent, message)
    }
    offerCopy(document.getElementById('copy-report'), () => document.getElementById('report-code').content.textContent, 'Copied reports.qq')
    offerCopy(document.getElementById('copy-ferry'), () => document.getElementById('printer').textContent, 'Code copied')
    const indexPage = document.querySelector('base[href]') && location.pathname.endsWith('/index.html')
    const pagePath = indexPage ? location.pathname.slice(0,-'index.html'.length) : location.pathname
    if (location.search || indexPage || pickers.length) {
      // Keep fragment links resolved through <base> on the current document.
      for (const link of document.querySelectorAll('a[href*="#"]')) {
        if (link.origin!==location.origin || link.search) continue
        if (link.pathname!==location.pathname && link.pathname!==pagePath) continue
        if (indexPage) link.pathname=location.pathname
        fragments.push(link)
      }
      if (location.search) updateLinks()
    }
    if (query.has('versus')) {
      const target=fragmentTarget()
      const source=target?.closest('details')?.querySelector(':scope > .program-source')
      if (source) source.open=true
    }
    refresh()
    if (narrow.matches && links.contains(document.activeElement)) toggle(true)
    menu.hidden=false
    theme.hidden=false
  })
  // Reserve space for the selectors once their setup is registered.
  root.classList.add('pickers')
})()

let toast
async function copy(text, success) {
  const notice = document.getElementById('message')
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    notice.textContent = ''
    const dialog = document.getElementById('clipboard'), area = dialog.querySelector('textarea')
    area.value = text
    dialog.showModal()
    area.select()
    return
  }
  // Keep the live region in the accessibility tree between copies.
  notice.textContent = success
  clearTimeout(toast)
  toast = setTimeout(() => notice.textContent = '', 2300)
}

function afterLoad(adjust, destination) {
  const controller = new AbortController()
  const stop = event => {
    // A link can fire both events before the next frame.
    if ((event?.type === 'popstate' || event?.type === 'hashchange') && destination === location.href) return
    controller.abort()
  }
  // A late font can move a deep link after the first scroll.
  // Leave the reader in control as soon as they interact or navigate away.
  for (const type of ['wheel','pointerdown','touchstart','touchmove','keydown','input','click','hashchange','popstate','pagehide']) {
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
  return controller.signal
}

// The same point on the page can differ by a fraction of a pixel
// when the browser measures it from a new scroll position.
function sameOffset(a, b) {
  return Math.abs(a - b) < 1
}

// The browser can follow the fragment again after the font loads.
function atScrollMargin(node, top = node.getBoundingClientRect().top) {
  return sameOffset(top,parseFloat(getComputedStyle(node).scrollMarginTop))
}

// Dragging the scrollbar need not fire pointerdown. Stop if the page
// moves without a layout change before the browser's final restoration.
function watchScroll(heading, signal, cancel) {
  const y = scrollY, top = heading.getBoundingClientRect().top
  addEventListener('scroll',() => {
    if (document.readyState === 'complete' || y === scrollY) return
    if (sameOffset(y + top, scrollY + heading.getBoundingClientRect().top)) cancel()
  },{signal})
  return top
}

const fragmentNavigation = location.hash && performance.getEntriesByType('navigation')[0]?.type
function fragmentTarget() {
  return document.querySelector(':target') || document.getElementById(fragmentId(location.hash))
}

function exerciseTarget() {
  const target = fragmentTarget()
  if (target?.matches('.docs article .folds :is(details,summary)')) return target.closest('details')
}

// Going Back from a second exercise saves that visit before the first one loads.
// Keep only positions for visits still in this tab's history.
function exercisePosition(section) {
  const key = window.navigation?.currentEntry?.key
  if (!key) return
  try {
    const name = 'qq.docs.exercises'
    const positions = JSON.parse(sessionStorage.getItem(name)) || {}
    const saved = positions[key]
    if (section) {
      const live = new Set(navigation.entries().map(entry => entry.key))
      for (const id of Object.keys(positions)) if (!live.has(id)) delete positions[id]
      const offset = scrollY + section.getBoundingClientRect().top
      positions[key] = {y:scrollY,width:innerWidth,open:section.open,offset}
    } else if (saved) delete positions[key]
    else return
    sessionStorage.setItem(name,JSON.stringify(positions))
    return saved
  } catch {} // The browser can disable session storage for local files.
}

// A font change can move a heading without sending a scroll event.
// Update the starting point before the reader scrolls again.
function watchLayout(sample, signal) {
  const resize = new ResizeObserver(sample)
  resize.observe(document.body,{box:'border-box'})
  signal.addEventListener('abort',() => resize.disconnect())
}

// Reload and Back can repeat their first scroll after pageshow.
// Keep a later move the reader made while the article was loading.
function keepPosition() {
  const section = exerciseTarget()
  const title = section?.querySelector(':scope > summary')
  if (!title || history.scrollRestoration !== 'auto') return
  const saved = exercisePosition()
  const controller = new AbortController()
  const {signal} = controller
  const stop = () => controller.abort()
  for (const type of ['pagehide','hashchange','popstate']) addEventListener(type,stop,{signal})
  const visible = ({top,bottom}) => bottom > 0 && top < innerHeight
  // Momentum can continue after load. A wheel or swipe may scroll
  // a code sample without moving the page.
  const watch = () => addEventListener('scroll',stop,{signal})
  for (const type of ['wheel','touchmove']) addEventListener(type,watch,{signal,passive:true})
  addEventListener('keydown',event => {
    if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)) watch()
  },{signal})
  let start
  // Compare the first and last positions in the same layout.
  function sample() {
    if (signal.aborted || !scrollY) return
    const offset = scrollY + title.getBoundingClientRect().top
    if (!start || !sameOffset(start.offset,offset)) start = {y:scrollY, offset}
  }
  sample()
  addEventListener('scroll',sample,{signal})
  watchLayout(sample,signal)
  addEventListener('load',() => {
    stop()
    const active = document.activeElement
    const focused = active !== title && active?.closest('.docs article') && visible(active.getBoundingClientRect())
    // A scrollbar drag can move the title without a wheel or pointer event.
    const y = scrollY
    const top = title.getBoundingClientRect().top
    const moved = start && !sameOffset(y,start.y) && sameOffset(start.offset,y + top) &&
      !atScrollMargin(title,top)
    const reading = focused || moved
    if (!reading && !saved) return
    afterLoad(() => {
      if (history.scrollRestoration !== 'auto') return
      if (reading) scrollTo(scrollX,y)
      else if (saved.width === innerWidth && saved.open === section.open &&
          sameOffset(saved.offset,scrollY + section.getBoundingClientRect().top)) scrollTo(scrollX,saved.y)
    })
  },{signal})
}
if (fragmentNavigation === 'reload' || fragmentNavigation === 'back_forward') {
  document.addEventListener('DOMContentLoaded',keepPosition)
}

// The same scroll offset can land on another paragraph after a resize
// or a font change. Keep the heading where the reader left it.
function restoreReading() {
  if (!history.state?.reading) return
  const {reading,...state} = history.state
  history.replaceState(state,'')
  let moved = false
  const align = () => {
    const heading = document.getElementById(reading.id)
    if (moved || !heading?.matches(':target')) return
    const {top,height} = heading.getBoundingClientRect()
    if (!height) return
    // A shorter window may no longer fit the old position.
    const bottom = reading.top + height
    if (bottom <= 0 || bottom > innerHeight) heading.scrollIntoView()
    else scrollBy(0,Math.round(top - reading.top))
    return heading
  }
  const signal = afterLoad(align)
  if (document.readyState === 'complete') return
  document.addEventListener('DOMContentLoaded',() => requestAnimationFrame(() => {
    if (signal.aborted || document.fonts.status !== 'loading') return
    const heading = align()
    if (!heading) return
    // The browser may follow the fragment again before the font arrives.
    // Give that jump the same destination until the reader takes over.
    const top = watchScroll(heading,signal,() => { moved = true })
    const margin = heading.style.scrollMarginTop
    heading.style.scrollMarginTop = top + 'px'
    signal.addEventListener('abort',() => { heading.style.scrollMarginTop = margin })
  }),{signal})
}
if (fragmentNavigation === 'back_forward') restoreReading()
// The page can come from the live cache or share a document with another entry.
addEventListener('pageshow',event => {
  if (event.persisted) restoreReading()
})
addEventListener('hashchange',restoreReading)

// A late font can let the browser return to the original fragment after
// the reader has already followed another link on the page.
function followHeading(event) {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const link = event.target.closest?.('.docs a[href*="#"]:not([download])')
  if (!link?.hash || link.target && link.target !== '_self') return
  const href = link.href
  let moved = false
  const heading = () => href === location.href && document.querySelector('article :is(h1,h2,h3,h4):target')
  const signal = afterLoad(() => {
    if (moved || document.activeElement !== document.body) return
    const target = heading()
    if (!target) return
    const {top,bottom} = target.getBoundingClientRect()
    if (top >= innerHeight || bottom <= 0) target.scrollIntoView()
  },href)
  requestAnimationFrame(() => {
    if (signal.aborted || document.readyState === 'complete') return
    const target = heading()
    if (!target) return
    watchScroll(target,signal,() => { moved = true })
  })
}
addEventListener('click',followHeading)
addEventListener('load',() => removeEventListener('click',followHeading),{once:true})

// On reload the browser can restore a position it chose before the font
// loaded, even one from the previous document. A reader can also scroll
// to that exact spot. Only realign a heading the reader left at the top.
const reloadKey = 'qq.docs.heading'
const headingSelector = '.docs article :is(h1,h2,h3,h4)'
let firstHeading
function alignedHeading() {
  // The browser can scroll to the element before it matches :target.
  const target = fragmentTarget()
  if (!target?.matches(headingSelector)) return
  const top = target.getBoundingClientRect().top
  if (top < -1 || top >= innerHeight) return
  if (atScrollMargin(target,top)) return target
}
addEventListener('pagehide',() => {
  const key = window.navigation?.currentEntry?.key
  if (!key || !location.hash) return
  const heading = alignedHeading()
  try {
    const section = exerciseTarget()
    if (section && history.scrollRestoration === 'auto') {
      exercisePosition(section)
      return
    }
    if (!heading) return sessionStorage.removeItem(reloadKey)
    const y = firstHeading?.target === heading ? firstHeading.y : undefined
    sessionStorage.setItem(reloadKey,JSON.stringify({key,y}))
  } catch {} // Storage can be disabled, including for local files.
})
function reloadingHeading() {
  if (fragmentNavigation !== 'reload') return
  const key = window.navigation?.currentEntry?.key
  if (!key) return
  try {
    const saved = JSON.parse(sessionStorage.getItem(reloadKey))
    sessionStorage.removeItem(reloadKey)
    if (saved?.key === key) return saved
  } catch {}
}
const previousHeading = reloadingHeading()
if (previousHeading) {
  let moved = false
  const positions = new Set([0,previousHeading.y])
  const signal = afterLoad(() => {
    if (moved || !positions.has(scrollY) || document.activeElement !== document.body || history.scrollRestoration === 'manual') return
    document.querySelector(headingSelector + ':target')?.scrollIntoView()
  })
  addEventListener('scroll',() => {
    if (firstHeading || document.fonts.status !== 'loading') return
    const target = alignedHeading()
    if (!target) return
    firstHeading = {target,y:scrollY}
    positions.add(scrollY)
    watchScroll(target,signal,() => { moved = true })
  },{signal})
}

// Follow the first scroll even when the browser reaches a heading
// before the menu collapses or the article opens a section.
if (fragmentNavigation === 'navigate') {
  let last, moved = false
  const sample = () => {
    if (moved || !scrollY) return
    const node = document.querySelector('.docs article :is(h1,h2,h3,h4,.folds details,.folds details > summary):target,.course :is(.step,h2):target')
    const target = node?.matches('summary') ? node.parentElement : node
    if (!target) return
    // A section can be several screens tall. Keep its title in view.
    const {open = true} = target
    const title = target.querySelector(':scope > :is(summary,h2)') || target
    const {top,bottom} = title.getBoundingClientRect()
    const offset = top + scrollY
    // Opening a linked section can scroll it again. Keep deliberate scrolls.
    if (last) {
      moved = last.y !== scrollY && last.open === open && sameOffset(last.offset,offset) && !atScrollMargin(node)
    } else {
      if (document.fonts.status === 'loading' && alignedHeading() === target) firstHeading = {target,y:scrollY}
      moved = bottom <= 0 || top >= innerHeight
      if (!moved && !signal.aborted) watchLayout(sample,signal)
    }
    last = {offset,y:scrollY,open}
    if (!moved && open && (top < 0 || bottom > innerHeight)) return target
  }
  const signal = afterLoad(() => {
    const focus = document.activeElement
    if (focus === document.body || focus?.matches('.folds details > summary:target')) sample()?.scrollIntoView()
  })
  // A section can open without scrolling. Remember its position before the reader moves.
  addEventListener('toggle',event => {
    if (event.target.matches?.(':target') || event.target.querySelector?.(':scope > summary:target')) sample()
  },{capture:true,signal})
  document.addEventListener('DOMContentLoaded',sample,{capture:true,signal})
  addEventListener('scroll',sample,{signal})
}
