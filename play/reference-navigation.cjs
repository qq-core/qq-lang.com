const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

const sections = ['core-design-principles','types','declarations','statements--expressions',
  'builtins--runtime','ecosystem--package-manager','trusted-base--threat-model','compilers--targets']

// A link can have a bounding box even when the index clips it.
async function visibleLink(page,selector) {
  await page.waitForFunction(selector => {
    const link = document.querySelector(selector)
    if (!link) return false
    const {left,width,top,bottom} = link.getBoundingClientRect()
    return [top+2,bottom-2].every(y => link.contains(document.elementFromPoint(left+width/2,y)))
  },selector,{timeout:5000})
}

async function checkTopics(page,article,url,docs) {
  const chapters = await article.locator('h2[id],h3[id]').evaluateAll(headings=>{
    const rows = []
    for (const h of headings) {
      if (h.tagName==='H2') rows.push([h.id])
      else rows.at(-1).push(h.id)
    }
    return rows.filter(row=>row.length>=3)
  })
  const lists = await article.locator('.topics').evaluateAll(nodes=>nodes.map(node=>[
    node.previousElementSibling.id,...Array.from(node.querySelectorAll('a'),a=>a.hash.slice(1))
  ]))
  assert.deepEqual(lists,chapters,'Topic links belong to their chapter in reading order')
  if (!chapters.length) return

  const longest = chapters.sort((a,b)=>b.length-a.length)[0]
  await page.goto(url+'#'+longest[0])
  const topics = article.locator('h2:target + .topics')
  await topics.locator('summary').press('Enter')
  // Leaving before hashchange can lose the open list and shift the saved viewport.
  await page.evaluate(()=>addEventListener('popstate',()=>{
    window.savedTopics = history.state?.openSections
  },{once:true}))
  await topics.getByRole('link').last().press('Enter')
  const target = url+'#'+longest.at(-1)
  await page.waitForURL(target)
  assert.deepEqual(await page.evaluate(()=>window.savedTopics),['topics-'+longest[0]],'Save the list with the new heading')
  await visibleLink(page,'article h3:target')
  await page.goto(docs)
  await page.goBack()
  await page.waitForURL(target)
  assert(await article.locator('details[open] > #topics-'+longest[0]).count(),'Lost the open topic list on Back')
  await visibleLink(page,'article h3:target')
}

async function checkDiagnostic(page,article,reference) {
  const from = page.url()
  const link = 'article code a[aria-label="E130 in the language reference"]'
  assert(await page.locator(link).count(),'Link the borrow error in the text to its explanation')
  const definitions = 'table, pre, #diagnostic-code-permanence-stable-v07 + p + ul'
  assert.equal(await article.locator(definitions).locator('code a[href*="#E"]').count(),0)
  await page.evaluate(()=>document.fonts.ready.then(()=>true))
  const source = page.locator(link).last()
  await source.focus()
  await visibleLink(page,link+':focus')
  await page.keyboard.press('Enter')
  await page.waitForURL(reference+'#E130')
  await visibleLink(page,'article td code#E130:target:focus')
  for (const revisit of [false,true]) {
    if (revisit) {
      await page.goForward()
      await page.waitForURL(reference+'#E130')
    }
    await page.goBack()
    await page.waitForURL(from)
    await visibleLink(page,link+':focus')
    assert(await source.evaluate(a=>a===document.activeElement),'Return to the same occurrence')
  }
}

