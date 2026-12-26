const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async function diagnosticPosition(browser,origin) {
  const routes = [origin+'/play/',origin+'/offline/play.html',pathToFileURL(path.join(__dirname,'../out/play.html')).href]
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
      async function run(line, right=false) {
        await source.fill(prelude+line+'\n')
        await page.locator('#run').click()
        await jump.waitFor()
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
      await run(padding+';\tmissing_name() // '+'x'.repeat(120))
      const right=await follow()
      assert.equal(right.selected,'missing_name')
      assert(right.focused && right.visible && right.x>0,JSON.stringify(right))
      const alreadyVisible = await source.evaluate(el=>{el.scrollLeft-=24;return el.scrollLeft})
      assert.deepEqual(await follow(),{selected:'missing_name',focused:true,x:alreadyVisible,visible:true})
      await run(' missing_name();'+padding,true)
      assert.deepEqual(await follow(),{selected:'missing_name',focused:true,x:0,visible:true})
      assert.deepEqual(errors,[])
      console.log(`SITE_DIAGNOSTIC_POSITION_OK route=${new URL(url).pathname}`)
    } finally { await page.close() }
  }
}
