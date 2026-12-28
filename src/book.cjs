const assert = require('node:assert/strict')
const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const path = require('node:path')
const highlight = require('./highlight.js')
const {arrow} = require('./icons.cjs')

const folder = 'docs/book/'
const contents = 'book.html'
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const qqFence = /^qq\s+(run(?:\s+playground)?|check|test|expect-error:\s+E\d{3})$/
const escape = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

function hasCleanBookFiles(root, files) {
  if (!fs.existsSync(path.join(root,'.git'))) return false
  const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8'})
  if (git('--no-optional-locks','status','--porcelain','--untracked-files=all','--',...files)) return false
  const tracked = new Set(git('ls-files','-z','--',...files).split('\0'))
  return files.every(file => tracked.has(file))
}

function loadBook(root, readReleaseFile) {
  const manifest = folder+'SUMMARY.json'
  const read = readReleaseFile || (file => {
    const fullPath = path.join(root,file)
    const stat = fs.lstatSync(fullPath,{throwIfNoEntry:false})
    if (!stat) return null
    assert(stat.isFile(),'Expected a book file at '+file)
    return fs.readFileSync(fullPath,'utf8')
  })
  const summary = read(manifest)
  if (summary === null) return null
  const {parts} = JSON.parse(summary)
  const index = {file:folder+'README.md',slug:'book',route:'book/'}
  const byFile = new Map([[index.file,index]])
  const chapters = []
  const examples = new Map()
  assert(Array.isArray(parts) && parts.length,'The book needs at least one part')
  let previous = 0
  for (const part of parts) {
    assert(part && Number.isSafeInteger(part.number) && part.number > previous,'Book parts must be in numbered order')
    assert(typeof part.title === 'string' && part.title.trim(),'Each book part needs a title')
    assert(Array.isArray(part.chapters) && part.chapters.length,'Each book part needs a chapter')
    previous = part.number
    for (const [i,slug] of part.chapters.entries()) {
      assert(typeof slug === 'string' && slugPattern.test(slug), 'Invalid book chapter name: '+slug)
      const file = folder+slug+'.md'
      assert(!byFile.has(file),'Repeated book chapter: '+slug)
      const chapter = {file,slug:'book-'+slug,route:'book/'+slug+'/',number:part.number+'.'+(i+1),
        part:`Part ${part.number} · ${part.title}`}
      chapters.push(chapter)
      byFile.set(file,chapter)
    }
  }
  for (const [file, chapter] of byFile) {
    chapter.source = read(file)
    assert(chapter.source !== null,'Book file is missing: '+file)
  }
  // Link Markdown only when the Book agrees with the source revision.
  const tracked = Boolean(readReleaseFile) || hasCleanBookFiles(root,[manifest,...byFile.keys()])
  return {byFile,index,chapters,examples,tracked}
}

function captionListings(tokens) {
  let previous
  return tokens.filter(token => {
    if (token.type === 'space') return true
    const code = previous
    previous = token
    if (code?.type !== 'code' || !qqFence.test(code.lang) || token.type !== 'paragraph' || token.tokens.length !== 1) return true
    const [caption] = token.tokens
    if (caption.type !== 'em' || !caption.text.startsWith('Listing ')) return true
    code.caption = caption.tokens
    return false
  })
}

function listing(token, chapter, examples, parser) {
  const {lang,text,caption} = token
  if (lang === 'svg diagram') return diagram(text)
  if (!/^qq(?:\s|$)/.test(lang || '')) return false
  assert(qqFence.test(lang),'Choose a qq snippet mode in '+chapter.file+': '+lang)
  const playground = /\splayground$/.test(lang)
  if (playground) {
    // Rendering the same Markdown token again must preserve its link.
    token.example ??= `${chapter.slug}-${++chapter.snippets}`
    examples.set(token.example,text)
  }
  let code = '<pre><code>'+highlight(text)+'</code></pre>'
  const captionId = `listing:${token.example}`
  if (caption) {
    const id = playground ? ` id="${captionId}"` : ''
    code = `<figure class="book-listing">${code}<figcaption${id}>${parser.parseInline(caption)}</figcaption></figure>`
  }
  if (!playground) return code
  const actionId = `play:${token.example}`
  const name = caption ? ` aria-labelledby="${actionId} ${captionId}"`
    : ` aria-description="Book example ${token.example.split('-').at(-1)}"`
  const action = caption ? `<span id="${actionId}">Open in playground</span>` : 'Open in playground'
  return code+`<a class="text-link book-play" href="play.html?example=${token.example}"${name}>${action} ${arrow}</a>\n`
}