async function checkExample(page,article,url) {
  for (const [topic,id] of [
    ['ownership-and-cleanup','moved-buffer'],['borrowed-views-and-calls','returned-view'],
    ['moving-and-sharing-values-across-threads','sent-view'],['memory-access-and-trust','trusted-print'],
    ['diagnostics','live-view'],['scoped-cleanup-and-operators','deferred-view']
  ]) {
    await page.goto(url('reference')+'#'+topic)
    await article.locator(`h3:target + p a[href$="#${id}"]`).press('Enter')
    await page.waitForURL(url('guide')+'#'+id)
    const {source,error,repair} = require('../src/ownership-guide.cjs').changes[id]
      ?? require('../src/language-guide.cjs').challenges[id]
    const exercise = article.locator('details[open]:has(> summary:target)')
    await exercise.getByText(error,{exact:true}).waitFor()
    assert.deepEqual(await exercise.locator('pre code').allTextContents(),[source,repair])
  }

  const rule = url('reference')+'#generics-and-compile-time-reflection'
  await page.goto(rule)
  const example = 'article h3:target + p a[href$="#generic-functions"]'
  await page.locator(example).press('Enter')
  await page.waitForURL(url('guide')+'#generic-functions')
  const code = article.locator('h3:target ~ figure.listing pre code').first()
  assert.equal(await code.textContent(),require('../src/language-guide.cjs').examples.first)
  // Reading on from the generic example should leave Generics as soon as parsing starts.
  for (const [id,label] of [
    ['generic-functions','Generics'],['read-a-log','Typed errors'],['test-an-error','Typed errors'],
    ['concurrency-and-send-sync','Concurrency'],['wake-a-poller','Concurrency']
  ]) {
    await article.locator('#'+id).evaluate(heading=>heading.scrollIntoView())
    await page.waitForFunction(label=>{
      const links = document.querySelectorAll('.contents a[aria-current="location"]')
      return links.length===1 && links[0].textContent===label
    },label)
  }
  await page.goBack()
  await page.waitForURL(rule)
  await page.locator(example+':focus').waitFor()
  await visibleLink(page,'article h3:target')
}

async function checkSource(examples) {
  await examples.first().waitFor()
  const problems = await examples.evaluateAll(async blocks=>{
    await document.fonts.ready
    const selection = getSelection()
    const range = document.createRange()
    function splitName(code) {
      const nodes = document.createTreeWalker(code,NodeFilter.SHOW_TEXT)
      while (nodes.nextNode()) {
        const node = nodes.currentNode
        for (const word of node.data.matchAll(/--[\w-]*|\w{2,}/g)) {
          range.setStart(node,word.index)
          range.setEnd(node,word.index+word[0].length)
          if (range.getClientRects().length>1) return true
        }
      }
      return false
    }
    return blocks.filter(code=>{
      const box = code.closest('pre,p,li')
      selection.selectAllChildren(code)
      const text = selection.toString()
      selection.removeAllRanges()
      return !box.clientWidth || box.scrollWidth>box.clientWidth || text!==code.textContent || splitName(code)
    }).map(code=>code.textContent)
  })
  assert.deepEqual(problems,[],'Keep names and flags on one line and preserve the selected source')
}

async function checkPunctuation(article) {
  const endings = await article.locator('li code').evaluateAll(items=>{
    const range = document.createRange()
    function character(node,index) {
      range.setStart(node,index)
      range.setEnd(node,index+1)
      return range.getBoundingClientRect()
    }
    return items.filter(code=>code.textContent.endsWith('}') && code.nextSibling?.data?.startsWith('.')).map(code=>{
      return character(code.lastChild,code.lastChild.length-1).bottom>character(code.nextSibling,0).top
    })
  })
  assert(endings.length && endings.every(Boolean),'Keep the period with the closing brace of a JSON object')
}

async function backToChapters(browser, origin) {
  const page = await browser.newPage({viewport:{width:320,height:480}})
  try {
    const guide = origin+'/guide/'
    const link = '.chapters a[href$="reference/"]'
    await page.goto(guide)
    const first = '.contents a[href$="#write-and-test-a-program"]'
    await page.locator('.contents summary').press('Enter')
    await page.locator(first).press('Enter')
    await page.waitForURL(guide+'#write-and-test-a-program')
    await page.locator('.chapters summary').press('Enter')
    await page.locator(link).focus()
    await visibleLink(page,link)
    await page.keyboard.press('Enter')
    await page.waitForURL(origin+'/reference/')
    // Browse docs has its own scroll position. The same offset can hide the link in landscape.
    await page.setViewportSize({width:560,height:375})
    await page.goBack()
    await page.waitForURL(guide+'#write-and-test-a-program')
    await visibleLink(page,link)
    // Return to the menu that was open on each entry, even after a new document loads.
    await page.goBack()
    await page.waitForURL(guide)
    await visibleLink(page,first)
    await page.goForward()
    await visibleLink(page,link)
    // A tablet can show both indexes. On a phone, return to the one the reader followed.
    await page.setViewportSize({width:820,height:480})
    await page.goto(guide)
    await page.locator('.contents summary').press('Enter')
    await page.locator(link).press('Enter')
    await page.waitForURL(origin+'/reference/')
    await page.setViewportSize({width:560,height:480})
    await page.goBack()
    await visibleLink(page,link)
  } finally { await page.close() }
}

