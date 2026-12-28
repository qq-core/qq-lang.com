const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const siteServer = require('./site_server.cjs')
const {releaseFiles,requireReleaseCheckout} = require('../src/github_links.cjs')

const root = path.resolve(process.env.QQ_SITE_ROOT || path.join(__dirname,'..'))
const link = (parent,name) => parent.getByRole('link',{name,exact:true})
const rail = (page,name) => page.getByRole('navigation',{name,exact:true})
const chapterTree = page => rail(page,'Browse docs').locator('section').filter({
  has:page.getByRole('heading',{name:'Book',exact:true})
})
const heading = (page,name) => page.getByRole('heading',{name,level:1,exact:true})
const targetedHeading = (page,name) => page.getByRole('heading',{name,level:2,exact:true}).and(page.locator(':target'))
const summary = (page,name) => page.locator('summary').filter({hasText:new RegExp('^'+name+'\\s*$')})
const article = page => page.getByRole('article')
const diagram = page => article(page).getByRole('img',{name:'A value moves to a new name',exact:true})
const file = name => pathToFileURL(path.join(root,'out',name+'.html')).href
const phone = {viewport:{width:375,height:820}}
const compilationTitle = 'Compilation and machine-code verification'

async function follow(page,target,url,keyboard = false) {
  await target.waitFor()
  await Promise.all([page.waitForURL(url),keyboard ? target.press('Enter') : target.click()])
}

async function indexLinks(page,play) {
  const body = article(page)
  assert.equal(await link(body,'packet reader').evaluate(a=>a.href),play+'?example=packet')
  assert.equal(await body.getByRole('heading',{level:2,name:'Chapters',exact:true}).count(),1)
  const markdown = link(body,'View Markdown')
  if (await markdown.count()) {
    assert.match(await markdown.getAttribute('href'),/\/blob\/[a-f0-9]{40}\/docs\/book\/README\.md$/)
  } else {
    assert.equal(await body.locator('.edition').textContent(),'Source preview')
    assert.equal(await link(body,'selfhost/src/main.qq').count(),0)
    assert.equal(await body.locator('code').filter({hasText:'selfhost/src/main.qq'}).count(),1)
  }
}

async function references(page,ownership,reference,keyboard = false) {
  await follow(page,link(article(page),'Move a value'),ownership+'#move-a-value',keyboard)
  await page.locator('#move-a-value:target').waitFor()
  const cheatsheet = new URL(reference)
  cheatsheet.pathname = cheatsheet.pathname.replace(/reference(?:\.html|\/)$/, 'ai.txt')
  assert.equal(await link(article(page),'ai.txt').evaluate(a=>a.href),cheatsheet.href)
  await follow(page,link(article(page),'Supported targets'),reference+'#compilers--targets',keyboard)
  await page.locator('#compilers--targets:target').waitFor()
}

async function playground(page,target,url,example,expected,keyboard = false) {
  await follow(page,target,url+'?example='+example,keyboard)
  assert.equal(await page.locator('#programName').textContent(),example+'.qq')
  const source = await page.getByRole('textbox',{name:'qq source'}).inputValue()
  if (typeof expected.source === 'string') assert.equal(source,expected.source,example)
  else assert.match(source,expected.source,example)
  const initialStatus = await page.locator('#status').textContent()
  const run = page.getByRole('button',{name:/^Run\b/})
  if (keyboard) await run.press('Enter')
  else await run.click()
  // The example can include output from the build before Run is pressed.
  await page.waitForFunction(initial => {
    const status = document.getElementById('status').textContent
    return status !== initial && !document.getElementById('run').classList.contains('busy')
  },initialStatus,{timeout:15000})
  assert.match(await page.locator('#status').textContent(),/^(Compile |Ran in this browser)/)
  assert.equal((await page.getByRole('region',{name:'Output',exact:true}).textContent()).trimEnd(),
    expected.output.trimEnd(),example)
}

