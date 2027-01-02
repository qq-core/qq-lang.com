const fs = require('node:fs')
const guides = require('./guides.cjs')
const favicons = require('./favicons.cjs')
const {chevron,copy} = require('./icons.cjs')

const chapters = {
  'Getting started': {docs:'Overview',install:'Installation',editor:'Editors',agents:'For agents'},
  'Guides': {guide:'Language guide',tour:'Extract links',examples:'Examples',packages:'Packages',contributing:'Build from source'},
  'Reference': {library:'Standard library',reference:'Language reference',stability:'What’s stable',benchmarks:'Benchmarks'}
}
const titles = Object.assign({}, ...Object.values(chapters), {
  docs:'Documentation', editor:'qq in your editor', tour:'Extract links from HTML'
})
const wide = new Set(['docs','library','benchmarks','examples'])
const directory = new Set(['docs','examples','editor','guide','agents'])
// Index a few subheadings that readers may look for by name.
const indexLabels = {
  guide:{
    'write-and-test-a-program':'Write and test', 'expressions-and-control-flow':'Control flow',
    'optionals-and-errors':'Optionals', 'generic-functions':'Generics', 'read-a-log':'Typed errors',
    'concurrency-and-send-sync':'Concurrency', 'find-code-and-check-changes':'Inspect changes'
  },
  reference:{
    'typed-errors-and-effects':'Errors and effects', 'interfaces-and-contracts':'Interfaces',
    'ownership-and-cleanup':'Ownership', 'borrowed-views-and-calls':'Borrowed views',
    'moving-and-sharing-values-across-threads':'Send and Sync', 'memory-access-and-trust':'Memory and trust',
    diagnostics:'Diagnostics', 'command-forms':'Command forms'
  }
}

function rail(cls,title,body,scrollPanel = false) {
  // Firefox gives a scrollable panel its own Tab stop by default.
  const panelFocus = scrollPanel ? ' tabindex="-1"' : ''
  return `<details class="rail ${cls}"><summary>${title} ${chevron}</summary><div role="navigation" aria-label="${title}"${panelFocus}>${body}</div></details>`
}

function pageIndex(slug,body) {
  const headings = []
  for (const [,level,id,title] of body.matchAll(/<h([23]) id="([^"]+)">(.*?)<\/h\1>/g)) {
    const label = indexLabels[slug]?.[id]
    if (level==='3' && !label) continue
    const name = label || title.replace(/ \(<code>.*?<\/code>\)$/,'').replace(/<[^>]+>/g,'')
    headings.push({id,link:`<a href="#${id}">${name}</a>`})
  }
  const links = rows => rows.map(row=>row.link).join('')
  if (slug === 'reference') {
    const runtime = headings.findIndex(heading=>heading.id==='builtins--runtime')
    if (runtime>0) return `<section><h2>Language</h2>${links(headings.slice(0,runtime))}</section>
<section><h2>Runtime and tools</h2>${links(headings.slice(runtime))}</section>`
  }
  return '<h2>On this page</h2>'+links(headings)
}

function fragmentId(hash) {
  const id = hash.slice(1)
  try { return decodeURIComponent(id) }
  catch { return id }
}

// The same section can be restored during parsing or on Back.
function pageSections() {
  function sectionId(fold) {
    return fold.id || fold.querySelector(':scope > summary')?.id
  }
  const rails = [...document.querySelectorAll('.rail')]
  function menuName(rail) {
    return rail.classList.contains('chapters') ? 'chapters' : 'contents'
  }
  function openMenu() {
    const rail = rails.find(r => r.open && !r.classList.contains('column'))
    return rail ? menuName(rail) : null
  }
  function savedChoice(state, disclosure) {
    const id = sectionId(disclosure)
    return state?.sectionChoices?.[id] ?? state?.openSections?.includes(id)
  }
  function restoreSections(state, disclosures) {
    if (!state?.openSections && !state?.sectionChoices) return
    for (const fold of disclosures) fold.open = savedChoice(state,fold) ?? false
  }
  return {rails, menuName, openMenu, sectionId, savedChoice, restoreSections}
}

