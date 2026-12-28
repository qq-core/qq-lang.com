const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const serve = require('./site_server.cjs')
const {samples,changes} = require('../src/ownership-guide.cjs')
const {examples,sizeChange} = require('../src/language-guide.cjs')

const root = path.resolve(process.env.QQ_SITE_ROOT || path.join(__dirname,'..'))
const file = name=>pathToFileURL(path.join(root,'out',name+'.html')).href

async function inspect(browser,origin) {
  const guide = origin ? origin+'/guide/' : file('guide')
  const page = await browser.newPage({
    viewport:{width:origin ? 1280 : 320,height:800},colorScheme:origin ? 'light' : 'dark'
  })
  const article = page.getByRole('article')
  const section = article.getByRole('region',{name:'Ownership and effects',exact:true})
  try {
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})
    })
    await page.goto(origin ? origin+'/docs/' : file('docs'))
    const guideLink = article.getByRole('link',{name:'Language guide',exact:true})
    assert.equal(await guideLink.count(),1,'Docs links to the language guide by name')
    if (!origin) await page.locator('details.chapters > summary').press('Enter')
    const guides = page.getByRole('navigation',{name:'Browse docs'}).locator('section').filter({
      has:page.getByRole('heading',{name:'Guides',exact:true})
    })
    assert.equal(await guides.getByRole('link',{name:'Language guide',exact:true}).count(),1)
    await Promise.all([page.waitForURL(guide),guideLink.press('Enter')])
    await article.getByRole('heading',{name:'Language guide',level:1}).waitFor()
    assert.equal(await page.title(),'Language guide · qq')
    await page.goBack()
    const start = article.getByRole('link',{name:'Ownership and effects',exact:true})
    await Promise.all([page.waitForURL(guide+'#ownership-and-effects'),start.press('Enter')])
    await section.locator('#ownership-and-effects:target').waitFor()
    const listing = article.locator('figure')
    const sources = await listing.locator('pre code').allTextContents()
    assert.deepEqual(sources.slice(1),[...Object.values(examples),...Object.values(samples)])
    for (const [i,caption] of (await listing.locator('figcaption').allTextContents()).entries()) {
      assert(caption.startsWith('Listing '+(i+1)+'. '),caption)
    }
    assert.equal(await listing.locator('figcaption').count(),sources.length)
    const topics = section.getByRole('navigation').getByRole('link')
    assert.equal(await topics.count(),Object.keys(samples).length)
    for (const topic of await topics.all()) {
      const name = await topic.textContent()
      await topic.press('Enter')
      await section.getByRole('heading',{name,exact:true}).and(page.locator(':target')).waitFor()
    }
    for (const [id,{source,error}] of Object.entries({[sizeChange.id]:sizeChange,...changes})) {
      const question = article.locator('details#'+id)
      assert.equal(await question.count(),1,'Missing or duplicate exercise '+id)
      await question.locator('summary').press('Enter')
      await question.getByText(error,{exact:true}).waitFor()
      await question.getByRole('button',{name:'Copy code'}).press('Enter')
      await page.waitForFunction(code=>window.copied===code,source)
    }
    const cells = article.getByRole('table').getByRole('rowheader')
    assert(await cells.count()>0)
    const fits = await article.evaluate(body=>document.documentElement.scrollWidth<=innerWidth &&
      [...body.querySelectorAll('.scroll-table')].every(table=>table.scrollWidth<=table.clientWidth))
    assert(fits,'Guide text and tables should fit the viewport')
    console.log(guide+' passed listings, topic links, compiler messages, copying and layout')
  } finally { await page.close() }
}

async function main() {
  const [playwright,engine='chromium'] = process.argv.slice(2)
  const browser = await require(playwright || 'playwright')[engine].launch()
  const server = serve(root)
  try {
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
    await inspect(browser,'http://127.0.0.1:'+server.address().port)
    await inspect(browser,null)
  } finally {
    await browser.close()
    if (server.listening) await new Promise(resolve=>server.close(resolve))
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