async function fixturePlayground(page,url,keyboard) {
  const body = article(page)
  const listing = body.locator('figure.book-listing').filter({has:page.getByText('Listing 1. Print the value 7',{exact:true})})
  assert.equal(await listing.locator('figcaption code').textContent(),'7')
  assert.match(await listing.locator('pre code').textContent(),/\bmain\(\)/)
  await playground(page,link(body,'Open in playground Listing 1. Print the value 7'),url,
    'book-ownership-1',{source:/\bmain\(\)/,output:'7'},keyboard)
}

async function checkPage(browser,label,options,check) {
  const page = await browser.newPage(options)
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  if (options.offline) page.context().on('request',request=>{
    if (/^https?:/.test(request.url())) errors.push('Unexpected network request '+request.url())
  })
  page.on('response',response=>{
    const url = new URL(response.url())
    if (url.hostname==='127.0.0.1' && response.status()>=400) errors.push(`${response.status()} ${url.pathname}`)
  })
  try {
    await check(page)
    assert.deepEqual(errors,[],label)
    console.log('SITE_BOOK_OK '+label)
  } finally { await page.close() }
}

async function closeBrowseByKeyboard(page,toggle) {
  const overview = link(rail(page,'Browse docs'),'Overview')
  await page.keyboard.press('Tab')
  await overview.and(page.locator(':focus')).waitFor({timeout:5000})
  await page.keyboard.press('Escape')
  await overview.waitFor({state:'hidden'})
  assert(await toggle.evaluate(el=>document.activeElement===el),'Escape should return focus to Browse docs')
}

async function currentChapterInView(page,compact = false) {
  const toggle = summary(page,'Browse docs')
  if (compact) await toggle.press('Enter')
  await page.waitForFunction(isCompact=>{
    const anchor = document.querySelector('.book-group a[aria-current="page"]')
    if (!anchor || document.fonts.status !== 'loaded') return false
    const list = anchor.closest(isCompact ? '[role="navigation"]' : '.rail')
    const row = anchor.getBoundingClientRect()
    const top = list.getBoundingClientRect().top
    return row.height>0 && row.top>=top && row.bottom<=Math.min(innerHeight,top+list.clientHeight)
  },compact,{timeout:5000})
  assert.equal(await page.evaluate(()=>scrollY),0,'Opening Browse docs should not scroll the article')
  if (compact) {
    const title = article(page).getByRole('heading',{level:1})
    assert(await title.evaluate(el=>el.getBoundingClientRect().top<innerHeight),'Browse docs should leave the chapter title visible')
    await closeBrowseByKeyboard(page,toggle)
  }
}

async function hosted(browser,origin) {
  const index = origin+'/book/', ownership = index+'ownership/', compilation = index+'compilation/'
  await checkPage(browser,'hosted '+new URL(index).pathname,{viewport:{width:1366,height:650}},async page => {
    await page.goto(origin+'/docs/')
    const book = link(article(page),'The qq Book')
    assert.equal(await book.count(),1,'Docs should link to The qq Book')
    assert.equal(await article(page).locator('.folds + .book-overview:last-child .reference-links .link-list').count(),2,
      'The fixture has two parts. Use --edition QQ_CHECKOUT to test the site against a compiler checkout.')
    assert.equal(await chapterTree(page).evaluate(group=>group.matches(':last-child')),true)
    await follow(page,book,index)
    await heading(page,'The qq Book').waitFor()
    await currentChapterInView(page)
    await indexLinks(page,origin+'/play/')
    await follow(page,link(article(page),'Ownership'),ownership)
    await heading(page,'Ownership').waitFor()
    await diagram(page).waitFor()

    const browse = chapterTree(page)
    assert.equal(await link(browse,'The qq Book').evaluate(anchor=>anchor.href),index)
    assert.equal(await link(browse,'Ownership').getAttribute('aria-current'),'page')
    await currentChapterInView(page)
    const contents = rail(page,'On this page')
    await follow(page,link(contents,'Move a value'),ownership+'#move-a-value')
    await page.locator('#move-a-value:target').waitFor()
    for (const name of ['Main','Résumé']) {
      const section = link(contents,name)
      const url = new URL(await section.evaluate(anchor=>anchor.href))
      assert.equal(url.pathname,new URL(ownership).pathname)
      assert(url.hash,name+' needs a fragment link')
      await follow(page,section,url.href)
      await targetedHeading(page,name).waitFor()
    }

    const compile = link(browse,compilationTitle)
    const lines = await compile.locator('span').evaluate(number=>{
      const range = document.createRange()
      range.selectNodeContents(number)
      return range.getClientRects().length
    })
    assert.equal(lines,1,'Keep the chapter number together when its title wraps')
    await follow(page,compile,compilation)
    await heading(page,compilationTitle).waitFor()
    await follow(page,article(page).locator('a[rel="prev"]'),ownership)
    await follow(page,article(page).locator('a[rel="next"]'),compilation)
    await references(page,ownership,origin+'/reference/')
    await page.goBack()
    await page.waitForURL(ownership+'#move-a-value')
    await fixturePlayground(page,origin+'/play/')
  })
}

