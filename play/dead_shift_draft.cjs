const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

async function check(page,url) {
  const errors = []
  page.on('pageerror', error=>errors.push(error.message))
  await page.goto(url)
  const game = page.locator('qq-game')
  const gameFile = game.getByRole('textbox',{name:'game.qq source',includeHidden:true})
  const arenaFile = game.getByRole('textbox',{name:'arena.qq source',includeHidden:true})
  await gameFile.waitFor({state:'attached'})
  const originalGame = await gameFile.inputValue(), originalArena = await arenaFile.inputValue()
  const draftGame = originalGame+'\nlocal_draft() int: missing_draft_value\n'
  const draftArena = originalArena+'\n// Local arena draft\n'
  const checkDraft = async action => {
    assert(await gameFile.inputValue()===draftGame,action+' lost the game.qq edit')
    assert(await arenaFile.inputValue()===draftArena,action+' lost the arena.qq edit')
  }
  await page.evaluate(edits=>{
    const root = document.querySelector('qq-game').shadowRoot
    const schedule = window.setTimeout
    // Force navigation to save the edits before the input timer can run.
    window.setTimeout = (fn,_delay,...args)=>schedule(fn,60_000,...args)
    try {
      for (const [name,text] of Object.entries(edits)) {
        const editor = root.querySelector('textarea[aria-label="'+name+' source"]')
        editor.value=text
        editor.dispatchEvent(new Event('input',{bubbles:true}))
      }
    } finally { window.setTimeout=schedule }
    document.querySelector('#navbar a[href*="docs"]').click()
  },{'game.qq':draftGame,'arena.qq':draftArena})
  await page.waitForURL(/\/docs(?:\.html|\/)$/)
  await page.goBack()
  await checkDraft('Back')

  // A failed preview can leave the draft editable without a compiler diagnostic.
  const progress = []
  page.on('framenavigated',f=>{ if (f===page.mainFrame()) progress.length=0 })
  page.on('response',r=>{
    if (r.status()>=400) progress.push(r.status()+' '+new URL(r.url()).pathname)
  })
  page.on('worker',()=>progress.push('worker started'))
  page.on('frameattached',()=>progress.push('frame attached'))
  // A restored draft deliberately hides errors from the original game.
  await page.addInitScript(() => {
    if (self!==top) return
    window.previewSteps = []
    addEventListener('message',event=>{
      if (!event.data?.game || !event.source) return
      const frame = document.querySelector('qq-game')?.shadowRoot?.querySelector('iframe')
      if (event.source!==frame?.contentWindow) return
      const {game,error} = event.data
      previewSteps.push(Math.round(performance.now())+' ms '+game+(error?' '+error:''))
    })
  })
  await page.reload()
  await checkDraft('Reload')
  try {
    await game.locator('#workbench[aria-busy=false]').waitFor()
    assert(await game.locator('iframe:not(.pending)').isVisible(),'Expected a visible game frame')
  } catch (cause) {
    const steps = await page.evaluate(()=>window.previewSteps || []).catch(()=>[])
    const notes = await game.locator('#status:visible, #boot:visible, #diagnostic:visible').allInnerTexts().catch(()=>[])
    throw new Error([url,'No game preview after reload',...progress,...steps,...notes,...errors].join(' · '),{cause})
  }
  assert.equal(await game.locator('#status').getAttribute('data-state'),'edit')
  assert(await game.locator('#error').isHidden(),'A recovered draft was compiled without Rebuild')

  const other = await page.context().newPage()
  try {
    await other.goto(url)
    const otherGame = other.getByRole('textbox',{name:'game.qq source'})
    assert.equal(await otherGame.inputValue(),originalGame)
  } finally { await other.close() }

  page.once('dialog',dialog=>dialog.accept())
  await game.getByRole('button',{name:'Reset',exact:true}).click()
  await page.reload()
  assert(await gameFile.inputValue()===originalGame,'Reset left the saved game.qq edit')
  assert(await arenaFile.inputValue()===originalArena,'Reset left the saved arena.qq edit')
  assert.deepEqual(errors,[])
}

async function copyFile(browser,url) {
  const page = await browser.newPage()
  try {
    const game = page.locator('qq-game')
    const copy = game.locator('#copy')
    await page.route('**/site.js*',route=>route.abort())
    await page.goto(url)
    await game.getByRole('textbox',{name:'game.qq source'}).waitFor()
    assert(await copy.isHidden())
    await page.unroute('**/site.js*')
    await page.reload()
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}))
    await game.getByRole('tab',{name:'arena.qq'}).click()
    const arena = game.getByRole('textbox',{name:'arena.qq source'})
    const text = await arena.inputValue()+'\n// Local edit\n'
    await arena.fill(text)
    await copy.press('Enter')
    assert.equal(await page.evaluate(()=>window.copied),text)
  } finally { await page.close() }
}

async function deniedStorage(browser,url) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error=>errors.push(error.message))
  try {
    await page.addInitScript(()=>{
      Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('Denied','SecurityError')}})
    })
    await page.goto(url)
    const game = page.locator('qq-game'), file = game.getByRole('textbox',{name:'game.qq source'})
    const original = await file.inputValue()
    // Append a short edit through browser input on the existing draft.
    const edit = '\n// Local edit\n'
    await file.click()
    await file.evaluate(editor=>editor.setSelectionRange(editor.value.length,editor.value.length))
    await page.keyboard.insertText(edit)
    await game.locator('#status[data-state=edit]').waitFor()
    assert.equal(await file.inputValue(),original+edit)
    page.once('dialog',dialog=>dialog.accept())
    await game.getByRole('button',{name:'Reset',exact:true}).click()
    assert(await file.inputValue()===original)
    assert.deepEqual(errors,[])
  } finally { await page.close() }
}

module.exports = async function deadShiftDraft(browser,origin) {
  const out = pathToFileURL(path.join(__dirname,'..','out','index.html'))
  const routes = [origin+'/',origin+'/offline/index.html',out.href]
  for (const route of routes) {
    const context = await browser.newContext({viewport:{width:1180,height:760}})
    try { await check(await context.newPage(),route+'?example=dead-shift') }
    finally { await context.close() }
  }
  await copyFile(browser,origin+'/?example=dead-shift')
  await deniedStorage(browser,origin+'/?example=dead-shift')
  console.log('SITE_DEAD_SHIFT_DRAFT_OK navigation, reload, tab isolation, reset and unavailable storage')
}
