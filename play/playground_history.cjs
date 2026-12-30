const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

async function check(page, examples) {
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  const links = 'main() uses io: puts("Links draft")'
  const packet = 'main() uses io: puts("Packet draft")'
  const source = page.locator('#source')
  const game = page.locator('qq-game')
  const expanded = page.locator('body.expanded')
  const opener = page.getByRole('button',{name:'Open the playground'})
  const pickPacket = page.locator('[data-example=packet]')
  const focus = () => page.evaluate(()=>document.activeElement.id)
  const example = () => new URL(page.url()).searchParams.get('example')
  const open = () => opener.press('Enter')
  const play = () => page.locator('article .doc-top').getByRole('link',{name:'Playground'}).click()
  const hide = () => expanded.waitFor({state:'detached',timeout:5000})
  const show = () => expanded.waitFor({timeout:5000})

  await page.goto(examples)
  await play()
  await source.fill(links)
  await open()
  await pickPacket.press('Enter')
  await source.fill(packet)
  await page.goBack()
  await hide()
  assert.equal(await source.inputValue(),links)
  await page.goForward()
  await show()
  assert.equal(await source.inputValue(),packet)

  await source.press('Escape')
  await hide()
  assert.equal(await focus(),'expand')
  assert.equal(example(),'packet')
  assert.equal(await source.inputValue(),packet)
  await page.goForward()
  await show()
  assert.equal(await focus(),'source')
  assert.equal(await source.inputValue(),packet)

  await page.locator('#open-game').press('Enter')
  await game.waitFor()
  await page.keyboard.press('Escape')
  await hide()
  assert.equal(example(),'dead-shift')
  assert.equal(await focus(),'shift')
  await page.goForward()
  await show()
  assert.equal(await game.isVisible(),true)
  await pickPacket.press('Enter')
  assert.equal(await source.inputValue(),packet)
  await page.getByRole('button',{name:'Close the playground'}).press('Enter')
  await hide()
  await page.goBack()
  assert.equal(page.url(),examples)

  // Reloading an expanded entry starts a different document.
  await play()
  await open()
  await pickPacket.press('Enter')
  await page.reload()
  await show()
  await source.fill(packet)
  const started = await page.evaluate(()=>performance.timeOrigin)
  await source.press('Escape')
  await hide()
  assert.equal(await page.evaluate(()=>performance.timeOrigin),started)
  assert.equal(example(),'packet')
  assert.equal(await source.inputValue(),packet)
  await page.goForward()
  assert.equal(await expanded.count(),0)
  assert.deepEqual(errors,[])
}

async function checkDraft(page, examples) {
  await page.goto(examples)
  await page.locator('article .doc-top').getByRole('link',{name:'Playground'}).click()
  const source = page.locator('#source'), input = page.locator('#input')
  const stock = [await source.inputValue(),await input.inputValue()]
  const draft = ['main() uses io: puts("Café 🍐")','<a href="/docs">My notes</a>']
  const packet = 'main() uses io: puts("Packet draft")'
  const values = async () => [await source.inputValue(),await input.inputValue()]
  const pick = name => page.locator('[data-example='+name+']').press('Enter')
  await pick('packet')
  await source.fill(packet)
  await pick('links')
  await page.evaluate(edits=>{
    const schedule = window.setTimeout
    window.setTimeout = (fn,_delay,...args)=>schedule(fn,60_000,...args)
    try {
      ['source','input'].forEach((id,i)=>{
        const editor = document.getElementById(id)
        editor.value = edits[i]
        editor.dispatchEvent(new Event('input',{bubbles:true}))
      })
    } finally { window.setTimeout = schedule }
    document.querySelector('#navbar a[href*="docs"]').click()
  },draft)
  await page.waitForURL(/\/docs(?:\.html|\/)$/)
  await page.goBack()
  await page.reload()
  assert.deepEqual(await values(),draft,'Opening Docs and reloading lost the source or input')
  assert.match(await page.locator('#out').textContent(),/Run to see the result/)

  const other = await page.context().newPage()
  try {
    await other.goto(page.url())
    assert.deepEqual([await other.locator('#source').inputValue(),await other.locator('#input').inputValue()],stock)
  } finally { await other.close() }
  const lesson = new URL(page.url())
  lesson.searchParams.set('example','links')
  await page.goto(lesson.href)
  assert.deepEqual(await values(),stock,'An example link opened a previous draft')
  await source.fill('main() uses io: puts("Lesson edit")')
  await page.reload()
  assert.match(await source.inputValue(),/Lesson edit/)
  await page.goBack()
  assert.deepEqual(await values(),draft,'Opening the example replaced the previous draft')
  // Simulate another document in this tab resetting links while this one was cached.
  await page.evaluate(()=>{
    const key = 'qq.playground:'+new URL('./',document.baseURI).href
    const edits = JSON.parse(sessionStorage.getItem(key))
    delete edits.links
    sessionStorage.setItem(key,JSON.stringify(edits))
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
  })
  assert.deepEqual(await values(),stock,'Returning to a cached page reopened a reset draft')
  await source.fill(draft[0])
  await input.fill(draft[1])
  await page.locator('#reset').press('Enter')
  await page.reload()
  assert.deepEqual(await values(),stock,'Reset left a saved edit')
  await pick('packet')
  assert.equal(await source.inputValue(),packet,'Reset removed a different example draft')
}