async function keyboard(browser,index,ownership,compilation,reference) {
  const offline = new URL(index).protocol==='file:'
  const label = offline ? 'offline keyboard' : 'hosted keyboard'
  await checkPage(browser,label,{...phone,offline},async page => {
    await page.goto(index)
    await indexLinks(page,reference ? file('play') : new URL('../play/',index).href)
    await follow(page,link(article(page),'Ownership'),ownership,true)
    await heading(page,'Ownership').waitFor()
    const image = diagram(page)
    await image.waitFor()
    const figure = image.locator('..')
    const scale = await image.evaluate(svg=>svg.getBoundingClientRect().width/svg.viewBox.baseVal.width)
    assert(scale >= 1,'Diagram labels should keep their authored size on a phone')
    assert(await figure.evaluate(el=>el.scrollWidth>el.clientWidth),'The wide diagram should scroll within the figure')
    assert.equal(await figure.getAttribute('tabindex'),'0')
    await figure.press('ArrowRight')
    await page.waitForFunction(()=>document.activeElement?.classList.contains('book-diagram') &&
      document.activeElement.scrollLeft>0)

    const table = article(page).getByRole('table')
    const columns = await table.locator('thead th').allTextContents()
    assert.deepEqual(columns,['Bits','Unsigned','Signed','Floating point'])
    const scroller = table.locator('..')
    assert(await table.evaluate(el=>{
      const head = el.tHead
      const horizontal = cells=>[...cells].map(cell=>Math.round(cell.getBoundingClientRect().left))
      const columns = horizontal(head.rows[0].cells)
      const row = horizontal(el.tBodies[0].rows[0].cells)
      return getComputedStyle(head).clipPath==='none' && new Set(columns).size===4 &&
        row.every((left,i)=>left===columns[i]) && el.parentElement.scrollWidth>el.parentElement.clientWidth
    }),'Book comparison column names should stay visible and aligned on a phone')
    await scroller.press('ArrowRight')
    await page.waitForFunction(()=>document.activeElement?.classList.contains('scroll-table') &&
      document.activeElement.scrollLeft>0)

    async function fitsViewport() {
      const fits = await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        [...document.querySelectorAll('.book-turn a')].every(link=>link.scrollWidth<=link.clientWidth))
      assert(fits,'Chapter navigation should fit a 375px viewport')
    }
    await fitsViewport()

    const browse = summary(page,'Browse docs'), contents = summary(page,'On this page')
    const next = link(chapterTree(page),compilationTitle)
    const move = link(rail(page,'On this page'),'Move a value')

    async function escape(toggle,target) {
      await target.waitFor({state:'hidden'})
      await toggle.press('Enter')
      await target.waitFor()
      await fitsViewport()
      await page.keyboard.press('Tab')
      assert.equal(await page.locator(':focus').evaluate(el => el.matches('a') && !!el.closest('details.rail')),true)
      await page.keyboard.press('Escape')
      await target.waitFor({state:'hidden'})
      assert.equal(await toggle.evaluate(el=>document.activeElement===el),true)
    }

    await escape(browse,next)
    await browse.press('Enter')
    await follow(page,next,compilation,true)
    await heading(page,compilationTitle).waitFor()
    await follow(page,article(page).locator('a[rel="prev"]'),ownership,true)
    await escape(contents,move)
    await contents.press('Enter')
    await follow(page,move,ownership+'#move-a-value',true)
    await page.locator('#move-a-value:target').waitFor()
    await move.waitFor({state:'hidden'})
    if (reference) {
      await follow(page,article(page).locator('a[rel="next"]'),compilation,true)
      await references(page,ownership,reference,true)
      await page.goBack()
      await page.waitForURL(ownership+'#move-a-value')
    }
    if (!offline) await page.goto(ownership)
    const address = page.url()
    const play = offline ? file('play') : new URL('../../play/',ownership).href
    const listing = article(page).locator('a.book-play')
    await listing.focus()
    const position = await page.evaluate(async () => {
      await document.fonts.ready
      return scrollY
    })
    await fixturePlayground(page,play,true)
    await page.goBack()
    await page.waitForURL(address)
    await listing.and(page.locator(':focus')).waitFor({timeout:5000})
    await page.waitForFunction(y=>scrollY===y,position,{timeout:5000})
    await page.keyboard.press('Tab')
    await link(article(page),'Supported targets').and(page.locator(':focus')).waitFor({timeout:5000})
  })
}

