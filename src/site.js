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
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bar').trim()
  }
  refresh()
  system.addEventListener('change', refresh)
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('theme').onclick = () => {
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
    matchMedia('(max-width:850px)').addEventListener('change', e => { if (!e.matches) close() })
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && links.classList.contains('open')) { toggle(false); menu.focus() }
    })
    for (const picker of document.querySelectorAll('[data-picker]')) {
      const owned = attr => [...picker.querySelectorAll('['+attr+']')].filter(el=>el.closest('[data-picker]')===picker)
      const buttons=owned('data-show'), panels=owned('data-panel')
      for (const button of buttons) button.onclick=()=>{
        for (const other of buttons) other.setAttribute('aria-pressed',other===button)
        for (const panel of panels) panel.hidden=panel.dataset.panel!==button.dataset.show
      }
    }
    refresh()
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