// A search input flattens line breaks. Keep the path above each qq doc
// signature and leave the notes out of the search URL.
function pasteLookup(event) {
  const input = event.target
  if (event.defaultPrevented || !input.matches?.('input[type=search][name=q],input#filter')) return
  if (input.selectionStart !== 0 || input.selectionEnd !== input.value.length) return
  const text = event.clipboardData?.getData('text/plain')
  if (!text?.includes('\nSignature: ')) return
  const heading = /^(std\/\w+\.\w+(?:\.\w+)?|builtin\/\w+)\r?\nSignature: \S/
  const paths = text.trim().split(/\r?\n\r?\n/).map(card=>heading.exec(card)?.[1])
  if (!paths.every(Boolean)) return
  event.preventDefault()
  const command = 'qq doc '+paths.join(' ')
  // Insert one edit so Undo restores the previous query.
  if (document.execCommand?.('insertText',false,command)) return
  input.value = command
  input.dispatchEvent(new Event('input',{bubbles:true}))
}

function navigation(slug,body) {
  const groups = Object.entries(chapters).map(([label,links]) => {
    const pages = Object.entries(links).map(([key,title]) =>
      `<a href="${key}.html"${slug===key?' aria-current="page"':''}>${title}</a>`)
    return `<section><h2>${label}</h2>${pages.join('')}</section>`
  })
  const browse = rail('chapters','Browse docs',groups.join(''),true)
  const contents = wide.has(slug) ? '' : rail('contents','On this page',pageIndex(slug,body))
  const lookup = slug === 'docs' || slug === 'library' ? `\n  addEventListener('paste',${pasteLookup})` : ''
  // Restore the menu before the browser lays out the article or restores the scroll position.
  return `<div class="rails">${browse}${contents}</div>
<script>${lookup}
  // Before the whole article arrives, record only the choices already made.
  // A new link can still open its target unless the reader closed it.
  window.docVisit = (() => {
    const {rails, menuName, openMenu, sectionId, restoreSections} = (${pageSections})()
    function saveChoices(sectionChoices) {
      const state = {...history.state, sectionChoices, menu:openMenu()}
      if (state.menu !== 'chapters') delete state.chapter
      history.replaceState(state, '')
    }
    const pendingSections = new MutationObserver(records => {
      const changes = {}
      for (const {target} of records) {
        if (!target.matches('article .folds details')) continue
        const id = sectionId(target)
        if (id) changes[id] = target.open
      }
      if (Object.keys(changes).length || openMenu() !== history.state?.menu) {
        saveChoices({...history.state?.sectionChoices, ...changes})
      }
    })
    function startVisit({state}) {
      const folds = [...document.querySelectorAll('article .folds details')].filter(sectionId)
      if (!state?.sectionChoices && !state?.openSections) {
        const choices = {}
        for (const fold of folds) if (fold.open) choices[sectionId(fold)] = true
        saveChoices(choices)
        return folds
      }
      const menu = state.chapter && matchMedia('(max-width: 790px)').matches ? 'chapters' : state.menu
      for (const rail of rails) rail.open = menuName(rail) === menu
      restoreSections(state,folds)
      // Restoring a visit is not a new choice.
      pendingSections.takeRecords()
      return folds
    }
    for (const rail of rails) rail.name = 'docs'
    startVisit(history)
    addEventListener('popstate',startVisit)
    pendingSections.observe(document.querySelector('main.docs'), {subtree:true,attributeFilter:['open']})
    return {
      startVisit,
      stop() {
        pendingSections.disconnect()
        removeEventListener('popstate',startVisit)
      }
    }
  })()
</script>`
}

// Use plain <pre> for commands and <pre><code> for source in the templates.
// In shell commands, allow a break after the equals sign in --name=value.
function formatListing(code) {
  const shell = code.match(/^<code class="language-sh">([^<]*)<\/code>$/)
  const text = shell ? shell[1] : code
  if (text.includes('<')) return code
  const flags = text.replace(/(?<!\S)(-[\w-]+)(?:=(\S+))?/g, (_,flag,value) =>
    `<span>${flag}</span>` + (value ? `=<wbr><span>${value}</span>` : ''))
  return `<code class="${shell ? 'language-sh' : 'command'}">${flags}</code>`
}