async function backToIndex(browser, reference) {
  const page = await browser.newPage({viewport:{width:820,height:420}})
  try {
    await page.goto(reference)
    const index = page.locator('.contents')
    await index.locator('summary').press('Enter')
    const last = '.contents a[href$="#compilers--targets"]'
    await index.getByRole('link',{name:'Compilers and targets',exact:true}).focus()
    await visibleLink(page,last)
    await page.keyboard.press('Enter')
    await visibleLink(page,'#compilers--targets:target')
    await page.goBack()
    await page.waitForURL(reference)
    await visibleLink(page,last)
    await page.goForward()
    await visibleLink(page,'#compilers--targets:target')
    await page.locator('article a[href$="#counter"]').press('Enter')
    await page.locator('#counter:target').waitFor()
    await delayIndexes(page)
    await page.goBack()
    await page.waitForURL(reference+'#compilers--targets')
    assert(await index.evaluate(node=>node.open),'Back lost the open contents list before the script arrived')
    await page.addScriptTag({url:new URL('/docs.js',reference).href})
    await page.goBack()
    await page.waitForURL(reference)
    await visibleLink(page,last)
  } finally { await page.close() }
}

function delayIndexes(page) {
  // Firefox can retry an interrupted script. Serve an empty one until the test loads it.
  return page.route(/\/docs\.js\b/,route=>route.fulfill({contentType:'application/javascript',body:''}),{times:1})
}

async function earlyMenu(browser,origin) {
  const page = await browser.newPage({viewport:{width:375,height:720}})
  try {
    await delayIndexes(page)
    await page.goto(origin+'/reference/')
    const title = page.getByRole('heading',{level:1})
    assert((await title.boundingBox()).y<720,'The menus pushed the article off screen')
    await page.locator('.contents summary').press('Enter')
    await page.locator('.chapters summary').press('Enter')
    assert.equal(await page.locator('.rail[open]').count(),1,'Switching menus left both open')
    await page.keyboard.press('Tab')
    await visibleLink(page,'.chapters a:focus')
    await page.addScriptTag({url:origin+'/docs.js'})
    await visibleLink(page,'.chapters a:focus')
    await page.keyboard.press('Escape')
    assert(await page.locator('.chapters summary:focus').isVisible())
    // The first click after widening must still land on the link.
    await page.keyboard.press('Enter')
    await page.setViewportSize({width:1280,height:720})
    await page.locator('.contents[open]').waitFor()
    const first = page.locator('.chapters a').first()
    const href = await first.evaluate(link=>link.href)
    await first.click()
    assert.equal(page.url(),href)
  } finally { await page.close() }
}

async function delayFont(page) {
  let release
  const pending = new Promise(resolve => { release = resolve })
  await page.route(/\.woff2\b/,async route => { await pending; await route.continue() })
  return release
}

function position(target, fonts=false) {
  return target.evaluate(async (node,wait) => {
    if (wait) await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return {top:node.getBoundingClientRect().top,y:scrollY}
  },fonts)
}

function placeHeading(target, distance=0) {
  return target.evaluate((node,y) => {
    node.scrollIntoView()
    // Stop the browser from following the fragment through another layout.
    scrollBy(0,8)
    scrollBy(0,y-8)
  },distance)
}

