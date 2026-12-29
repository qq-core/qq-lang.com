const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const playgroundHistory = require('./playground_history.cjs')

async function skip(page) {
  const url = page.url()
  await page.locator('.skip').focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.locator(':focus').getAttribute('id'),'main')
  assert.equal(page.url(),url)
}

async function homeTabs(page,file) {
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.setViewportSize({width:851,height:641})
  await page.goto(file.href+'#how')
  const visible = repeat => page.locator('#memory').evaluate(async (heading,repeat)=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    if (repeat) document.querySelector('#how').scrollIntoView()
    const {top,bottom} = heading.getBoundingClientRect()
    return top>=document.querySelector('.nav').getBoundingClientRect().bottom-.5 && bottom<=innerHeight
  },repeat)
  assert(await visible(false),'The sticky header should leave the linked heading visible')
  await page.addStyleTag({content:`
    .nav .wrap{min-height:130px}
    .switch button,.switch #sample,.switch .match,.switch .match button{font-size:24px}
    @media(max-height:256px){.switch .sections button,.switch #sample{font-size:40px}}
  `})
  assert(await visible(true),'Reopening the link should account for a taller header')
  for (const [width,height] of [[320,320],[320,256],[568,320],[768,900],[1280,320]]) {
    await page.setViewportSize({width,height})
    for (const view of ['try','game','speed']) {
      if (view==='try') await page.locator('#tab-try').press('Enter')
      if (view==='game') {
        await page.keyboard.press('End')
        await page.locator('#shift:not([aria-busy])').waitFor()
      }
      if (view==='speed') await page.keyboard.press('Home')
      const fits = await page.locator('.switch').evaluate((bar,view)=>{
        const items = [...bar.querySelectorAll('button,#sample,.match span')].filter(el=>el.offsetWidth)
        const boxes = items.map(el=>el.getBoundingClientRect())
        const {left,right} = bar.getBoundingClientRect()
        const tab = bar.querySelector('[aria-selected=true]')
        const {top,bottom} = tab.getBoundingClientRect()
        const nav = document.querySelector('.nav')
        const edge = getComputedStyle(nav).position==='sticky' ? nav.getBoundingClientRect().bottom : 0
        const size = innerHeight===256 ? '40px' : '24px'
        return tab===document.activeElement && tab.id==='tab-'+view && top>=edge+5.5 && bottom<=innerHeight-5.5 &&
          bar.scrollWidth<=bar.clientWidth+1 && getComputedStyle(tab).fontSize===size &&
          (view!=='try' || getComputedStyle(bar.querySelector('#sample')).fontSize===size) &&
          boxes.length===({try:5,game:4,speed:8})[view] && boxes.every((r,i)=>r.width && r.height &&
            items[i].scrollWidth<=items[i].clientWidth+1 && r.left>=left-.5 && r.right<=right+.5 &&
            boxes.slice(0,i).every(b=>b.right<=r.left || r.right<=b.left || b.bottom<=r.top || r.bottom<=b.top))
      },view)
      assert(fits,view+' controls should fit without overlap at '+width+'px by '+height+'px with larger text')
      if (view==='try') {
        if (width===768) {
          await page.locator('.codearea #reset').focus()
          await page.locator('#sample').evaluate(picker=>{
            scrollBy(0,picker.getBoundingClientRect().top-document.querySelector('.nav').getBoundingClientRect().bottom+12)
          })
        }
        for (const id of ['sample','tab-try']) {
          await page.keyboard.press(width===768 || id==='tab-try' ? 'Shift+Tab' : 'Tab')
          const clear = await page.locator('#'+id).evaluate(control=>{
            const {top,bottom} = control.getBoundingClientRect()
            const nav = document.querySelector('.nav')
            const edge = getComputedStyle(nav).position==='sticky' ? nav.getBoundingClientRect().bottom : 0
            return control.matches(':focus-visible') && top>=edge+5.5 && bottom<=innerHeight-5.5
          })
          assert(clear,id+' needs room for its focus outline')
        }
      }
    }
  }
}

