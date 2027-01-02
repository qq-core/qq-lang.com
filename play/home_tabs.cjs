const assert = require('node:assert/strict')

async function homeEntry(browser,origin) {
  const page = await browser.newPage()
  let resume
  const gate = new Promise(done=>resume=done)
  await page.route('**/tabs.js*',async route=>{await gate; await route.continue()})
  try {
    await page.goto(origin+'/',{waitUntil:'commit'})
    const bar = page.locator('.sections')
    await bar.waitFor()
    assert.equal(await bar.getByRole('link').count(),4)
    const play = bar.getByRole('link',{name:'Playground'})
    assert.equal(await play.evaluate(a=>a.href),origin+'/play/')
    await play.focus()
    resume()
    await page.waitForLoadState('load')
    const tab = bar.getByRole('tab',{name:'Playground'})
    assert(await tab.evaluate(el=>el===document.activeElement))
    await page.keyboard.press('Space')
    assert.equal(await tab.getAttribute('aria-selected'),'true')
    assert(await page.locator('#source').isEditable())

    // If the editor cannot start, all four links must stay in the tab order.
    await page.route('**/highlight.js*',route=>route.abort())
    await page.goto(origin+'/')
    const links = await bar.getByRole('link').evaluateAll(items=>items.map(a=>[a.pathname+a.hash,a.tabIndex]))
    assert.deepEqual(links,[['/benchmarks/#reports',0],['/safety/',0],['/play/',0],['/examples/#web',0]])
    await page.locator('.match').getByRole('button',{name:'Go'}).click()
    assert(await page.locator('#benchmarks .compare [data-panel=Go]').isVisible())
  } finally { resume(); await page.close() }
}

module.exports = async function homeTabs(page,file,browser,origin) {
  await homeEntry(browser,origin)
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.setViewportSize({width:851,height:641})
  // Browser fragments and script-selected tabs must point to the same section.
  await page.goto(file.href+'#%70lay')
  assert(await page.locator('#play:target').isVisible())
  await page.goto(file.href+'#%68ow')
  await page.locator('#how:target').waitFor()
  const visible = repeat => page.locator('#memory').evaluate(async (heading,repeat)=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    if (repeat) document.querySelector('#how').scrollIntoView()
    const {top,bottom} = heading.getBoundingClientRect()
    return top>=document.querySelector('.nav').getBoundingClientRect().bottom-.5 && bottom<=innerHeight
  },repeat)
  assert(await visible(false),'The sticky header should leave the linked heading visible')
  const ownership = page.getByRole('complementary',{name:'Ownership in qq'})
  assert(await ownership.getByRole('link',{name:'send it to a worker'}).isVisible())
  await page.addStyleTag({content:`
    .nav .wrap{min-height:130px}
    .switch .sections a,.switch #sample,.switch .match,.switch .match button{font-size:24px}
    @media(max-height:256px){.switch .sections a,.switch #sample{font-size:40px}}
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
      assert(await ownership.isHidden(), 'Ownership belongs to Memory safety, not '+view)
      const fits = await page.locator('.switch').evaluate((bar,view)=>{
        const items = [...bar.querySelectorAll('[role=tab],button,#sample,.match span')].filter(el=>el.offsetWidth)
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
