const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const root = path.resolve(__dirname,'..')

async function studioPads(page,origin) {
  const viewport = page.viewportSize()
  try {
    for (const width of [1024,375]) {
      await page.setViewportSize({width,height:900})
      await page.goto(width === 1024 ? origin+'/studio/' : pathToFileURL(path.join(root,'out','studio.html')).href)
      await page.waitForSelector('.instrument[data-ready=true]')
      const pad = i => page.locator('.pad[data-index="'+i+'"]')
      const active = () => page.evaluate(() => document.activeElement.dataset.index)
      const state = () => pad(5).getAttribute('aria-pressed')
      const before = await state()
      await pad(5).click()
      assert.notEqual(await state(),before,'the press should edit the pad')
      assert.equal(await active(),'5','focus should follow the pressed pad')
      assert.equal(await pad(5).getAttribute('tabindex'),'0')
      await page.keyboard.press('Space')
      assert.equal(await state(),before,'Space should edit the same pad')
      for (let i=6; i<=15; i++) {
        await page.keyboard.press('ArrowRight')
        assert.equal(await active(),String(i),'Right should advance a step, including across pages')
      }
      await page.keyboard.press('ArrowRight')
      assert.equal(await active(),'15','Right should stay in the same track')
      await page.keyboard.press('ArrowDown')
      assert.equal(await active(),'31','Down should keep the same step in the next track')
      if (width === 375) {
        await page.locator('.pages button').first().click()
        await pad(7).scrollIntoViewIfNeeded()
        const box = await pad(7).boundingBox()
        await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
        await page.mouse.down()
        try {
          await page.keyboard.press('ArrowRight')
          assert.equal(await active(),'7','a captured drag should keep its page')
          await page.locator('.pages button').nth(1).focus()
          await page.keyboard.press('Space')
          assert.equal(await page.getAttribute('#matrix','data-page'),'0','page buttons should wait for release too')
        } finally { await page.mouse.up() }
        await page.keyboard.press('Space')
        assert.equal(await page.getAttribute('#matrix','data-page'),'1')
      }
    }
  } finally { await page.setViewportSize(viewport) }
  console.log('SITE_STUDIO_PADS_OK pointer focus, Space, page crossing and track edges')
}

async function studioMixer(browser,origin) {
  if (browser.browserType().name() !== 'chromium') return
  const page = await browser.newPage({viewport:{width:375,height:355},isMobile:true,hasTouch:true})
  try {
    await page.addInitScript(() => {
      const clear = CanvasRenderingContext2D.prototype.clearRect
      window.studioDraws = 0
      CanvasRenderingContext2D.prototype.clearRect = function(...args) {
        if (this.canvas.id === 'screen') window.studioDraws++
        return clear.apply(this,args)
      }
    })
    await page.goto(origin+'/studio/')
    await page.waitForSelector('.instrument[data-ready=true]')
    await page.locator('#source').evaluate(source => { source.open = true })
    const play = page.locator('#play')
    const step = page.locator('.ruler .current')
    const echo = page.locator('#echo')
    const studio = page.locator('.studio')
    const draws = () => page.evaluate(() => window.studioDraws)
    await play.tap()
    await step.waitFor({state:'attached'})
    await page.waitForFunction(n => window.studioDraws > n,await draws())
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.waitForFunction(() => document.getElementById('screen').ariaLabel.includes('Waveform'))
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.waitForFunction(n => window.studioDraws > n+1,await draws())

    await page.locator('.mixer').evaluate(mixer => scrollBy(0,mixer.getBoundingClientRect().top+20))
    await echo.evaluate(input => {
      const matrix = document.querySelector('#matrix').getBoundingClientRect()
      const slider = input.getBoundingClientRect()
      if (matrix.bottom >= 0 || slider.top < 0 || slider.bottom >= innerHeight) throw Error('Expected only the mixer to be in view')
      return new Promise(resolve => {
        const observer = new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) return
          observer.disconnect()
          resolve()
        })
        observer.observe(document.getElementById('screen'))
      })
    })
    assert.equal(await play.innerText(),'Pause','playback should continue in the mixer')
    const hiddenDraws = await draws()
    const start = Number(await step.textContent())
    const value = Number(await echo.inputValue())
    await echo.press('ArrowRight')
    assert.equal(Number(await echo.inputValue()),value+1)
    await page.waitForFunction(start => {
      const next = document.querySelector('.ruler .current')
      return next && (Number(next.textContent)-start+16)%16 >= 2
    },start,{timeout:4000})
    assert.equal(await draws(),hiddenDraws,'the hidden spectrum should stay idle')

    await play.scrollIntoViewIfNeeded()
    await page.waitForFunction(n => window.studioDraws > n,hiddenDraws)
    await studio.evaluate(panel => scrollBy(0,panel.getBoundingClientRect().bottom+36))
    await page.waitForFunction(() => document.getElementById('play').innerText === 'Play')
    assert.equal(await step.count(),0)
  } finally { await page.close() }
  console.log('SITE_STUDIO_MIXER_OK visible controls keep audio live and the hidden spectrum stays idle')
}