const shapes = new Set(['svg','title','desc','g','path','rect','circle','line','polyline','polygon','text','tspan'])
const geometry = /^(?:x[12]?|y[12]?|cx|cy|r|rx|ry|width|height|points|stroke-width)$/
const number = /^[+\d.,\s-]+$/
const palette = /^(?:node|accent|edge|label|note)(?: (?:node|accent|edge|label|note))*$/
function diagram(source) {
  const tag = /<(\/?)([a-z]+)((?:\s+[A-Za-z-]+\d?="[^"<>&]*")*)\s*(\/?)>|([^<]+)/gy
  const attr = /([A-Za-z-]+\d?)="([^"]*)"/g
  const stack = []
  let width = 0, titled = false, titleSeen = false, end = 0, output = ''
  const invalid = 'Use a single SVG with a viewBox, a title and simple shapes in a book diagram'
  for (const m of source.trim().matchAll(tag)) {
    const [,close,name,attrs,empty,words] = m
    end = m.index + m[0].length
    if (words) {
      assert(!words.trim() || /^(?:text|tspan|title|desc)$/.test(stack.at(-1)),invalid)
      if (stack.at(-1) === 'title' && words.trim()) titled = true
      output += escape(words).replace(/&amp;(amp|lt|gt|quot|apos);/g,'&$1;')
      continue
    }
    assert(shapes.has(name),invalid)
    if (close) {
      assert(!attrs && !empty && stack.pop() === name,invalid)
      output += `</${name}>`
      continue
    }
    assert(stack.length ? name !== 'svg' : name === 'svg' && !width && !empty,invalid)
    if (name === 'title') {
      assert(stack.length === 1 && !titleSeen && !empty,invalid)
      titleSeen = true
    }
    const seen = new Set()
    for (const [,key,value] of attrs.matchAll(attr)) {
      assert(!seen.has(key),invalid)
      seen.add(key)
      if (key === 'viewBox' && name === 'svg') {
        assert(number.test(value),invalid)
        const dims = value.trim().split(/[\s,]+/).map(Number)
        assert(dims.length === 4 && dims.every(Number.isFinite) && dims[2] > 0 && dims[3] > 0,invalid)
        width = dims[2]
      } else {
        assert((geometry.test(key) && number.test(value))
          || (key === 'd' && /^[MmZzLlHhVvCcSsQqTtAa\d., +\s-]+$/.test(value))
          || (key === 'class' && palette.test(value))
          || (key === 'text-anchor' && /^(?:start|middle|end)$/.test(value))
          || (key === 'xmlns' && name === 'svg' && value === 'http://www.w3.org/2000/svg'),invalid)
      }
    }
    if (!empty) stack.push(name)
    output += '<'+name+attrs+(name === 'svg' ? ' role="img"' : '')+(empty ? '/>' : '>')
  }
  assert(end === source.trim().length && width && titled && !stack.length,invalid)
  return '<figure class="book-diagram" tabindex="0" style="--diagram-width:'+width+'px">'+output+'</figure>\n'
}

function bookList(book, cls) {
  const groups = Map.groupBy(book.chapters,chapter=>chapter.part)
  const intro = cls === 'book-overview'
    ? `<h2 id="book"><a href="${contents}">The qq Book</a></h2>` : '<h2>Chapters</h2>'
  return `<section class="${cls}">${intro}<div class="reference-links">`+[...groups].map(([part,list])=>
    `<section><h3>${escape(part)}</h3><div class="link-list">`+
    list.map(({slug,number,title})=>
      `<a href="${slug}.html"><span><small aria-hidden="true">${number}</small> ${escape(title)}</span>${arrow}</a>`).join('')+
    '</div></section>').join('')+'</div></section>'
}

function bookRail(book, slug) {
  const current = page => slug === page ? ' aria-current="page"' : ''
  const parts = Map.groupBy(book.chapters,chapter=>chapter.part)
  return `<section class="book-group"><h2>Book</h2><a href="${contents}"${current('book')}>The qq Book</a>`+
    [...parts].map(([part,chapters])=>`<details open><summary>${escape(part)}</summary>`+
      chapters.map(({slug,number,title})=>`<a href="${slug}.html"${current(slug)}><span aria-hidden="true">${number}</span> ${escape(title)}</a>`).join('')+'</details>').join('')+'</section>'
}

function turnPage(book, chapter) {
  const i = book.chapters.indexOf(chapter)
  const links = [[i-1,'prev','Previous chapter'],[i+1,'next','Next chapter']].filter(([j])=>book.chapters[j])
  return '<nav class="book-turn" aria-label="Chapters"><a class="book-contents" href="'+contents+'">Book contents</a>'+
    links.map(([j,rel,label])=>{
      const {slug,number,title} = book.chapters[j]
      return `<a class="book-${rel}" rel="${rel}" href="${slug}.html"><span>${label}</span>${number} ${escape(title)}</a>`
    }).join('')+'</nav>'
}

module.exports = {loadBook,captionListings,listing,bookList,bookRail,turnPage}
