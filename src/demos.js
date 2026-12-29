// The compiled example creates its own main, sometimes after the first Tab.
function showExample() {
  const app = document.querySelector('body > main:not(#main)')
  if (!app) return
  const fallback = document.getElementById('main')
  const focused = document.activeElement === fallback
  const title = app.querySelector(':scope > h2:first-child')
  if (title && !app.querySelector('h1')) {
    const heading = fallback.querySelector('h1')
    heading.replaceChildren(...title.childNodes)
    title.replaceWith(heading)
  }
  fallback.remove()
  app.id = 'main'
  app.tabIndex = -1
  if (focused) app.focus({preventScroll:true})
}
ready?.then(showExample,showExample)