async function canvasDensity(browser,origin) {
  if (browser.browserType().name() !== 'chromium') return
  const width = 1120, height = 850
  const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'})
  try {
    const session = await page.context().newCDPSession(page)
    await page.addInitScript(() => {
      const media = window.matchMedia.bind(window)
      window.matchMedia = query => {
        const list = media(query)
        if (query.startsWith('(resolution:')) window.resolutionQuery = list
        return list
      }
    })
    // Ink and Galaxy share the resize handler. Ink avoids drawing a million stars per scale in software.
    await page.goto(origin+'/inks/')
    await page.waitForSelector('.instrument[data-ready=true]')
    const canvas = page.locator('#screen')
    await canvas.evaluate(c => { c.style.width='400px'; c.style.height='240px' })
    for (const ratio of [1,1.25,1.5,3,1]) {
      await session.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:ratio,mobile:false})
      // The emulation changes the ratio without firing a real monitor-change event.
      await page.evaluate(() => {
        if (window.resolutionQuery && !window.resolutionQuery.matches) {
          window.resolutionQuery.dispatchEvent(new Event('change'))
        }
      })
      await page.waitForFunction(scale => {
        const c = document.getElementById('screen')
        return c.width === 400*scale && c.height === 240*scale
      },Math.min(2,ratio),{timeout:5000})
      assert.deepEqual(await canvas.evaluate(c=>[c.clientWidth,c.clientHeight]),[400,240])
      if (ratio !== 1) assert.equal(await page.evaluate(() => window.resolutionQuery?.matches),true)
    }
  } finally { await page.close() }
  console.log('SITE_SHOWCASE_DENSITY_OK repeated changes with a fixed CSS canvas size')
}

async function showcases(page,origin) {
  for (const slug of Object.keys(require('../showcase/catalog.cjs'))) {
    await page.goto(origin+'/'+slug+'/')
    await page.waitForSelector('.instrument[data-ready=true]')
    assert.equal(await page.textContent('#startup-error'),'',slug)
    if (['galaxy','rings','ridge'].includes(slug)) {
      const scrolls = await page.$eval('#screen',canvas=>{
        const wheel = () => canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:40,cancelable:true}))
        const pageScroll = wheel()
        canvas.focus()
        return [pageScroll,wheel()]
      })
      assert.deepEqual(scrolls,[true,false],slug+' should only take wheel input after focus')
    }
    if (slug === 'ridge') {
      const night = page.locator('#night')
      const dark = await page.getAttribute('html','data-theme') === 'dark'
      await page.selectOption('#destination','2')
      const route = await page.getAttribute('#ridge','d')
      await night.click()
      assert.equal(await night.getAttribute('aria-pressed'),String(!dark))
      assert.equal(await page.getAttribute('#ridge','d'),route,'relighting should keep the selected trail')
      await page.click('#reset')
      assert.equal(await night.getAttribute('aria-pressed'),String(dark),'reset should follow the site theme')
    }
    await page.click('#source summary')
    await page.waitForSelector('#source code:not(:empty)')
    const main = fs.readFileSync(path.join(root,'showcase',slug,'main.qq'),'utf8')
    assert.equal(await page.textContent('#source code'),main,slug+' source differs from the program')
    const lines = main.replace(/\n$/,'').split('\n')
    assert.deepEqual(await page.locator('#source code > span').allTextContents(),lines,slug+' numbered source')
  }
  await studioPads(page,origin)
  await studioMixer(page.context().browser(),origin)
  await canvasDensity(page.context().browser(),origin)
}
module.exports = showcases
