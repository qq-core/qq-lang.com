const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async function inputLimits(browser, origin) {
  const out = path.join(__dirname,'..','out')
  const downloaded = pathToFileURL(path.join(out,'play.html')).href
  for (const route of [origin+'/play/',origin+'/offline/play.html',downloaded]) {
    const file = route === downloaded
    const page = await browser.newPage()
    let temp
    let compilerRequests = 0, unavailable = true
    const loads = async () => file ? page.locator('script[src$="local-compiler.js"]').count() : compilerRequests
    try {
      if (!file) await page.route(/\/(?:compiler(?:-characters)?\.wasm|worker\.js)(?:\?|$)/,route=>{
        compilerRequests++
        return unavailable ? route.fulfill({status:503}) : route.continue()
      })
      if (file) {
        // File requests can skip route interception. Leave the navigation script out of this copy.
        temp = fs.mkdtempSync(path.join(os.tmpdir(),'qq-offline-'))
        fs.cpSync(out,temp,{recursive:true,filter:name=>path.basename(name)!=='site.js'})
        await page.goto(pathToFileURL(path.join(temp,'play.html')).href)
        assert.equal(await page.evaluate(()=>typeof copy),'undefined')
      } else await page.goto(route)
      const edit = page.locator('#source'), run = page.locator('#run')
      const start = 'main() uses io:\n puts("accepted")\n//'
      const left = 16384 - Buffer.byteLength(start)
      const exact = start + 'a'.repeat(left%2) + 'é'.repeat(left>>1)
      await edit.fill(exact)
      await edit.press('End')
      await page.keyboard.insertText('a')
      const edited = await edit.inputValue()
      assert.equal(Buffer.byteLength(edited),16385)
      assert(edited.length<16384)
      async function output() {
        await run.click()
        await page.locator('#run:not(.busy)').waitFor()
        return page.locator('#out').textContent()
      }
      assert.equal(await output(),'Source is limited to 16 KiB.')
      assert.equal(await edit.inputValue(),edited)
      assert.deepEqual(await page.evaluate(async ()=>[
        (await runProgram('main() int: 0',{arg:'🍐'.repeat(4097)})).stderr,
        (await runProgram(Array(4).fill('// '+'a'.repeat(17000)))).stderr,
        (await runProgram(Array(4).fill('// '+'é'.repeat(8192)))).stderr
      ]),[
        'Program input is limited to 16 KiB.',
        'The four qq files are limited to 64 KiB in total.',
        'The four qq files are limited to 64 KiB in total.'
      ])
      assert.equal(await loads(),0)
      unavailable = false
      await edit.fill(exact)
      assert.equal(await output(),'accepted')
      assert(await loads()>0)
      assert.deepEqual(await page.evaluate(async ()=>{
        // The imported function needs the final digit at byte 65536.
        function full(module,index) {
          const files=[`main() int: ${module}.last()`,'','','']
          const end='\nlast() int: 1'
          files[index]='//'
          const bytes=new TextEncoder().encode(files.join('')+end).length
          files[index]+=' '.repeat(65536-bytes)+end
          return files
        }
        const exact=await runProgram(full('sound',3))
        const game=full('art',2)
        const emptyLast=await runProgram(game)
        game[3]=' '
        const over=await runProgram(game)
        return [exact.ok,emptyLast.ok,over.stderr]
      }),[true,true,'The four qq files are limited to 64 KiB in total.'])
      console.log('SITE_INPUT_LIMIT_OK '+route+' rejects input before compiler downloads and accepts the exact source limit')
    } finally {
      await page.close()
      if (temp) fs.rmSync(temp,{recursive:true,force:true})
    }
  }
}