async function explicitIndex(browser,origin) {
  await checkPage(browser,'nested index with query',phone,async page => {
    const chapter = origin+'/book/ownership/index.html?source=contents'
    await page.goto(chapter)
    const started = await page.evaluate(()=>performance.timeOrigin)
    await summary(page,'On this page').press('Enter')
    const address = new URL('#résumé',chapter).href
    await follow(page,link(rail(page,'On this page'),'Résumé'),address,true)
    await targetedHeading(page,'Résumé').waitFor()
    assert.equal(await page.evaluate(()=>performance.timeOrigin),started)
  })
}

function readEdition(checkout,release) {
  assert(fs.existsSync(path.join(checkout,'ai.txt')),'Pass the compiler checkout used to build the site')
  const manifest = 'docs/book/SUMMARY.json'
  const revision = release ? requireReleaseCheckout(checkout,release) : null
  const file = path.join(checkout,manifest)
  const summary = release ? releaseFiles(checkout,release).read(manifest) :
    fs.existsSync(file) ? fs.readFileSync(file,'utf8') : null
  const parts = summary === null ? [] : JSON.parse(summary).parts
  const chapters = parts.flatMap(part=>part.chapters)
  const hosted = path.join(root,'public/book')
  const offline = fs.readdirSync(path.join(root,'out')).filter(name=>/^book(?:-[\w-]+)?\.html$/.test(name))
  assert.equal(fs.existsSync(hosted),Boolean(parts.length),'Hosted Book presence must match the compiler checkout')
  if (parts.length) {
    const routes = fs.readdirSync(hosted,{withFileTypes:true}).filter(entry=>entry.isDirectory()).map(entry=>entry.name)
    assert.deepEqual(routes.sort(),[...chapters].sort(),'Hosted chapter routes')
  }
  const expectedFiles = parts.length ? ['book.html',...chapters.map(slug=>'book-'+slug+'.html')] : []
  assert.deepEqual(offline.sort(),expectedFiles.sort(),'Offline chapter pages')
  function programs(area) {
    const asset = path.join(root,area,'book-programs.js')
    if (!fs.existsSync(asset)) return {}
    assert(parts.length,'A checkout without a Book must not publish Book programs')
    const text = fs.readFileSync(asset,'utf8').trimEnd()
    const start = 'Object.assign(programs,'
    assert(text.startsWith(start) && text.endsWith(')'),asset)
    return JSON.parse(text.slice(start.length,-1))
  }
  const examples = programs('public')
  assert.deepEqual(programs('out'),examples,'Hosted and offline Book programs')
  return {parts,chapters,examples,release,revision}
}

