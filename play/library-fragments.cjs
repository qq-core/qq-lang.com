const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

const viewport = {width:375,height:820}
const id = 'http.Server.close'
const query = 'std/bytes.Reader.take'

async function settled(page) {
  await page.waitForLoadState('load')
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}

function entry(page,name = id) {
  return page.locator('[id="'+name+'"]')
}

function sourceLink(page) {
  return entry(page).getByRole('link',{name:'source for '+id,exact:true})
}

async function entryInView(page,name) {
  return entry(page,name).evaluate(row => {
    const {top} = row.getBoundingClientRect()
    return row.closest('details').open && top >= 0 && top < innerHeight
  })
}

async function entryTop(page,name) {
  return entry(page,name).evaluate(row => row.getBoundingClientRect().top)
}

async function scrollEntry(page,distance,name) {
  const start = await page.evaluate(() => scrollY)
  await page.mouse.move(230,420)
  await page.mouse.wheel(0,distance)
  await page.waitForFunction(y => Math.abs(scrollY-y) <= 1,start+distance)
  return entryTop(page,name)
}

async function fieldInView(filter) {
  return filter.evaluate(input => {
    const {top,bottom} = input.getBoundingClientRect()
    return top < innerHeight && bottom > 0
  })
}

async function delayedRail(browser, url, intent) {
  const clearing = intent === 'clear' || intent === 'clear-and-scroll'
  const usingRail = intent === 'use-rail'
  const page = await browser.newPage({viewport:clearing ? {...viewport,width:320} : viewport})
  const docs = /\/docs\.js\b/
  let release
  const pending = new Promise(resolve => { release = resolve })
  const filter = page.locator('#filter')
  const distance = intent === 'down' ? 180 : intent === 'up' ? -180 : 0
  const firstLink = page.locator('.chapters a').first()
  try {
    // Check the reader's position without help from scroll anchoring.
    await page.route(/\/docs\.css\b/,async route => {
      const response = await route.fetch()
      await route.fulfill({response,body:(await response.text())+'\nhtml{overflow-anchor:none}'})
    })
    await page.route(docs,async route => { await pending; await route.continue() })
    await page.goto(url,{waitUntil:'domcontentloaded'})
    assert.equal(await page.locator('.chapters[open]').count(),0)
    if (!clearing && !usingRail) {
      assert(await entry(page).isVisible(),'The initial scroll opens the entry')
      assert(await page.evaluate(() => scrollY > 0),'The initial link scrolls the page')
    }
    let before
    if (distance) {
      await page.evaluate(() => Promise.all([...document.fonts].map(font => font.load())))
      before = await scrollEntry(page,distance)
    } else if (intent === 'search') {
      await filter.fill(query)
    } else if (clearing) {
      await filter.click()
      await filter.fill(query)
      await filter.fill('')
      await filter.evaluate(input => input.scrollIntoView({block:'start'}))
      assert(await fieldInView(filter),'The search field starts in view')
      if (intent === 'clear-and-scroll') {
        await page.evaluate(() => window.scrollBy(0,520))
        assert(!(await fieldInView(filter)),'The reader has scrolled past the search field')
      }
    } else if (usingRail) {
      await page.locator('.chapters summary').press('Enter')
      await page.keyboard.press('Tab')
    }
    release()
    await settled(page)
    assert.equal(await page.locator('.chapters[open]').count(),Number(usingRail))
    if (distance) {
      assert.equal(page.url(),url)
      assert(Math.abs(await entryTop(page)-before) <= 1,'Loading Browse docs moved the reader')
    } else if (intent === 'search') {
      const current = new URL(page.url())
      assert.equal(current.hash,'')
      assert.equal(current.searchParams.get('q'),query)
      assert.equal(await filter.inputValue(),query)
      assert.equal(await page.evaluate(() => document.activeElement.id),'filter')
    } else if (clearing) {
      assert.equal(await filter.inputValue(),'')
      assert.equal(await page.evaluate(() => document.activeElement.id),'filter')
      assert.equal(await fieldInView(filter),intent === 'clear','Keep only the search field the reader was looking at in view')
    } else if (usingRail) {
      assert(await firstLink.evaluate(link => document.activeElement === link),'Keep the focused Browse docs link available')
    } else {
      assert.equal(page.url(),url)
      assert(await entryInView(page),'Keep the entry visible when Browse docs loads')
    }
  } finally {
    release()
    await page.close()
  }
}