async function mobileMenu(browser, origin) {
  const offline = pathToFileURL(path.join(__dirname,'..','out','editor.html')).href
  const editor = origin+'/editor/'
  const viewport = {width:320,height:900}
  for (const [url,blocked] of [[editor,false],[offline,false],[editor,true]]) {
    const page = await browser.newPage({viewport,javaScriptEnabled:blocked})
    try {
      if (blocked) await page.route(/\/site\.js\b/,route=>route.abort())
      await page.goto(url)
      const nav = page.getByRole('navigation',{name:'Main'})
      assert.equal(await nav.getByRole('link').count(),3)
      assert(await page.locator('#menu').isHidden() && await page.locator('#theme').isHidden())
      const box = await nav.boundingBox()
      assert(box && box.x >= 0 && box.x+box.width <= viewport.width)
      await page.locator('.skip').focus()
      for (let i=0;i<3;i++) await page.keyboard.press('Tab')
      assert.equal(await page.locator(':focus').textContent(),'Learn')
      const learn = url===offline ? new URL('learn.html',offline).href : origin+'/learn/'
      await Promise.all([page.waitForURL(learn),page.keyboard.press('Enter')])
    } finally { await page.close() }
  }
  const page = await browser.newPage({viewport})
  try {
    await page.goto(editor)
    const menu = page.getByRole('button',{name:'Navigation'})
    const nav = page.locator('#navbar')
    assert(await nav.isHidden())
    await menu.press('Enter')
    assert.equal(await menu.getAttribute('aria-expanded'),'true')
    await page.keyboard.press('Tab')
    assert.equal(await page.locator(':focus').textContent(),'Learn')
    await page.keyboard.press('Escape')
    assert(await nav.isHidden())
    assert.equal(await page.locator(':focus').getAttribute('id'),'menu')
    await page.addInitScript(() => {
      addEventListener('DOMContentLoaded',()=>document.querySelector('#navbar a').focus(),{capture:true,once:true})
    })
    await page.reload()
    assert.equal(await menu.getAttribute('aria-expanded'),'true')
    assert.equal(await page.locator(':focus').textContent(),'Learn')
  } finally { await page.close() }
  console.log('SITE_MOBILE_MENU_OK keyboard navigation survives disabled and missing scripts')
}

async function earlyLibrarySearch(browser, ...urls) {
  const prior = 'std/xml.normalize_text', typed = 'std/bytes.Reader.take'
  const script = /\/library\.js\b/
  for (const base of urls) for (const edit of ['type','clear','type-and-leave','open']) {
    const clear = edit === 'clear', keepFocus = edit !== 'type-and-leave'
    const url = new URL(base)
    url.searchParams.set('q',prior)
    if (!clear) url.hash = 'xml.normalize_text'
    const page = await browser.newPage()
    let release
    const pending = new Promise(resolve => { release = resolve })
    try {
      await page.route(script,async route => { await pending; await route.continue() })
      await Promise.all([page.waitForRequest(script),page.goto(url.href,{waitUntil:'commit'})])
      const filter = page.locator('#filter')
      const isFocused = () => filter.evaluate(input => input === input.ownerDocument.activeElement)
      if (edit==='open') {
        await filter.fill('htt')
        await page.locator('#http > summary').press('Enter')
        assert.equal(await page.locator('#matches').textContent(),'')
        release()
        await page.waitForLoadState()
        assert.equal(await filter.inputValue(),'htt')
        assert(await page.locator('#http[open] > summary').isVisible(),'Keep a module opened before startup')
        continue
      }
      await filter.fill(typed)
      if (clear) await filter.fill('')
      if (!keepFocus) await page.locator('.skip').focus()
      assert.equal(await filter.inputValue(),clear?'':typed)
      assert.equal(await isFocused(),keepFocus,`initial focus for ${edit} at ${base}`)
      assert.equal(await page.locator('#matches').textContent(),'')
      release()
      await page.waitForLoadState()
      assert.equal(await filter.inputValue(),clear?'':typed)
      assert.equal(new URL(page.url()).searchParams.get('q'),clear?null:typed)
      assert.equal(new URL(page.url()).hash,'')
      assert.equal(await isFocused(),keepFocus,`focus after startup for ${edit} at ${base}`)
      if (clear) assert.match(await page.locator('#matches').textContent(),/^\d+ modules$/)
      else assert(await page.locator('[id="bytes.Reader.take"]').isVisible())
    } finally { release(); await page.close() }
  }
  console.log('SITE_LIBRARY_START_OK early edits and deliberate focus changes survive startup in both editions')
}

