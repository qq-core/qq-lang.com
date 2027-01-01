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

async function agentPrompt(browser, origin) {
  const page = await browser.newPage()
  let resume
  const ready = new Promise(done=>resume=done)
  await page.route('**/prompt.js*',async route=>{await ready; await route.continue()})
  try {
    await page.goto(origin+'/',{waitUntil:'commit'})
    const link = page.getByRole('link',{name:'View agent prompt'})
    await link.focus()
    resume()
    await page.waitForLoadState('load')
    assert(await link.evaluate(el=>el===document.activeElement))
    await page.keyboard.press('Enter')
    await page.waitForURL(origin+'/agents/#agent-prompt')
    const text = await page.locator('#agent-prompt p').textContent()
    const button = page.getByRole('button',{name:'Copy agent prompt'})
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}))
    await button.click()
    assert.equal(await page.locator('#clipboard textarea').inputValue(),text)

    await page.route('**/site.js*',route=>route.abort())
    await page.goto(origin+'/learn/')
    assert(await button.isHidden())
    await link.click()
    await page.waitForURL(origin+'/agents/#agent-prompt')
    assert(await button.isHidden())
    assert.equal(await page.locator('#agent-prompt p').textContent(),text)
  } finally { resume(); await page.close() }
}

async function copyControls(browser, origin) {
  const page = await browser.newPage()
  try {
    await page.route('**/site.js*',route=>route.abort())
    for (const [path,selector] of [['guide','.clip'],['learn','.shell'],['safety','.ticket-code']]) {
      await page.goto(origin+'/'+path+'/')
      assert(await page.locator(selector+' pre:visible').first().isVisible())
      assert.equal(await page.locator(selector+' button[aria-label^="Copy"]:visible').count(),0)
    }
    await page.unroute('**/site.js*')
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}))
    await page.goto(origin+'/guide/')
    const clip = page.locator('.clip:visible').first()
    await clip.locator('button').click()
    assert.equal(await page.evaluate(()=>window.copied),await clip.locator('pre').textContent())
    await page.goto(origin+'/safety/')
    const printer = page.locator('#printer')
    const initial = await printer.textContent()
    await page.locator('#ticket-action').click()
    await page.locator('#finding').filter({hasText:'Line 5'}).waitFor()
    await page.locator('#copy-ferry').click()
    assert.notEqual(await printer.textContent(),initial)
    assert.equal(await page.evaluate(()=>window.copied),await printer.textContent())
    await page.goto(origin+'/learn/')
    for (const [os,script] of [['linux','install.sh'],['windows','install.ps1']]) {
      await page.locator('[data-os='+os+']').click()
      await page.getByRole('button',{name:'Copy install commands'}).click()
      const copied = await page.evaluate(()=>window.copied)
      assert(copied.includes(script))
      assert.equal(copied,await page.locator('#commands').textContent())
    }
  } finally { await page.close() }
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
  const waitForQuery = value => page.waitForURL(url=>url.searchParams.get('q')===value)
  const row = id => page.locator('[id="'+id+'"]')
  try {
    await page.goto(origin+'/docs/')
    const find = page.getByRole('searchbox',{name:'Module or function'})
    await find.fill(take)
    await Promise.all([page.waitForURL(url=>url.searchParams.get('q')===take),find.press('Enter')])
    assert.equal(await row('bytes.Reader.take').isVisible(),true)
    const entries = await page.evaluate(()=>history.length)
    await filter.fill(xml)
    await waitForQuery(xml)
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
    await waitForQuery(null)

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
    const ids = locator => locator.evaluateAll(list=>list.map(el=>el.id))
    const names = () => ids(results.locator('dl>div:not([hidden])'))
    assert.deepEqual(await ids(results),['csv'])
    const [file,entriesFromFile] = await page.locator('#modules dt a[href*="/std/_"]').evaluateAll(links=>{
      const name = links[0].pathname.split('/').pop()
      return ['std/'+name,links.filter(a=>a.pathname.endsWith('/'+name)).map(a=>a.closest('div').id)]
    })
    await filter.fill(file)
    assert.deepEqual(await names(),entriesFromFile)
    assert(await row(entriesFromFile[0]).isVisible())
    await filter.fill('std/net_udp.qq')
    assert.deepEqual(await ids(results),['net_udp'])
    const shared = await row('net.UdpAddr').locator('dt a').getAttribute('href')
    await filter.fill('std/net_udp.qq:'+shared.split('#L')[1])
    assert.deepEqual(await names(),['net.UdpAddr','net_udp.UdpAddr'])
    const source = await row('csv.Reader').locator('dt a').getAttribute('href')
    const position = 'std/csv.qq:'+source.split('#L')[1]
    const fields = (await row('cli.Args').locator('dt a').getAttribute('data-find')).split(' ')
    assert(fields.length > 1)
    for (const [text,id] of [
      [position,'csv.Reader'],
      [fields.at(-1),'cli.Args'],
      [position+' struct Reader {}','csv.Reader'],
      ['std/csv.qq:1 reader(src str) Reader','csv.reader'],
      ['std/bufio.qq:1 Reader.read_line(max_bytes = 1048576) ?str.Buf!read|toolong','bufio.Reader.read_line'],
      ['std/alloc.qq:1 Fixed<T>.data: []T','alloc.Fixed']
    ]) {
      await filter.fill(text)
      await waitForQuery(text)
      assert.deepEqual(await names(),[id])
      assert(await row(id).isVisible())
    }

    const malformed = new URL('/library/',origin)
    malformed.searchParams.set('q',xml)
    malformed.hash = 'bytes%2'
    await page.goto(malformed.href)
    assert.equal(await filter.inputValue(),xml)
    await page.goto(pathToFileURL(path.join(__dirname,'..','out','library.html')).href)
    await filter.fill(xml)
    await waitForQuery(xml)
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

async function learnHeading(browser, origin, id) {
  const page = await browser.newPage({viewport:{width:390,height:640}})
  let release
  const pending = new Promise(resolve => { release = resolve })
  try {
    await page.route(/\.woff2\b/,async route => { await pending; await route.continue() })
    await page.goto(origin+'/learn/?os=windows&mode=ci#'+id,{waitUntil:'domcontentloaded'})
    await page.addStyleTag({content:'html{overflow-anchor:none}'})
    const heading = page.locator('.step:target > h2')
    await heading.evaluate(async title => {
      // Recreate the first scroll before the mobile menu collapses.
      const menu = document.getElementById('menu'), theme = document.getElementById('theme')
      menu.hidden = theme.hidden = true
      title.scrollIntoView()
      scrollBy(0,8)
      scrollBy(0,-8)
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      menu.hidden = theme.hidden = false
    })
    assert.equal(await page.evaluate(() => document.fonts.status),'loading')
    release()
    await page.waitForLoadState()
    assert(await heading.evaluate(async title => {
      await document.fonts.ready
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const {top,bottom} = title.getBoundingClientRect()
      return Math.round(top)>=0 && bottom<=innerHeight
    }),'The mobile menu moved #'+id+' out of view')
  } finally { release(); await page.close() }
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
      async function samePage(fragment,style='Go') {
        await editor.waitForURL(next=>next.href===base+'?style='+style+fragment,{waitUntil:'commit'})
        assert.equal(await picker.locator('[aria-pressed="true"]').getAttribute('data-show'),style)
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
      await picker.locator('[data-show=Python]').click()
      await samePage(grammar,'Python')
      await editor.goBack()
      await samePage(reading)
      assert.equal(await inline.evaluate(a=>a.search),'?style=Go')
      await editor.goForward()
      await samePage(grammar,'Python')
      assert.equal(await contents.evaluate(a=>a.search),'?style=Python')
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
  await copyControls(browser,origin)
  await agentPrompt(browser,origin)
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
    await require('./home_tabs.cjs')(offline,index,browser,origin)
    assert.deepEqual(offlineErrors,[])
    console.log('SITE_OFFLINE_NAV_OK home and playground retain drafts')
  } finally { await offline.close() }
  await playgroundHistory(browser,origin)
  await require('./dead_shift_draft.cjs')(browser,origin)
  await librarySearch(browser,origin)
  await require('./library-fragments.cjs')(browser,origin)
  for (const id of ['start','first']) await learnHeading(browser,origin,id)
  await currentGuide(browser,origin)
  await require('./reference-navigation.cjs')(browser,origin)
  await require('./docs_history.cjs')(browser,origin)
  await reopenDisclosure(browser,origin+'/benchmarks/?versus=Python',pathToFileURL(path.join(__dirname,'..','out','benchmarks.html')).href)
}