async function delayedSearch(browser, url, intent) {
  const page = await browser.newPage({viewport:{...viewport,width:320}})
  const script = /\/library\.js\b/
  const filter = page.locator('#filter')
  const submitted = intent === 'query' || intent === 'query-offline'
  const failed = ['type','query-offline','offline'].includes(intent)
  let release
  const pending = new Promise(resolve => { release = resolve })
  try {
    await page.route(script,async route => {
      await pending
      if (failed) await route.abort()
      else await route.continue()
    })
    // Type and leave before the browser can follow the original symbol link.
    if (intent === 'skip') await page.addInitScript(value => {
      document.addEventListener('readystatechange',() => {
        const input = document.getElementById('filter')
        input.focus()
        input.value = value
        input.dispatchEvent(new Event('input',{bubbles:true}))
        document.querySelector('.skip').focus()
      },{once:true})
    },query)
    const searching = submitted || intent === 'type' || intent === 'tab'
    const search = submitted || intent === 'offline' ? '?q='+encodeURIComponent(query) : ''
    const heading = intent === 'module' || intent === 'module-close'
    const symbol = heading ? 'http' : intent === 'follow' ? 'bytes.Reader.take' : id
    const suffix = submitted ? search : search+'#'+symbol
    const waitUntil = searching ? 'commit' : 'domcontentloaded'
    await Promise.all([page.waitForRequest(script),page.goto(url+suffix,{waitUntil})])
    if (intent === 'follow' || intent === 'module') {
      await filter.fill(query)
      const follow = async name => {
        await page.evaluate(name => { location.hash = name },name)
        await page.waitForURL(url+'#'+name,{waitUntil:'commit'})
      }
      // A reader can return to the same module after typing and following another link.
      if (heading) await follow('xml')
      const target = heading ? symbol : id
      await follow(target)
      release()
      await settled(page)
      assert.equal(page.url(),url+'#'+target,'Loading search replaced the newer link')
      assert.equal(await filter.inputValue(),'')
      assert(await entryInView(page,target),'Keep the newly linked entry in view')
      return
    }
    if (intent === 'skip') {
      assert(await page.locator('.skip:focus').count(),'The original symbol link moved focus')
      release()
      await settled(page)
      assert(await page.locator('.skip:focus').count(),'Loading search moved focus')
      assert.equal(await filter.inputValue(),query)
      return
    }
    if (searching) {
      if (submitted) assert.equal(await filter.inputValue(),query,'Show the search from Docs while loading')
      else await filter.fill(query)
      const height = () => page.locator('#name-search').evaluate(box => box.offsetHeight)
      let before
      if (failed) {
        await page.evaluate(() => Promise.all([...document.fonts].map(font => font.load())))
        before = await height()
      } else {
        await filter.press('Tab')
        assert(await page.locator('#modules summary:focus').count())
      }
      release()
      await settled(page)
      assert.equal(await filter.inputValue(),query)
      if (intent !== 'query-offline') assert(await filter.evaluate(input => document.activeElement === input),'Keep the search field focused')
      if (failed) {
        assert(await filter.isVisible(),'Keep the query visible when search fails')
        assert(await filter.evaluate(input => input.readOnly),'Keep search text available to copy')
        assert(await page.locator('#browse-library a[href$="#lookup"]').isVisible())
        assert(await page.locator('#matches').textContent())
        assert.equal(await height(),before,'Switching to terminal help moved the modules')
      } else assert(await page.locator('[id="bytes.Reader.take"]').isVisible())
      return
    }
    const summary = page.locator('summary#http')
    if (!await entry(page).isVisible()) await summary.press('Enter')
    assert(await sourceLink(page).isVisible(),'Identify the source link before search loads')
    if (intent === 'close' || intent === 'module-close') {
      await summary.press('Enter')
      if (heading) await page.locator('summary#bytes').focus()
      release()
      await settled(page)
      assert.equal(new URL(page.url()).hash,'')
      assert.equal(await page.locator('details[open] > #http').count(),0)
    } else {
      await page.addStyleTag({content:'html{overflow-anchor:none}'})
      await page.evaluate(() => Promise.all([...document.fonts].map(font => font.load())))
      await entry(page).evaluate(row => row.scrollIntoView())
      const before = await scrollEntry(page,180)
      release()
      await settled(page)
      assert(Math.abs(await entryTop(page)-before) <= 1,'Loading search moved the reader')
      assert.equal(await filter.isVisible(),intent === 'read')
    }
  } finally {
    release()
    await page.close()
  }
}