async function librarySearch(browser, origin) {
  // Serve both editions over HTTP so the browser can hold the script request.
  // The file URL below checks opening the download directly.
  await earlyLibrarySearch(browser,origin+'/library/',origin+'/offline/library.html')
  const page = await browser.newPage({viewport:{width:320,height:900}})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const filter = page.locator('#filter')
  const take = 'std/bytes.Reader.take', xml = 'std/xml.normalize_text'
  const query = () => page.evaluate(()=>new URLSearchParams(location.search).get('q'))
  const row = id => page.locator('[id="'+id+'"]')
  try {
    await page.goto(origin+'/docs/')
    const find = page.getByRole('searchbox',{name:'Module or function'})
    await find.fill(take)
    await Promise.all([page.waitForURL(url=>url.searchParams.get('q')===take),find.press('Enter')])
    assert.equal(await row('bytes.Reader.take').isVisible(),true)
    const entries = await page.evaluate(()=>history.length)
    await filter.fill(xml)
    assert.equal(await query(),xml)
    assert.equal(await page.evaluate(()=>history.length),entries)
    await page.reload()
    assert.equal(await filter.inputValue(),xml)
    assert.equal(await row('xml.normalize_text').isVisible(),true)

    await page.evaluate(()=>{location.hash='bytes%2EReader%2Etake_str'})
    await row('bytes.Reader.take_str').waitFor({state:'visible'})
    assert.equal(await filter.inputValue(),'')
    await page.reload()
    await row('bytes.Reader.take_str').waitFor({state:'visible'})
    assert.equal(await filter.inputValue(),'')
    await filter.fill(take)
    assert.equal(await page.evaluate(()=>location.hash),'')
    await page.goBack()
    await page.waitForFunction(value=>document.getElementById('filter').value===value,xml)
    assert.equal(await row('xml.normalize_text').isVisible(),true)
    await page.goForward()
    await page.waitForFunction(value=>document.getElementById('filter').value===value,take)
    assert.equal(await row('bytes.Reader.take').isVisible(),true)
    await filter.fill('')
    assert.equal(await query(),null)

    // A partial search lists the module but leaves the reader to open it.
    const http = page.locator('#http > summary')
    const open = () => http.evaluate(summary=>summary.parentElement.open)
    await filter.fill('htt')
    assert(!await open())
    await http.press('Enter')
    assert(await open())
    await page.goto(origin+'/docs/')
    await page.goBack()
    assert(await open(),'Back should reopen the module')
    await page.reload()
    assert.equal(await filter.inputValue(),'htt')
    assert(await open(),'Reload should reopen the module')

    await filter.fill('http')
    await http.click()
    await page.reload()
    assert.equal(await filter.inputValue(),'http')
    assert(await http.isVisible() && !await open(),'Keep an explicitly closed result closed')

    await page.goto(origin+'/library/#bytes.Reader.take_str')
    await page.locator('#bytes > summary').click()
    await page.reload()
    assert.equal(new URL(page.url()).hash,'','Closing the module should clear its symbol link')
    assert.equal(await page.locator('#bytes').evaluate(section=>section.open),false)

    await filter.fill('std/csv.qq')
    const results = page.locator('#modules details:not([hidden])')
    assert.deepEqual(await results.evaluateAll(list=>list.map(el=>el.id)),['csv'])
    const source = await row('csv.Reader').locator('dt a').getAttribute('href')
    const position = 'std/csv.qq:'+source.split('#L')[1]
    for (const [text,id] of [
      [position,'csv.Reader'],
      [position+' struct Reader {}','csv.Reader'],
      ['std/csv.qq:1 reader(src str) Reader','csv.reader'],
      ['std/bufio.qq:1 Reader.read_line(max_bytes = 1048576) ?str.Buf!read|toolong','bufio.Reader.read_line'],
      ['std/alloc.qq:1 Fixed<T>.data: []T','alloc.Fixed']
    ]) {
      await filter.fill(text)
      assert.equal(await query(),text)
      assert.deepEqual(await results.locator('dl>div:not([hidden])').evaluateAll(list=>list.map(el=>el.id)),[id])
      assert(await row(id).isVisible())
    }

    const malformed = new URL('/library/',origin)
    malformed.searchParams.set('q',xml)
    malformed.hash = 'bytes%2'
    await page.goto(malformed.href)
    assert.equal(await filter.inputValue(),xml)
    await page.goto(pathToFileURL(path.join(__dirname,'..','out','library.html')).href)
    await filter.fill(xml)
    assert.equal(await query(),xml)
    await page.reload()
    assert.equal(await row('xml.normalize_text').isVisible(),true)
    assert.deepEqual(errors,[])
    console.log('SITE_LIBRARY_OK reload, history, symbol links and offline search')
  } finally { await page.close() }
}