// Let paths wrap at slashes and keep punctuation out of copied code.
function prose(body) {
  return body.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>|(\(?)(<code\b[^>]*>)([^<]+)<\/code>([.,!?)”’:\]]*)/g,
    (text,open,tag,code,end) => {
      if (!code) return text
      const path = code.replace(/\/(?=[^/\s])/g,'/<wbr>')
      // Keep the brackets with the flag when a command wraps.
      const flags = path.replace(/(^|[\s|])(\[?(?:-\w\|)?--[a-zA-Z][\w-]*(?:\[=[\w-]+\])?\]*)/g,'$1<span>$2</span>')
      const inline = open+tag+flags+'</code>'+end
      return open || end ? '<span>'+inline+'</span>' : inline
    })
}

function linkDiagnostics(body, codes) {
  // Older editions list the permanent codes in prose instead of a table.
  let glossary = false
  // Keep the complete message selectable. Only the code is a link.
  return body.replace(/<(a|pre|table)\b[^>]*>[\s\S]*?<\/\1>|<h2 id="([^"]+)">|<code>(?:error\[(E\d{3})(?=\]:)|(E\d{3})(?=<\/code>))/g,
    (text,skip,heading,error,code) => {
      if (heading) glossary = heading === 'diagnostic-code-permanence-stable-v07'
      const id = error || code
      const page = codes.get(id)
      if (glossary || !page) return text
      const label = page === 'reference' ? 'language reference' : 'stability guide'
      return text.replace(id,`<a href="${page}.html#${id}" aria-label="${id} in the ${label}">${id}</a>`)
    })
}

function render(pages, options) {
  const {headerWithCurrent,footer,version,revision,repo,html,save,clipboard} = options
  // A tab opened before publication can still request the latest docs.js.
  const client = fs.readFileSync(__dirname+'/docs.js','utf8')
  save('docs.js',`(() => {\n${pageSections}\n${fragmentId}\n${client}\n})()\n`)
  const assets = ['docs.css','directory.css']
  for (const asset of assets) save(asset, fs.readFileSync(__dirname+'/'+asset))
  for (const page of pages) {
    const {file,slug} = page
    const nav = headerWithCurrent('docs',slug==='docs' ? 'page' : 'true')
    const name = titles[slug] || page.title
    const benchmarks = slug === 'benchmarks'
    let body = guides[slug] ? guides[slug](page, options) : page.body
    if (!benchmarks) {
      body = body.replaceAll('<table>', '<div tabindex="0" class="scroll-table"><table>')
        .replaceAll('</table>', '</table></div>').replaceAll('\n</code></pre>', '</code></pre>')
    }
    body = body.replace(/<pre(?: tabindex="0")?>([\s\S]*?)<\/pre>/g, (_,code) =>
      `<div class="clip"><pre tabindex="0">${formatListing(code)}</pre><button aria-label="Copy code" title="Copy code" hidden>${copy}</button></div>`)
    // The checkout can be ahead of the downloadable SDK.
    if (revision !== version && revision !== options.releaseRevision && (file || slug === 'library')) {
      const source = ref => file ? `${repo}/blob/${ref}/${file}` : `${repo}/tree/${ref}/std`
      const note = `<p class="edition">Source · <a href="${source(revision)}">qq ${revision.slice(0,7)}</a> · <a href="${source(version)}">${version} release</a></p>`
      if (slug === 'reference' || slug === 'stability') body = body.replace('</h1>', '</h1>'+note)
      else body += note
    }
    const styles = directory.has(slug) ? '<link rel="stylesheet" href="directory.css">' :
      benchmarks ? '<link rel="stylesheet" href="benchmarks.css">' : ''
    const dialog = body.includes('class="clip"') || slug === 'install' || slug === 'agents' ? clipboard : ''
    const text = prose(body)
    save(slug+'.html', `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#fff">
<title>${html(name)}${/\bqq\b/.test(name)?'':' · qq'}</title>
${favicons.links}
<script src="site.js"></script><link rel="stylesheet" href="site.css"><link rel="stylesheet" href="docs.css">${styles}</head>
<body>${nav}
<main class="wrap docs${wide.has(slug)?' wide':''} ${slug}-page${benchmarks?' measures':''}">
${navigation(slug,body)}
<article id="main" tabindex="-1">${page.diagnostics ? linkDiagnostics(text,page.diagnostics) : text}</article>
<script>
  // Open saved sections before the browser returns to a spot in the article.
  docVisit.disclosures = docVisit.startVisit(history)
</script>
</main>${footer}${dialog}<script src="docs.js" async></script>
</body></html>`)
  }
}
module.exports = {render,fragmentId}