async function backFromSource(browser,origin,home) {
  const page = await browser.newPage({viewport})
  const url = origin+'/library/?q=htt'
  try {
    await page.route(url => url.origin !== origin,route => route.fulfill({contentType:'text/html',body:'<title>Source</title>'}))
    await page.goto(url)
    await page.locator('summary#http').press('Enter')
    await settled(page)
    const link = sourceLink(page)
    await link.evaluate(node => node.scrollIntoView({block:'center'}))
    const before = await entryTop(page)
    const source = await link.getAttribute('href')
    // Give the browser an incorrect position to restore after the link opens.
    await page.evaluate(() => navigation.addEventListener('navigate',() => scrollTo(0,0),{once:true}))
    await link.press('Enter')
    await page.waitForURL(source)
    if (home) await page.addInitScript(() => addEventListener('DOMContentLoaded',() => {
      dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}))
      scrollTo(0,0)
    }))
    await page.goBack()
    await settled(page)
    assert.equal(page.url(),url)
    assert.equal(await page.locator('#filter').inputValue(),'htt')
    assert(await entry(page).isVisible(),'Keep the module open')
    if (home) assert.equal(await page.evaluate(() => scrollY),0,'Honor Home during load')
    else assert(Math.abs(await entryTop(page)-before) <= 2,'Back lost the source link')
  } finally { await page.close() }
}

async function typedFragment(page) {
  const filter = page.locator('#filter')
  await filter.focus()
  // Follow a symbol in the same task, before the last search can reach the address bar.
  const changes = await filter.evaluate((input,{query,id}) => {
    let count = 0
    const changed = () => count++
    navigation.addEventListener('currententrychange',changed)
    input.value = ''
    for (const data of query) {
      input.value += data
      input.dispatchEvent(new InputEvent('input',{data,bubbles:true,inputType:'insertText'}))
    }
    navigation.removeEventListener('currententrychange',changed)
    location.hash = id
    return count
  },{query,id})
  assert(changes <= 1,'Continuous typing rewrote the history entry '+changes+' times')
  await entry(page).waitFor({state:'visible'})
  assert.equal(await filter.inputValue(),'')
  await page.goBack()
  await settled(page)
  assert.equal(await filter.inputValue(),query,'Back lost the last letters of the search')
  assert.equal(new URL(page.url()).searchParams.get('q'),query)
  assert(await entry(page,'bytes.Reader.take').isVisible())
}

async function filteredFragment(page) {
  const filter = page.locator('#filter')
  await filter.fill('std/http.Header')
  assert(!await entry(page).isVisible())
  const writes = await filter.evaluate((input,value) => {
    const observer = new MutationObserver(() => {})
    observer.observe(document.querySelector('#http ~ dl'),{subtree:true,attributeFilter:['hidden']})
    input.value = value
    input.dispatchEvent(new Event('input',{bubbles:true}))
    const count = observer.takeRecords().length
    observer.disconnect()
    return count
  },query)
  assert.equal(writes,0,'Hiding a module should leave its rows alone')
  await page.locator('summary#bytes').press('Enter')
  await page.evaluate(name => { location.hash = name },id)
  await entry(page).waitFor({state:'visible'})
  await page.goBack()
  await settled(page)
  assert.equal(await filter.inputValue(),query)
  assert(!await page.locator('#bytes').evaluate(summary => summary.parentElement.open))
}

