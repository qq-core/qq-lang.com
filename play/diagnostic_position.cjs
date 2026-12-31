const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async function diagnosticPosition(browser,origin,hosted) {
  const routes = [origin+'/play/',origin+'/offline/play.html',pathToFileURL(path.join(__dirname,'../out/play.html')).href]
  if (hosted === 'public') {
    const page = await browser.newPage()
    try {
      await page.goto(routes[0])
      // A tab opened before a release can still request both old URLs.
      const prefix = ' puts("café 🍐"); '
      const assets = []
      page.on('request',request=>{
        const url = new URL(request.url())
        if (/\/(?:compiler[^/]*\.wasm|(?:run-)?worker\.js)$/.test(url.pathname)) assets.push(url.pathname)
      })
      const result = await page.evaluate(line => {
        browserFiles['compiler.wasm'] = 'compiler.wasm?v=48718769f813'
        browserFiles['worker.js'] = 'worker.js?v=44e5ef781632'
        return runProgram('main() uses io:\n'+line+'missing_name()\n')
      },prefix)
      assert.deepEqual(assets.sort(),['/compiler.wasm','/worker.js'])
      assert(result.byteColumns)
      const column = Buffer.byteLength(prefix)+1
      assert(result.stderr.startsWith('main.qq:2:'+column+': error[E108]'),result.stderr)
      console.log('SITE_OPEN_TAB_OK the earlier URLs report the right column after a multibyte character')
    } finally { await page.close() }
  }
  for (const url of routes) {
    const page = await browser.newPage({viewport:{width:375,height:700}})
    const errors = []
    page.on('pageerror',error=>errors.push(error.message))
    try {
      await page.goto(url)
      await page.evaluate(()=>document.fonts.ready.then(()=>{}))
      const source = page.locator('#source'), jump = page.locator('#out button')
      const prelude = 'main() uses io:\n'+'\n'.repeat(14)
      const padding = ' puts("café 🍐 '+'x'.repeat(220)+'")'
      async function run(text) {
        await source.fill(text)
        assert.equal(await jump.count(),0)
        await page.locator('#run').click()
        await page.locator('#run:not(.busy)').waitFor()
        return page.textContent('#out')
      }
      async function position(line, right=false) {
        await run(prelude+line+'\n')
        await source.evaluate((el,right)=>{
          el.setSelectionRange(0,0)
          el.scrollTop=0
          el.scrollLeft=right ? el.scrollWidth : 0
        },right)
      }
      async function follow() {
        await jump.press('Enter')
        return await page.evaluate(()=>{
          const el=document.getElementById('source'), view=el.getBoundingClientRect()
          const token=[...document.querySelectorAll('#syntax .fn')].find(node=>node.textContent==='missing_name')
          const rect=token.getBoundingClientRect()
          return {
            selected:el.value.slice(el.selectionStart,el.selectionEnd),
            focused:document.activeElement===el,
            x:el.scrollLeft,
            visible:rect.left>=view.left-1 && rect.right<=view.left+el.clientWidth+1 &&
              rect.top>=view.top-1 && rect.bottom<=view.top+el.clientHeight+1
          }
        })
      }
      await position(padding+';\tmissing_name() // '+'x'.repeat(120))
      const right=await follow()
      assert.equal(right.selected,'missing_name')
      assert(right.focused && right.visible && right.x>0,JSON.stringify(right))
      const alreadyVisible = await source.evaluate(el=>{el.scrollLeft-=24;return el.scrollLeft})
      assert.deepEqual(await follow(),{selected:'missing_name',focused:true,x:alreadyVisible,visible:true})
      await position(' missing_name();'+padding,true)
      assert.deepEqual(await follow(),{selected:'missing_name',focused:true,x:0,visible:true})

      async function explanation(code,slug) {
        const help = page.getByRole('link',{name:'Explain '+code+' in a new tab'})
        const [tab] = await Promise.all([page.waitForEvent('popup'),help.first().press('Enter')])
        try {
          const path = slug+'.html#'+code
          await tab.waitForURL(url===routes[0] ? origin+'/'+slug+'/#'+code : new URL(path,url).href)
          await tab.locator('article :is(td,li) code#'+code+':target').waitFor()
        } finally { await tab.close() }
        return help
      }
      // A parser error is listed only in Stability, in a list or table depending on the edition.
      const syntax = await run('main() uses io: puts(\n')
      assert.match(syntax,/error\[E010\]/)
      await explanation('E010','stability')
      assert.equal(await page.textContent('#out'),syntax)
      const pair = await run('main() uses io:\n puts("café 🍐"); miss_first()\n miss_second()\n')
      const labels = pair.split('\n').map(line=>line.split(': ',1)[0])
      assert.equal(labels.length,2,pair)
      assert.deepEqual(await jump.allTextContents(),labels)
      const help = await explanation('E108','reference')
      assert.deepEqual(await help.allTextContents(),['E108','E108'])
      assert.equal(await page.textContent('#out'),pair)
      await page.locator('[data-example=packet]').press('Enter')
      await page.locator('[data-example=links]').press('Enter')
      const selected = await page.evaluate(()=>{
        const range = document.createRange(), selection = getSelection()
        range.selectNodeContents(document.getElementById('out'))
        selection.removeAllRanges()
        selection.addRange(range)
        const text = selection.toString()
        selection.removeAllRanges()
        return text
      })
      assert.equal(selected,await page.evaluate(()=>current.log.value))
      assert.deepEqual(await help.allTextContents(),['E108','E108'])
      for (const [i,word] of ['miss_first','miss_second'].entries()) {
        await jump.nth(i).press('Enter')
        assert.equal(await source.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),word)
      }

      // Even standard error can contain ordinary program text that looks like a location.
      const failed = await run('main()!bad uses io:\n eputs("main.qq:1:2: error[E108]: example")\n fail bad\n')
      assert.match(failed,/^main\.qq:1:2: error\[E108\]: example\nUnhandled qq error /)
      assert.equal(await page.locator('#out button,#out a').count(),0)
      assert.deepEqual(errors,[])
      console.log(`SITE_DIAGNOSTIC_POSITION_OK route=${new URL(url).pathname}`)
    } finally { await page.close() }
  }
}
