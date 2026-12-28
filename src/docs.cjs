const fs = require('node:fs')
const guides = require('./guides.cjs')
const {chevron,copy} = require('./icons.cjs')
const {bookList,bookRail,turnPage} = require('./book.cjs')

const chapters = {
  'Getting started': {docs:'Overview',install:'Installation',editor:'Editors',agents:'For agents'},
  'Guides': {guide:'Language guide',tour:'Extract links',examples:'Examples',packages:'Packages',contributing:'Build from source'},
  'Reference': {library:'Standard library',reference:'Language reference',stability:'What’s stable',benchmarks:'Benchmarks'}
}
const titles = Object.assign({}, ...Object.values(chapters), {
  docs:'Documentation', editor:'qq in your editor', tour:'Extract links from HTML'
})
const wide = new Set(['docs','library','benchmarks','examples','book'])
const directory = new Set(['docs','examples','editor','guide','agents','book'])
const short = {
  'write-and-test-a-program':'Write and test', 'expressions-and-control-flow':'Control flow',
  'find-code-and-check-changes':'Inspect changes'
}

function rail(cls,title,body,scrollPanel = false) {
  // Firefox gives a scrollable panel its own Tab stop by default.
  const panelFocus = scrollPanel ? ' tabindex="-1"' : ''
  return `<details class="rail ${cls}" open><summary>${title} ${chevron}</summary><div role="navigation" aria-label="${title}"${panelFocus}>${body}</div></details>`
}

function navigation(slug,body,book,bookPage) {
  const groups = Object.entries(chapters).map(([label,links]) => {
    const pages = Object.entries(links).map(([key,title]) =>
      `<a href="${key}.html"${slug===key?' aria-current="page"':''}>${title}</a>`)
    return `<section><h2>${label}</h2>${pages.join('')}</section>`
  })
  const browse = rail('chapters','Browse docs',groups.join('')+(book ? bookRail(book,slug) : ''),bookPage)
  const links = Array.from(body.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g), ([,id,title]) => {
    const name = short[id] || title.replace(/ \(<code>.*?<\/code>\)$/,'').replace(/<[^>]+>/g,'')
    return `<a href="#${id}">${name}</a>`
  })
  const contents = wide.has(slug) ? '' : rail('contents','On this page','<h2>On this page</h2>'+links.join(''))
  return `<div class="rails">${browse}${contents}</div>`
}

function render(pages, options) {
  const {headerWithCurrent,footer,version,revision,repo,html,save,clipboard,book,releaseBuild} = options
  const assets = ['docs.css','docs.js','directory.css']
  if (book) assets.push('book.css')
  if (book?.examples.size) assets.push('book.js')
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
      `<div class="clip"><pre tabindex="0">${code}</pre><button aria-label="Copy code" title="Copy code" hidden>${copy}</button></div>`)
    if (page.chapter) {
      const chapter = page.chapter
      const label = releaseBuild ? 'Edition '+version : 'Source preview'
      const source = book.tracked ? ` · <a href="${repo}/blob/${revision}/${file}">View Markdown</a>` : ''
      const note = `<p class="edition">${label}${source}</p>`
      body = body.replace('</h1>','</h1>'+note)
      if (chapter.number) {
        const number = `<p class="book-number">${html(chapter.part)} · ${chapter.number}</p>`
        body = number+body+turnPage(book,chapter)
      } else body += bookList(book,'book-list')
    // The checkout can be ahead of the downloadable SDK.
    } else if (revision !== version && (file || slug === 'library')) {
      const source = ref => file ? `${repo}/blob/${ref}/${file}` : `${repo}/tree/${ref}/std`
      const note = `<p class="edition">Source · <a href="${source(revision)}">qq ${revision.slice(0,7)}</a> · <a href="${source(version)}">${version} release</a></p>`
      if (slug === 'reference' || slug === 'stability') body = body.replace('</h1>', '</h1>'+note)
      else body += note
    }
    const styles = directory.has(slug) ? '<link rel="stylesheet" href="directory.css">' :
      benchmarks ? '<link rel="stylesheet" href="benchmarks.css">' : ''
    const bookStyle = book ? '<link rel="stylesheet" href="book.css">' : ''
    const bookScript = page.chapter?.snippets ? '<script src="book.js" async></script>' : ''
    const dialog = body.includes('class="clip"') || slug === 'install' || slug === 'agents' ? clipboard : ''
    save(slug+'.html', `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#fff">
<title>${html(name)}${/\bqq\b/.test(name)?'':' · qq'}</title>
<link rel="icon" href="qq.svg" type="image/svg+xml"><script src="site.js"></script><link rel="stylesheet" href="site.css"><link rel="stylesheet" href="docs.css">${styles}${bookStyle}</head>
<body><a class="skip" href="#main">Skip to content</a>${nav}
<main class="wrap docs${wide.has(slug)?' wide':''} ${page.chapter ? 'book-page' : slug+'-page'}${benchmarks?' measures':''}">
${navigation(slug,body,book,Boolean(page.chapter))}
<article id="main" tabindex="-1">${body}</article>
</main>${footer}${dialog}<script src="docs.js" async></script>${bookScript}
</body></html>`)
  }
}
module.exports = {render}