async function reloadHeading(browser,origin) {
  const page = await browser.newPage({viewport:{width:1280,height:720}})
  let release = () => {}
  try {
    const target = page.locator('article :target')
    await page.goto(origin+'/reference/#compilers--targets')
    await position(target,true)
    await target.evaluate(node => node.scrollIntoView())
    const start = await position(target)
    // Replay the offset the browser first chose while the font was loading.
    await page.addInitScript(() => addEventListener('load',() => {
      document.fonts.ready.then(() => requestAnimationFrame(() => scrollTo(0,window.firstY)))
    }))
    for (const moved of [false,true]) {
      release = await delayFont(page)
      await page.reload({waitUntil:'domcontentloaded'})
      await page.addStyleTag({content:'html{overflow-anchor:none}'})
      await placeHeading(target)
      const early = await position(target)
      const loading = await page.evaluate(() => {
        window.firstY = scrollY
        return document.fonts.status
      })
      assert.equal(loading,'loading')
      assert(Math.abs(early.top-start.top)<=1,'The browser missed the heading before the font loaded')
      assert.notEqual(early.y,start.y)
      release()
      await page.waitForLoadState()
      const end = await position(target,true)
      if (moved) assert.equal(end.y,early.y,'Reload lost a deliberate scroll')
      else assert(Math.abs(end.top-start.top)<=1,'Reload lost the linked heading')
      // The same offset can be a deliberate choice in the previous document.
      if (!moved) {
        await page.evaluate(y => scrollTo(0,y),early.y)
        assert.equal((await position(target)).y,early.y)
      }
    }
  } finally { release(); await page.close() }
}

async function lateIndex(browser, origin, distance, topics=false) {
  const lateFont = topics || !distance
  const page = await browser.newPage({viewport:{width:lateFont ? 320 : 790,height:720}})
  let release = () => {}
  try {
    // Run the script after the first scroll. Some browsers wait for the
    // request to finish before following the fragment.
    await delayIndexes(page)
    if (lateFont) release = await delayFont(page)
    const fragment = (topics ? 'topics-' : '')+'compilers--targets'
    await page.goto(origin+'/reference/#'+fragment,{waitUntil:lateFont ? 'domcontentloaded' : 'load'})
    await page.addStyleTag({content:'html{overflow-anchor:none}'})
    const target = page.locator('article :target')
    assert.equal(await page.locator('.rail[open]').count(),0)
    if (!lateFont) await position(target,true)
    await placeHeading(target,topics ? 0 : distance)
    let before = await position(target)
    await page.addScriptTag({url:origin+'/docs.js'})
    assert.equal(await page.locator('.rail[open]').count(),0)
    if (topics && distance) {
      // Opening the list needn't scroll. The reader's next scroll still counts.
      const opened = await position(target)
      await page.evaluate(y => scrollBy(0,y),distance)
      before = await position(target)
      assert(Math.abs(before.y-opened.y-distance)<=1)
    }
    if (lateFont) assert.equal(await page.evaluate(() => document.fonts.status),'loading')
    release()
    await page.waitForLoadState()
    const after = await position(target,true)
    if (!distance) await visibleLink(page,'article h2:target, article details[open] > summary:target')
    else if (topics) assert.equal(after.y,before.y,'Loading the font moved the reader')
    else assert(Math.abs(after.top-before.top)<=1,'Loading the indexes moved the reader')
  } finally {
    release()
    await page.close()
  }
}