async function checkEdition(browser,edition,origin = '',project = false) {
  const {parts,chapters,examples,release,revision} = edition
  const url = slug => origin ? origin+'/'+slug+'/' : file(slug)
  const index = url('book')
  const route = slug => origin ? index+slug+'/' : file('book-'+slug)
  const width = project ? 360 : origin ? 1440 : 375
  const label = project ? 'project path' : origin ? 'domain root' : 'offline files'
  await checkPage(browser,'edition '+label,{viewport:{width,height:850},offline:!origin},async page => {
    const body = article(page)
    const targets = links => links.evaluateAll(anchors=>anchors.map(a=>a.href))
    async function checkEditionNote(filename) {
      if (!release) return
      const note = body.locator('.edition')
      assert.equal(await note.textContent(),`Edition ${release} · View Markdown`,filename)
      assert.equal(await note.getByRole('link',{name:'View Markdown'}).getAttribute('href'),
        `https://github.com/qq-core/qq/blob/${revision}/docs/book/${filename}.md`)
    }
    for (const name of ['docs','learn']) {
      await page.goto(url(name))
      const nav = page.locator('#navbar a')
      assert.deepEqual((await nav.allTextContents()).map(text=>text.trim()),['Learn','Docs','GitHub'],name)
      assert.deepEqual(await targets(nav),[url('learn'),url('docs'),'https://github.com/qq-core/qq'],name)
      if (name === 'learn') {
        assert(!(await targets(page.locator('a'))).some(link=>link === index || chapters.some(slug=>link === route(slug))),
          'Keep Book navigation out of Learn')
      }
    }
    await page.goto(url('docs'))
    const overview = body.locator('.book-overview')
    const browse = page.locator('.chapters .book-group')
    if (!parts.length) {
      assert.equal(await overview.count(),0,'Docs must omit the Book without a manifest')
      assert.equal(await browse.count(),0,'Browse docs must omit the Book without a manifest')
      return
    }
    assert.equal(await body.locator('.folds + .book-overview:last-child').count(),1,'Place The qq Book below Guides')
    assert(await browse.evaluate(group=>group.matches(':last-child')),'The Book must be the last group in Browse docs')
    assert.deepEqual(await overview.locator('h3').allTextContents(),
      parts.map(part=>`Part ${part.number} · ${part.title}`),'Book parts on Docs')
    const routes = chapters.map(route)
    assert.deepEqual(await targets(overview.locator('a')),[index,...routes],'Book links on Docs')
    assert.deepEqual(await targets(browse.locator('a')),[index,...routes],'Book links in Browse docs')
    if (width < 791) {
      const toggle = summary(page,'Browse docs')
      await browse.waitFor({state:'hidden'})
      await toggle.press('Enter')
      await browse.waitFor()
      assert(await heading(page,'Documentation').evaluate(el=>{
        const {top,bottom} = el.getBoundingClientRect()
        return scrollY===0 && top>=0 && bottom<=innerHeight
      }),'Opening Browse docs should keep the Documentation heading in view')
      await closeBrowseByKeyboard(page,toggle)
    }
    await follow(page,link(overview,'The qq Book'),index,true)
    await heading(page,'The qq Book').waitFor()
    await checkEditionNote('README')
    assert.deepEqual(await targets(body.locator('.book-list a')),routes,'Book chapter order')
    if (width >= 791) await currentChapterInView(page)
    await follow(page,body.locator('.book-list a').first(),routes[0],true)

    const seen = new Set()
    let ran = 0
    for (const [i,address] of routes.entries()) {
      await body.getByRole('heading',{level:1}).waitFor()
      await checkEditionNote(chapters[i])
      assert.equal(await browse.locator('a[aria-current="page"]').evaluate(a=>a.href),address,'Current Book chapter')
      if (width >= 791 || i === routes.length-1) await currentChapterInView(page,width < 791)
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Book overflow at '+address)
      const previous = body.locator('a[rel="prev"]')
      assert.deepEqual(await targets(previous),i ? [routes[i-1]] : [],'Previous chapter')
      for (const target of await body.locator('a.book-play').all()) {
        const link = new URL(await target.evaluate(a=>a.href))
        const key = link.searchParams.get('example')
        assert(Object.hasOwn(examples,key) && !seen.has(key),'Unexpected Book example '+key)
        assert.equal(link.href,url('play')+'?example='+key,key)
        const source = await target.evaluate(a=>a.previousElementSibling?.querySelector('code')?.textContent)
        assert.equal(source,examples[key].source,key+' listing')
        seen.add(key)
        // Run every listing at the domain root and smoke test the other layouts.
        if (!ran || (origin && !project)) {
          await playground(page,target,url('play'),key,examples[key],true)
          ran++
          await page.goBack()
          await page.waitForURL(address)
        }
      }
      const next = body.locator('a[rel="next"]')
      assert.deepEqual(await targets(next),routes[i+1] ? [routes[i+1]] : [],'Next chapter')
      if (routes[i+1]) await follow(page,next,routes[i+1],true)
    }
    if (routes.length > 1) await follow(page,body.locator('a[rel="prev"]'),routes.at(-2),true)
    await follow(page,body.locator('a.book-contents'),index,true)
    assert.deepEqual([...seen].sort(),Object.keys(examples).sort(),'Book examples linked from chapters')
    console.log(`${label} checked ${chapters.length} chapters and ran ${ran} listings`)
  })
}

