// A reloaded history entry can lose focus even when the browser restores its scroll position.
addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const link = event.target.closest?.('a.book-play[href]:not([download])')
  if (!link || (link.target && link.target !== '_self')) return
  history.replaceState({...history.state, playgroundReturn:link.getAttribute('href')}, '')
})
addEventListener('pageshow', event => {
  const {playgroundReturn, ...state} = history.state ?? {}
  if (!playgroundReturn) return
  history.replaceState(state, '')
  if (!event.persisted && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') return
  if (document.activeElement !== document.body) return
  const link = [...document.querySelectorAll('a.book-play')].find(a => a.getAttribute('href') === playgroundReturn)
  link?.focus({preventScroll:true})
})
