function decodeBytes(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s)
  const raw = atob(s), bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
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
    const skip = document.querySelector('.skip'), main = document.getElementById('main')
    if (skip && main) skip.onclick = event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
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
    for (const link of links.querySelectorAll('a')) {
      if (!link.hash && link.pathname === location.pathname) link.setAttribute('aria-current','page')
    }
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
    for (const picker of document.querySelectorAll('[data-picker]')) {
      const owned = attr => [...picker.querySelectorAll('['+attr+']')].filter(el=>el.closest('[data-picker]')===picker)
      const buttons=owned('data-show'), panels=owned('data-panel')
      for (const button of buttons) button.onclick=()=>{
        for (const other of buttons) other.setAttribute('aria-pressed',other===button)
        for (const panel of panels) panel.hidden=panel.dataset.panel!==button.dataset.show
      }
      const initial=query.get(picker.dataset.picker)
      if (initial) buttons.find(b=>b.dataset.show===initial)?.click()
    }
    const indexPage = document.querySelector('base[href]') && location.pathname.endsWith('/index.html')
    const pagePath = indexPage ? location.pathname.slice(0,-'index.html'.length) : location.pathname
    if (location.search || indexPage) {
      // Keep fragment links resolved through <base> on the current document.
      for (const link of document.querySelectorAll('a[href*="#"]')) {
        if (link.origin!==location.origin || link.search) continue
        if (link.pathname!==location.pathname && link.pathname!==pagePath) continue
        if (indexPage) link.pathname=location.pathname
        if (location.search) link.search=location.search
      }
    }
    if (query.has('versus')) {
      const target=document.getElementById(location.hash.slice(1))
      const source=target?.querySelector(':scope > .program-source')
      if (source) source.open=true
    }
    refresh()
    if (narrow.matches && links.contains(document.activeElement)) toggle(true)
    menu.hidden=false
    theme.hidden=false
  })
})()

let toast
async function copy(text, success) {
  try {
    await navigator.clipboard.writeText(text)
    const notice = document.getElementById('message')
    notice.hidden = false
    notice.textContent = success
    clearTimeout(toast)
    toast = setTimeout(() => notice.hidden = true, 2300)
  } catch {
    const dialog = document.getElementById('clipboard'), area = dialog.querySelector('textarea')
    area.value = text
    dialog.showModal()
    area.select()
  }
}
