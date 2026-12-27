const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const siteServer = require('./site_server.cjs')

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
  await follow(page,link(article(page),'Supported targets'),reference+'#compilers--targets',keyboard)
  await page.locator('#compilers--targets:target').waitFor()
}

async function playground(page,url,keyboard = false) {
  const example = 'book-ownership-1'
  await follow(page,link(article(page),'Open in playground'),url+'?example='+example,keyboard)
  assert.equal(await page.locator('#programName').textContent(),example+'.qq')
  assert.match(await page.getByRole('textbox',{name:'qq source'}).inputValue(),/\bmain\(\)/)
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
  assert.equal((await page.getByRole('region',{name:'Output',exact:true}).textContent()).trim(),'7')
}

async function checkPage(browser,label,options,check) {
  const page = await browser.newPage(options)
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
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

async function currentChapterInView(page) {
  const current = chapterTree(page).locator('a[aria-current="page"]')
  const {contained,scroll} = await current.evaluate(async anchor=>{
    await document.fonts.ready
    const row = anchor.getBoundingClientRect()
    const rail = anchor.closest('.rail')
    const top = rail.getBoundingClientRect().top
    return {contained:row.top>=top && row.bottom<=Math.min(innerHeight,top+rail.clientHeight),scroll:scrollY}
  })
  assert(contained,'The current Book page should be visible in Browse docs')
  assert.equal(scroll,0,'Opening a Book page should leave the article at the top')
}

async function hosted(browser,origin) {
  const index = origin+'/book/', ownership = index+'ownership/', compilation = index+'compilation/'
  await checkPage(browser,'hosted '+new URL(index).pathname,{viewport:{width:1366,height:650}},async page => {
    await page.goto(origin+'/docs/')
    const book = link(article(page),'The qq Book')
    assert.equal(await book.count(),1,'Docs should link to The qq Book')
    assert.equal(await article(page).locator('.folds + .book-overview:last-child .reference-links .link-list').count(),2)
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
    await playground(page,origin+'/play/')
  })
}

async function keyboard(browser,index,ownership,compilation,reference) {
  const label = new URL(index).protocol==='file:' ? 'offline keyboard' : 'hosted keyboard'
  await checkPage(browser,label,phone,async page => {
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
      await playground(page,file('play'),true)
    }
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
  const playwright = require(process.argv[2] || 'playwright')
  const engine = process.argv[3] || 'chromium'
  assert(['chromium','firefox'].includes(engine),'Choose chromium or firefox')
  const executablePath = process.argv[4]
  const browser = await playwright[engine].launch(executablePath ? {executablePath} : {})
  try {
    console.log('Browser '+engine+' '+browser.version())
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
