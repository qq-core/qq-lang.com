const assert = require('node:assert/strict')

async function checkSource(examples) {
  await examples.first().waitFor()
  const problems = await examples.evaluateAll(async blocks=>{
    await document.fonts.ready
    const selection = getSelection()
    const range = document.createRange()
    function splitName(code) {
      const nodes = document.createTreeWalker(code,NodeFilter.SHOW_TEXT)
      while (nodes.nextNode()) {
        const node = nodes.currentNode
        for (const word of node.data.matchAll(/--[\w-]*|\w{2,}/g)) {
          range.setStart(node,word.index)
          range.setEnd(node,word.index+word[0].length)
          if (range.getClientRects().length>1) return true
        }
      }
      return false
    }
    return blocks.filter(code=>{
      const box = code.closest('pre,p,li')
      selection.selectAllChildren(code)
      const text = selection.toString()
      selection.removeAllRanges()
      return !box.clientWidth || box.scrollWidth>box.clientWidth || text!==code.textContent || splitName(code)
    }).map(code=>code.textContent)
  })
  assert.deepEqual(problems,[],'Keep names and flags on one line and preserve the selected source')
}

async function checkPunctuation(article) {
  const endings = await article.locator('li code').evaluateAll(items=>{
    const range = document.createRange()
    function character(node,index) {
      range.setStart(node,index)
      range.setEnd(node,index+1)
      return range.getBoundingClientRect()
    }
    return items.filter(code=>code.textContent.endsWith('}') && code.nextSibling?.data?.startsWith('.')).map(code=>{
      return character(code.lastChild,code.lastChild.length-1).bottom>character(code.nextSibling,0).top
    })
  })
  assert(endings.length && endings.every(Boolean),'Keep the period with the closing brace of a JSON object')
}

async function checkEditorSource(article,zed) {
  const tests = article.locator('details[open]:has(> #extension-test)')
  await checkSource(tests.locator('pre code'))
  await checkSource(tests.locator('p code').filter({hasText:/^editors\/vscode$/}))

  // Previews without a local release tag omit the optional editor packages.
  const bundle = '~/.local/share/zed/extensions/installed/qq'
  const install = article.locator('p code').filter({hasText:bundle})
  assert.equal(await article.locator('h3#zed').count(),Number(zed),'Zed setup must match the link on Docs')
  assert.deepEqual(await install.allTextContents(),zed ? [bundle] : [])
  if (zed) await checkSource(install)
}

module.exports = {checkSource,checkPunctuation,checkEditorSource}