async function reopenDisclosure(browser, ...urls) {
  for (const url of urls) {
    const page = await browser.newPage()
    try {
      await page.goto(url)
      const reports = page.locator('#reports')
      const link = page.locator('#programs a[href$="#reports"]:visible')
      const summary = reports.locator(':scope > summary')
      async function opened() {
        await page.locator('#reports[open]').waitFor({timeout:3000})
        assert.equal(page.url(),url+'#reports')
      }
      // Close on the first open, even when popstate and hashchange arrive apart.
      await reports.evaluate(panel=>{
        const first = new MutationObserver(()=>{
          first.disconnect()
          panel.querySelector('summary').click()
          window.closedReports = !panel.open
        })
        first.observe(panel,{attributes:true,attributeFilter:['open']})
        addEventListener('hashchange',()=>{window.followedReports = true},{once:true})
      })
      await link.press('Enter')
      await page.waitForFunction(()=>window.followedReports && window.closedReports)
      assert(!await reports.evaluate(panel=>panel.open),'One link must not reopen a panel after a deliberate close')
      await link.press('Enter')
      await opened()
      await summary.press('Enter')
      await page.locator('#reports:not([open])').waitFor()
      await link.press('Enter')
      await opened()
    } finally { await page.close() }
  }
  console.log('SITE_DISCLOSURE_OK same-fragment keyboard links reopen online and offline sections')
}

async function currentGuide(browser, origin) {
  const page = await browser.newPage({javaScriptEnabled:false})
  try {
    for (const [route,label,state] of [['learn','Learn','page'],['docs','Docs','page'],['editor','Docs','true']]) {
      const url = origin+'/'+route+'/'
      const offline = pathToFileURL(path.join(__dirname,'..','out',route+'.html')).href
      for (const value of [url,url+'index.html',offline]) {
        await page.goto(value)
        const broken = await page.evaluate(()=>Array.from(document.images).filter(img=>!img.naturalWidth).map(img=>img.src))
        assert.deepEqual(broken,[],value)
        const current = page.locator('#navbar a[aria-current]')
        assert.deepEqual(await current.allTextContents(),[label],value)
        assert.equal(await current.getAttribute('aria-current'),state,value)
        if (route === 'learn') {
          for (const name of ['Try an example','Build a project']) {
            assert.equal(await page.getByRole('complementary',{name,exact:true}).count(),1,value+' '+name)
          }
        }
      }
    }
  } finally { await page.close() }
  console.log('SITE_CURRENT_GUIDE_OK active navigation and named Learn landmarks without scripts')
}

async function docsHistory(browser, origin) {
  const offline = pathToFileURL(path.join(__dirname,'..','out','docs.html')).href
  for (const url of [origin+'/docs/',offline]) {
    const page = await browser.newPage({viewport:{width:375,height:820}})
    let release = () => {}
    try {
      await page.goto(url)
      const packet = page.locator('#changes')
      const label = packet.locator('summary')
      const link = packet.locator('a[href*="bytes.Reader.take_str"]')
      assert.equal(await link.isVisible(),false)
      await label.press('Enter')
      await link.press('Enter')
      await page.locator('[id="bytes.Reader.take_str"]').waitFor()
      await page.goBack()
      assert.equal(page.url(),url)
      assert.equal(await link.isVisible(),true)
      // A reload tests the saved state even when Back used the page cache.
      await page.reload()
      assert.equal(await link.isVisible(),true)
      assert.equal(await page.locator('#write').getAttribute('open'),null)
      async function toggle() {
        await packet.evaluate(node => {
          window.guideToggle = new Promise(resolve => node.addEventListener('toggle',resolve,{once:true}))
        })
        await label.press('Enter')
        await page.evaluate(() => window.guideToggle)
      }
      await toggle()
      await page.reload()
      assert.equal(await link.isVisible(),false)

      if (url !== offline) {
        const pending = new Promise(resolve => { release = resolve })
        const script = /\/docs\.js\b/
        await page.route(script,async route => { await pending; await route.continue() })
        await Promise.all([page.waitForRequest(script),page.reload({waitUntil:'commit'})])
        await toggle()
        assert.equal(await link.isVisible(),true)
        release()
        await page.waitForLoadState()
        assert.equal(await link.isVisible(),true)
        await page.reload()
        assert.equal(await link.isVisible(),true)
      }
    } finally { release(); await page.close() }
  }
  console.log('SITE_DOCS_HISTORY_OK opened guides survive Back and reload online and offline')
}