async function checkArgument(page, examples) {
  await page.goto(examples)
  await page.locator('article .doc-top').getByRole('link',{name:'Playground'}).click()
  const source = page.locator('#source'), input = page.locator('#input'), output = page.locator('#out')
  const pick = name => page.locator('[data-example='+name+']').press('Enter')
  const run = async expected => {
    await page.locator('#run').click()
    await page.waitForFunction(value=>document.querySelector('#out').textContent === value,expected)
  }
  const program = [
    'main() uses io:',
    ' if args_len()<2: puts("no input")',
    ' elif arg(1).len==0: puts("empty input")',
    ' else: puts(arg(1))'
  ].join('\n')
  const argument = "Today's fruit\nCafé 🍐"
  const command = page.locator('#local-command')
  const prefix = 'qq run -t interp hello.qq'
  const edited = prefix+" -- $'Today\\'s fruit\\nCafé 🍐'"
  async function openCommand(expected) {
    const summary = page.locator('#local-run summary')
    if (!await summary.evaluate(s=>s.parentElement.open)) await summary.press('Enter')
    await page.waitForFunction(value=>document.querySelector('#local-command').textContent===value,expected)
  }
  const assertArgumentDraft = async () => {
    assert.equal(await source.inputValue(),program)
    assert.equal(await input.isEditable(),true)
    assert.equal(await input.inputValue(),argument)
  }

  await pick('hello')
  await openCommand(prefix)
  const stock = await source.inputValue()
  assert.equal(await input.isDisabled(),true)
  assert.equal(await input.getAttribute('placeholder'),'No input needed')
  await source.fill(program)
  assert.equal(await input.isEditable(),true,'An edited example must accept program input')
  assert.equal(await output.textContent(),'Run to see the result.')
  await run('no input')
  await input.fill(argument)
  await run(argument)
  assert.equal(await command.textContent(),edited)
  await input.fill('')
  await run('empty input')
  assert.equal(await command.textContent(),prefix+" -- ''")
  await input.fill(argument)

  await pick('packet')
  assert.equal(await command.textContent(),"qq run -t interp packet.qq -- '"+await input.inputValue()+"'")
  await pick('hello')
  await assertArgumentDraft()
  await page.locator('#navbar a[href*="docs"]').click()
  await page.waitForURL(/\/docs(?:\.html|\/)$/)
  await page.goBack()
  await page.reload()
  await assertArgumentDraft()
  await run(argument)
  await openCommand(edited)

  await page.locator('#reset').press('Enter')
  assert.equal(await command.textContent(),prefix)
  await page.reload()
  assert.equal(await source.inputValue(),stock)
  assert.equal(await input.isDisabled(),true)
  assert.equal(await input.inputValue(),'')
  assert.equal(await input.getAttribute('placeholder'),'No input needed')
  assert.equal(await output.textContent(),'hello from qq')
}

async function checkPreview(browser, origin) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  try {
    for (const file of ['highlight','programs']) {
      const url = '**/'+file+'.js*'
      await page.route(url,route=>route.abort())
      await page.goto(origin+'/play/?example=hello')
      assert.equal(await page.locator('#source').isEditable(),false)
      assert.equal(await page.locator('#programName').innerText(),'links.qq')
      assert.equal(await page.evaluate(()=>history.state?.draftEntry),undefined)
      await page.locator('#source').press('Control+Enter')
      assert.equal(await page.locator('#out').innerText(),'Read the docs -> /docs')
      assert.deepEqual(errors,[])
      await page.unroute(url)
    }
    await page.route('**/site.js*',route=>route.abort())
    await page.goto(origin+'/play/?example=hello')
    assert(await page.locator('#source').isEditable())
    assert(await page.locator('#copy-code').isHidden())
    assert.deepEqual(errors,[])
  } finally { await page.close() }
}

async function checkStartup(browser, origin) {
  const page = await browser.newPage()
  let start
  const wait = new Promise(resolve => { start = resolve })
  await page.route('**/playground.js*', async route => { await wait; await route.continue() })
  try {
    const source = page.locator('#source'), input = page.locator('#input')
    await page.goto(origin+'/play/', {waitUntil:'commit'})
    assert.equal(await source.isEditable(), false)
    assert.equal(await input.isEditable(), false)
    const play = page.locator('#play')
    assert.equal(await play.getByRole('button').count(), 0)
    const tour = play.getByRole('link',{name:/extracts links/})
    await tour.focus()
    start()
    await page.waitForLoadState('domcontentloaded')
    assert.equal(await source.isEditable(), true)
    assert.equal(await input.isEditable(), true)
    assert(await tour.evaluate(link=>link===document.activeElement))
    assert(await tour.evaluate(link=>['ctrlKey','metaKey'].every(key=>
      link.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',[key]:true,bubbles:true,cancelable:true})))))
    await play.getByRole('button',{name:/^Run/}).focus()
    assert.equal(await tour.count(), 0)
  } finally { start(); await page.close() }
}

module.exports = async (browser, origin) => {
  await checkPreview(browser, origin)
  await checkStartup(browser, origin)
  const editions = [
    origin+'/examples/',
    origin+'/offline/examples.html',
    pathToFileURL(path.join(__dirname,'..','out','examples.html')).href
  ]
  for (const examples of editions) {
    const context = await browser.newContext({viewport:{width:1180,height:760}})
    try {
      const draft = await context.newPage()
      await checkArgument(draft,examples)
      await draft.close()
      await checkDraft(await context.newPage(),examples)
    } finally { await context.close() }
    const page = await browser.newPage({viewport:{width:375,height:700}})
    try { await check(page,examples) }
    finally { await page.close() }
  }
  console.log('SITE_PLAYGROUND_HISTORY_OK custom arguments, explicit close, tab drafts, Docs, Reset, Forward and reload in three editions')
}
