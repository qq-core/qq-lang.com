const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

const sections = ['core-design-principles','types','declarations','statements--expressions',
  'builtins--runtime','ecosystem--package-manager','trusted-base--threat-model','compilers--targets']

module.exports = async (browser, origin, root=path.resolve(__dirname,'..')) => {
  const offline = pathToFileURL(path.join(root,'out','docs.html'))
  for (const [docs, reference, width] of [[origin+'/docs/',origin+'/reference/',1280],
    [offline.href,new URL('reference.html',offline).href,320]]) {
    const page = await browser.newPage({viewport:{width,height:800}})
    try {
      const article = page.getByRole('article')
      await page.goto(docs)
      await article.getByRole('link',{name:'Supported targets',exact:true}).press('Enter')
      await page.waitForURL(reference+'#compilers--targets')
      await article.locator('#compilers--targets:target').waitFor()
      const headings = await article.locator('h2[id]').evaluateAll(nodes=>nodes.map(node=>node.id))
      assert.deepEqual(headings.filter(id=>sections.includes(id)),sections,'Reference section order')
      const rail = page.locator('details.contents')
      if (await rail.getAttribute('open')===null) await rail.locator('summary').press('Enter')
      const contents = rail.getByRole('navigation',{name:'On this page'})
      const links = await contents.getByRole('link').evaluateAll(nodes=>nodes.map(node=>node.hash.slice(1)))
      assert.deepEqual(links,headings,'The contents rail follows the article')
      await contents.getByRole('link',{name:'Design principles',exact:true}).press('Enter')
      await page.waitForURL(reference+'#core-design-principles')
      await article.locator('#core-design-principles:target').waitFor()
    } finally { await page.close() }
  }
  console.log('Reference headings and contents links follow reading order online and offline.')
}
