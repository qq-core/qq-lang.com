const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

const root = path.resolve(__dirname,'..')

module.exports = async function flame(browser,origin) {
  const pages = [
    [origin+'/flame/',320],
    [origin+'/flame/',1024],
    [pathToFileURL(path.join(root,'out','flame.html')).href,375]
  ]
  for (const [url,width] of pages) {
    const page = await browser.newPage({viewport:{width,height:900}})
    const errors = []
    page.on('pageerror',error=>errors.push(error.message))
    try {
      await page.goto(url)
      await page.waitForFunction(()=>document.getElementById('status')?.textContent.includes('Samples 1000'))
      const links = await page.locator('.back > a').evaluateAll(els => els.map(e => ({text:e.textContent.trim(),href:e.href})))
      const capture = links.find(link => link.text==='Record stacks')
      assert.equal(links.length,capture ? 3 : 2)
      if (capture) assert(capture.href.endsWith('docs/#profile')||capture.href.endsWith('docs.html#profile'),capture.href)
      assert(links.at(-1).href.endsWith('examples'+(url.startsWith('file:')?'.html':'/')+'#draw-a-flame-graph-in-the-browser'))
      const input = page.locator('#stacks')
      const sample = await input.inputValue()
      const bar = await page.locator('#bar1').elementHandle()
      await input.fill('one;two 4\none 6')
      assert.equal(await page.locator('#status').textContent(),'Samples 10 · Frames 2 · Depth 2')
      await input.fill('major 18446744073709551612\nminorA 1\nminorB 1\nminorC 1')
      const rightBars = await page.evaluate(()=>{
        const graph = document.getElementById('graph').getBoundingClientRect()
        return [...document.querySelectorAll('#graph > span')].filter(e=>getComputedStyle(e).display!=='none').map(e=>{
          const r = e.getBoundingClientRect()
          return [r.left-graph.left,r.right-graph.left,graph.width]
        })
      })
      assert.equal(rightBars.length,4)
      assert(rightBars.every(([left,right,width])=>left>=0&&right<=width),JSON.stringify(rightBars))
      await input.fill('minorA 1\nminorB 1\nminorC 1\nmajor 18446744073709551612')
      const leftBars = await page.evaluate(()=>{
        const graph = document.getElementById('graph').getBoundingClientRect()
        return [...document.querySelectorAll('#graph > span')].filter(e=>getComputedStyle(e).display!=='none').map(e=>{
          const r = e.getBoundingClientRect()
          return [r.left-graph.left,r.right-graph.left,graph.width]
        })
      })
      assert.equal(leftBars.length,4)
      assert(leftBars.every(([left,right,width])=>left>=0&&right<=width),JSON.stringify(leftBars))
      const picker = page.locator('#frame-list')
      const frameDetails = picker.locator(':scope > summary')
      assert.equal(await frameDetails.textContent(),'Frame details')
      await frameDetails.click()
      await input.fill('major 18446744073709551609\nalpha;leaf 1\nbeta;leaf 1')
      assert.equal(await frameDetails.evaluate(element=>element.parentElement.open),true)
      assert.equal(await page.locator('#pick1').textContent(),'100.0% · total 18446744073709551609 · self 18446744073709551609 · major')
      assert.equal(await page.locator('#pick3').textContent(),'0.0% · total 1 · self 1 · alpha;leaf')
      assert.equal(await page.locator('#pick5').textContent(),'0.0% · total 1 · self 1 · beta;leaf')
      assert.equal(await page.locator('#pick3').isVisible(),true)
      assert.equal(await page.locator('#pick5').isVisible(),true)
      await input.fill('one;two 4\none 6')
      assert.equal(await page.locator('#pick5').isVisible(),false)
      await page.locator('#bar1').focus()
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(()=>document.activeElement.id),'bar2')
      await page.locator('#bar1').hover()
      assert.equal(await page.locator('#tip1').isVisible(),false)
      assert.equal(await page.locator('#tip2').isVisible(),true)
      await page.mouse.move(0,0)
      assert.equal(await page.locator('#tip2').isVisible(),true)
      const skip = page.getByRole('button',{name:'Skip graph'})
      await skip.press('Space')
      assert.equal(await skip.getAttribute('aria-pressed'),'true')
      await page.keyboard.press('Tab')
      assert.equal(await frameDetails.evaluate(node=>node===document.activeElement),true)
      await input.fill('major 4\nalpha;leaf 2\nbeta;leaf 1')
      const tabStops = await page.locator('#graph > span:visible').evaluateAll(bars=>bars.map(bar=>bar.tabIndex))
      assert.deepEqual(tabStops,[-1,-1,-1,-1,-1])
      await input.fill('main 18446744073709551616')
      assert.equal(await page.locator('#hint').textContent(),'Line 1 exceeds the 64-bit sample limit.')
      assert.equal(await page.locator('#graph > span:visible').count(),0)
      assert.equal(await page.locator('#frame-list').isVisible(),false)
      const restore = page.getByRole('button',{name:'Restore sample'})
      await skip.focus()
      await page.keyboard.press('Tab')
      assert.equal(await restore.evaluate(node=>node===document.activeElement),true)
      await page.keyboard.press('Tab')
      assert.equal(await input.evaluate(node=>node===document.activeElement),true)
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Enter')
      assert.equal(await input.inputValue(),sample)
      assert.match(await page.locator('#status').textContent(),/^Samples 1000/)
      assert(await bar.evaluate(element=>element===document.getElementById('bar1')))
      assert.equal(await page.locator('#bar1').evaluate(node=>node.tabIndex),-1)
      await skip.press('Enter')
      assert.equal(await skip.getAttribute('aria-pressed'),'false')
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(()=>document.activeElement.id),'bar1')
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
      if (capture) {
        await page.getByRole('link',{name:'Record stacks',exact:true}).click()
        assert.equal(new URL(page.url()).hash,'#profile')
        const guide = page.locator('details[open]:has(> #profile:focus)')
        const graph = guide.getByRole('link',{name:'flame graph',exact:true})
        await graph.waitFor()
        assert.equal(await graph.evaluate(link=>link.href),url)
      }
      assert.deepEqual(errors,[])
      console.log(`SITE_FLAME_OK width=${width} offline=${url.startsWith('file:')} profile=${!!capture}`)
    } finally { await page.close() }
  }
}