module.exports = async (browser, origin, root=path.resolve(__dirname,'..')) => {
  await reloadHeading(browser,origin)
  await earlyMenu(browser,origin)
  await backToChapters(browser,origin)
  await backToIndex(browser,origin+'/reference/')
  for (const distance of [0,180,-815]) await lateIndex(browser,origin,distance)
  for (const distance of [0,-333]) await lateIndex(browser,origin,distance,true)
  const offline = pathToFileURL(path.join(root,'out','docs.html'))
  for (const [local,width] of [[false,1280],[true,320]]) {
    const url = slug => local ? new URL(slug+'.html',offline).href : origin+'/'+slug+'/'
    const reference = url('reference')
    const page = await browser.newPage({viewport:{width,height:800}})
    try {
      const article = page.getByRole('article')
      await page.goto(url('docs'))
      const language = article.getByRole('link',{name:'Language reference',exact:true})
      await language.press('Enter')
      await page.waitForURL(reference)
      await page.goBack()
      await page.waitForURL(url('docs'))
      await language.and(page.locator(':focus')).waitFor()
      await article.getByRole('link',{name:'Supported targets',exact:true}).press('Enter')
      await page.waitForURL(reference+'#compilers--targets')
      await article.locator('#compilers--targets:target').waitFor()
      if (width===1280) {
        await page.setViewportSize({width,height:360})
        await visibleLink(page,'.chapters a[aria-current]')
        await visibleLink(page,'.contents a[aria-current][href$="#compilers--targets"]')
        const heading = await article.locator('#compilers--targets').boundingBox()
        assert(heading.y>=0 && heading.y+heading.height<=360,'Scrolling the indexes moved the article')
        for (const index of ['.contents','.chapters']) {
          await article.locator('#compilers--targets').scrollIntoViewIfNeeded()
          await page.locator(index+' a').nth(-2).focus()
          await page.keyboard.press('Tab')
          await visibleLink(page,index+' a:focus')
          await page.setViewportSize({width:375,height:360})
          await visibleLink(page,index+'[open] a:focus')
          await page.keyboard.press('Escape')
          await visibleLink(page,index+':not([open]) summary:focus')
          await page.setViewportSize({width,height:360})
        }
      } else {
        const large = await page.addStyleTag({content:'.rail summary{font-size:28px}'})
        const arrow = page.locator('.chapters summary svg')
        await arrow.scrollIntoViewIfNeeded()
        const {x,y,width:w,height:h} = await arrow.boundingBox()
        await page.mouse.click(x+w/2,y+h/2)
        assert(await page.locator('.chapters[open]').count(),'The Browse docs arrow must open its own menu at large text sizes')
        await page.keyboard.press('Tab')
        await visibleLink(page,'.chapters a:focus')
        await page.keyboard.press('Escape')
        await large.evaluate(style=>style.remove())
      }
      const errors = await article.locator('#typed-errors-and-effects').count() ? '#typed-errors-and-effects' : '#declarations'
      await article.getByRole('link',{name:'typed errors and effects',exact:true}).press('Enter')
      await page.waitForURL(reference+errors)
      await article.locator(errors+':target').waitFor()
      const shortcuts = [['typed-errors-and-effects','Errors and effects'],['interfaces-and-contracts','Interfaces'],
        ['ownership-and-cleanup','Ownership'],['borrowed-views-and-calls','Borrowed views'],
        ['moving-and-sharing-values-across-threads','Send and Sync'],['memory-access-and-trust','Memory and trust'],
        ['diagnostics','Diagnostics'],['command-forms','Command forms']
      ]
      const outline = ['h2[id]',...shortcuts.map(([id])=>'h3#'+id)].join(',')
      const headings = await article.locator(outline).evaluateAll(nodes=>nodes.map(node=>node.id))
      assert.deepEqual(headings.filter(id=>sections.includes(id)),sections,'Reference section order')
      const rail = page.locator('details.contents')
      if (await rail.getAttribute('open')===null) await rail.locator('summary').press('Enter')
      const contents = rail.getByRole('navigation',{name:'On this page'})
      const topics = contents.getByRole('link')
      assert.equal(await topics.count(),headings.length)
      const groups = await contents.locator('section').evaluateAll(nodes=>nodes.map(n=>[
        n.querySelector('h2').textContent,...Array.from(n.querySelectorAll('a'),a=>a.hash.slice(1))
      ]))
      const runtime = headings.indexOf('builtins--runtime')
      assert.deepEqual(groups,[['Language',...headings.slice(0,runtime)],
        ['Runtime and tools',...headings.slice(runtime)]],'The contents follow the article in each group')
      for (const [id,label] of shortcuts) {
        if (!headings.includes(id)) continue
        await contents.getByRole('link',{name:label,exact:true}).press('Enter')
        await page.waitForURL(reference+'#'+id)
        await visibleLink(page,'article h3:target')
        await contents.locator(`a[aria-current="location"][href$="#${id}"]`).waitFor()
      }
      await contents.getByRole('link',{name:'Design principles',exact:true}).press('Enter')
      await page.waitForURL(reference+'#core-design-principles')
      await article.locator('#core-design-principles:target').waitFor()
      if (width===1280) {
        await page.setViewportSize({width,height:480})
        await topics.nth(-2).focus()
        await page.keyboard.press('Tab')
        await visibleLink(page,'.contents a:focus[href$="#compilers--targets"]')
        await page.setViewportSize({width,height:800})
        await contents.getByRole('link',{name:'Compilers and targets',exact:true}).focus()
        await page.setViewportSize({width,height:360})
        await visibleLink(page,'.contents a:focus[href$="#compilers--targets"]')
        await page.goto(origin+'/benchmarks/')
        await visibleLink(page,'.chapters a[aria-current]')
        assert.equal(await page.evaluate(()=>scrollY),0,'Opening a chapter scrolled the page')
      }
      await page.goto(reference)
      await checkDiagnostic(page,article,reference)
      await checkSource(article.locator('pre code'))
      await checkSource(article.locator('li code').filter({hasText:/^qq (?:check\|c|fmt) \[/}))
      const subsections = await article.locator('h3[id]').evaluateAll(nodes=>nodes.map(node=>node.id))
      if (subsections.includes('generics-and-compile-time-reflection')) await checkExample(page,article,url)
      await checkTopics(page,article,reference,url('docs'))
      await article.getByRole('link',{name:'counter example',exact:true}).press('Enter')
      await page.waitForURL(url('examples')+'#*')
      assert.equal(page.url(),url('examples')+'#counter')
      await article.locator('details[open]:has(> #counter:target:focus) a[href$="/web_counter.qq"]').waitFor()
      const setup = article.locator('#local + p')
      const preview = fs.existsSync(path.join(root,'out','.preview'))
      if (preview) {
        assert.equal(await setup.locator('a[href$="#build-and-test"]').count(),1)
      } else {
        const version = await page.locator('.release > code').textContent()
        assert.equal(await setup.locator('a').first().evaluate(a=>a.href),url('install'))
        assert.equal(await setup.locator('a').last().getAttribute('href'),'https://github.com/qq-core/qq/releases/tag/'+version)
        for (const app of ['data','rg']) {
          const check = article.locator('pre').filter({hasText:'bench/apps/'+app+'/run.py check'})
          assert.match(await check.textContent(),/ --qq "\$\(command -v qq\)"$/)
        }
      }
      await page.goto(url('stability'))
      await checkDiagnostic(page,article,reference)
      await page.evaluate(()=>document.fonts.ready.then(()=>true))
      await checkPunctuation(article)
      await checkTopics(page,article,url('stability'),url('docs'))
      const tests = article.locator('.topics a').filter({hasText:'qq test / qq t / qq d'})
      const target = await article.locator('h3').filter({hasText:'qq test --json'}).getAttribute('id')
      assert.equal(await tests.evaluate(a=>a.hash),'#'+target)
      await checkSource(article.locator('pre code.language-sh'))
      for (const [name,topic,chapter] of [
        ['progress example','function-pointers-and-closures','types'],
        ['dependency permissions','native-inputs-and-dependency-permissions','ecosystem--package-manager']
      ]) {
        const link = article.getByRole('link',{name,exact:true})
        assert.equal(await link.evaluate(a=>a.href),reference+'#'+(subsections.includes(topic) ? topic : chapter))
      }
      await page.goto(url('benchmarks')+'#method')
      await checkSource(article.locator('details[open]:has(> #method) pre code'))
      await page.goto(url('editor')+'#extension-test')
      await checkSource(article.locator('details[open]:has(> #extension-test) pre code'))
      await checkSource(article.locator('p code').filter({hasText:'~/.local/share/zed/extensions/installed/qq'}))
    } finally { await page.close() }
  }
  console.log('Reference headings and contents links follow reading order online and offline.')
}