async function reloadSearch(page,origin) {
  // Reload in the same task as the edit, before it reaches the address bar.
  await page.goto(origin+'/library/?q=bytes')
  const filter = page.locator('#filter')
  const value = 'std/http.Header'
  await Promise.all([page.waitForEvent('load'),filter.evaluate((input,value) => {
    Object.defineProperty(window,'sessionStorage',{get() { throw new Error('Storage unavailable') }})
    input.focus()
    input.value = value
    input.dispatchEvent(new InputEvent('input',{bubbles:true}))
    if (location.search !== '?q=bytes') throw new Error('The edit already reached the address bar')
    location.reload()
  },value)])
  assert.equal(await filter.inputValue(),value,'Reload lost the pending search')
  assert.equal(new URL(page.url()).searchParams.get('q'),value)
  assert(await entry(page,'http.Header').isVisible())
}

module.exports = async (browser, origin) => {
  for (const home of [false,true]) await backFromSource(browser,origin,home)
  const hosted = origin+'/library/#'+id
  for (const intent of ['follow','down','up','search']) await delayedRail(browser,hosted,intent)
  for (const route of ['/library/','/offline/library.html']) {
    for (const intent of ['type','tab','follow','module','module-close','query','query-offline','skip','close','read','offline']) await delayedSearch(browser,origin+route,intent)
    for (const intent of ['clear','clear-and-scroll','use-rail']) await delayedRail(browser,origin+route,intent)
  }
  const offline = pathToFileURL(path.join(__dirname,'..','out','library.html')).href+'#'+id
  const page = await browser.newPage({viewport})
  try {
    const old = 'net.TcpStream.read_once_deadline'
    await page.goto(offline.replace('#'+id,'#'+old))
    await settled(page)
    const row = page.locator('#modules dl>div:has(> dt:target), #modules dl>div:target')
    const current = await row.getAttribute('id')
    assert([old,'net.TcpStream.read_into_deadline'].includes(current))
    assert.equal(await entry(page,old).count(),1)
    assert(await entryInView(page,current),'The old TCP bookmark reaches the matching declaration')
    assert.match(await row.locator('dt code').textContent(),/uint!net\|timeout/)
    for (const url of [hosted,offline]) {
      await page.goto(url.split('#')[0]+'#http')
      await settled(page)
      assert(await page.locator('details[open] > #http:focus').count())
      await page.keyboard.press('Enter')
      // The browser can update location before Playwright receives the new URL.
      assert.equal(await page.evaluate(() => location.hash),'')
      assert(await page.locator('details:not([open]) > #http:focus').count())
    }
    await page.goto(offline)
    await settled(page)
    assert.equal(page.url(),offline)
    assert(await entryInView(page),'The downloaded library opens at the entry')
    await page.goto(hosted)
    await settled(page)
    const before = await scrollEntry(page,260)
    await page.goto(origin+'/docs/')
    await page.goBack()
    await settled(page)
    assert.equal(page.url(),hosted)
    assert(Math.abs(await entryTop(page)-before) <= 1,'Back lost the reading position')
    // Back and Forward between symbols share one document.
    const other = 'bytes.Reader.take'
    await page.locator('#xml').evaluate(summary => { summary.parentElement.open = true })
    const next = origin+'/library/#'+other
    await page.goto(next)
    await settled(page)
    assert(await entryInView(page,other),'Show the new symbol')
    const second = await scrollEntry(page,110,other)
    await page.goBack()
    await settled(page)
    assert.equal(page.url(),hosted)
    assert(Math.abs(await entryTop(page)-before) <= 1,'Moving between symbols lost the reading position')
    assert(await page.locator('details[open] > #xml').count(),'Back closed a module the reader opened')
    await page.goForward()
    await settled(page)
    assert.equal(page.url(),next)
    assert(Math.abs(await entryTop(page,other)-second) <= 1,'Forward lost the second position')
    await typedFragment(page)
    await filteredFragment(page)
    await reloadSearch(page,origin)
  } finally { await page.close() }
  console.log('SITE_LIBRARY_FRAGMENT_OK visible deep links preserve deliberate scroll and search')
}