async function serve(prefix,check) {
  const server = siteServer(root)
  if (prefix) server.prependListener('request',request=>{
    request.url = request.url.startsWith(prefix+'/') ? request.url.slice(prefix.length) : '/outside-project'
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  try { await check(`http://127.0.0.1:${server.address().port}${prefix}`) }
  finally { await new Promise(resolve=>server.close(resolve)) }
}

async function main() {
  let args = process.argv.slice(2), edition
  if (args[0] === '--edition') {
    const usage = 'Usage: node play/book.cjs --edition QQ_CHECKOUT [--release TAG] [PLAYWRIGHT] [chromium|firefox|webkit] [BROWSER]'
    const checkout = args[1]
    assert(checkout,usage)
    args = args.slice(2)
    const release = args[0] === '--release' ? args.splice(0,2)[1] : null
    assert(release === null || /^v\d+\.\d+\.\d+$/.test(release),usage)
    edition = readEdition(checkout,release)
  }
  const [playwrightPath = 'playwright',engine = 'chromium',executablePath] = args
  const playwright = require(playwrightPath)
  assert(['chromium','firefox','webkit'].includes(engine),'Choose chromium, firefox or webkit')
  const browser = await playwright[engine].launch(executablePath ? {executablePath} : {})
  try {
    console.log('Browser '+engine+' '+browser.version())
    if (edition) {
      await serve('',origin=>checkEdition(browser,edition,origin))
      await serve('/project',origin=>checkEdition(browser,edition,origin,true))
      await checkEdition(browser,edition)
      return
    }
    await serve('',async origin => {
      await hosted(browser,origin)
      await keyboard(browser,origin+'/book/',origin+'/book/ownership/',origin+'/book/compilation/')
    })
    await serve('/project',async origin => {
      await hosted(browser,origin)
      await explicitIndex(browser,origin)
    })
    await keyboard(browser,file('book'),file('book-ownership'),file('book-compilation'),file('reference'))
  } finally { await browser.close() }
}

if (require.main === module) main().catch(error=>{console.error(error);process.exitCode=1})