module.exports = async (browser, origin) => {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const source = page.locator('#source')
  const links = 'main() uses io: puts("Links draft")'
  const packet = 'main() uses io: puts("Packet draft")'
  await page.goto(origin+'/play/')
  await source.fill(links)
  await page.click('#expand')
  await page.click('[data-example=packet]')
  await source.fill(packet)
  await page.goBack()
  assert.equal(page.url(),origin+'/play/')
  assert.equal(await source.inputValue(),links)
  await page.goForward()
  assert.equal(await source.inputValue(),packet)
  for (const route of ['/?example=packet','/play/?example=packet']) {
    await page.goto(origin+route)
    await source.fill(packet)
    await skip(page)
    assert.equal(await source.inputValue(),packet)
  }
  const editorPages = [origin+'/editor/',origin+'/editor/index.html',pathToFileURL(path.join(__dirname,'..','out','editor.html')).href]
  for (const base of editorPages) {
    const url = base+'?style=Go'
    const editor = await browser.newPage()
    try {
      await editor.goto(url)
      await editor.evaluate(()=>{window.editorNavigationProbe=true})
      const picker = editor.locator('[data-picker="style"]')
      async function samePage(fragment) {
        assert.equal(editor.url(),url+fragment)
        assert.equal(await picker.locator('[aria-pressed="true"]').getAttribute('data-show'),'Go')
        assert.equal(await editor.evaluate(()=>window.editorNavigationProbe),true)
      }
      const reading = '#read-beside-the-source', grammar = '#tree-sitter'
      const contents = editor.locator('.contents a[href$="'+reading+'"]')
      const inline = editor.getByRole('link',{name:'Tree-sitter grammar',exact:true})
      assert.equal(await editor.getByRole('link',{name:'examples/latency',exact:true}).evaluate(link=>link.search),'')
      for (const [link,hash] of [[contents,reading],[inline,grammar]]) {
        await Promise.all([editor.waitForURL(next=>next.hash===hash),link.press('Enter')])
        await samePage(hash)
      }
      await editor.goBack()
      await samePage(reading)
      await editor.goBack()
      await samePage('')
      await editor.goForward()
      await samePage(reading)
      await editor.goForward()
      await samePage(grammar)
    } finally { await editor.close() }
  }
  console.log('SITE_EDITOR_SECTION_OK contents and inline links preserve the reading style and document')
  await page.goto(origin+'/benchmarks/?versus=python')
  await skip(page)
  assert.deepEqual(errors,[])
  await page.close()

  const plain = await browser.newPage({javaScriptEnabled:false})
  await plain.goto(origin+'/play/')
  await plain.locator('.skip').focus()
  await plain.keyboard.press('Enter')
  await plain.waitForURL(origin+'/play/#main')
  await plain.close()
  await mobileMenu(browser,origin)

  const offline = await browser.newPage({viewport:{width:768,height:900}})
  const offlineErrors = []
  offline.on('pageerror',error=>offlineErrors.push(error.message))
  try {
    const editor = offline.locator('#source')
    const index = pathToFileURL(path.join(__dirname,'..','out','index.html'))
    for (const file of [index,new URL('play.html',index)]) {
      const home = file===index
      await offline.goto(file.href+(home?'#play':''))
      await editor.fill(links)
      const entries = await offline.evaluate(()=>history.length)
      await offline.locator('#expand').click()
      assert.equal(await offline.evaluate(()=>history.length),entries+1)
      await offline.locator('[data-example=packet]').click()
      await editor.fill(packet)
      await offline.goBack()
      assert.equal(await editor.inputValue(),links)
      await offline.goForward()
      assert.equal(await editor.inputValue(),packet)
      const url = new URL(offline.url())
      assert.equal(url.pathname,file.pathname)
      assert.equal(url.searchParams.get('example'),'packet')
    }
    await homeTabs(offline,index)
    assert.deepEqual(offlineErrors,[])
    console.log('SITE_OFFLINE_NAV_OK home and playground retain drafts')
  } finally { await offline.close() }
  await playgroundHistory(browser,origin)
  await require('./dead_shift_draft.cjs')(browser,origin)
  await librarySearch(browser,origin)
  await require('./library-fragments.cjs')(browser,origin)
  await currentGuide(browser,origin)
  await require('./reference-navigation.cjs')(browser,origin)
  await docsHistory(browser,origin)
  await reopenDisclosure(browser,origin+'/benchmarks/?versus=Python',pathToFileURL(path.join(__dirname,'..','out','benchmarks.html')).href)
}
