const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async function install(page) {
  const file = pathToFileURL(path.join(__dirname,'..','out','install.html'))
  await page.goto(file.href)
  const launcher = page.getByRole('link',{name:'installed v0.8.21 launcher',exact:true})
  if (await page.locator('h1').textContent() === 'Install qq v0.8.21') {
    assert(await launcher.isVisible(),'The v0.8.21 macOS workaround is missing')
    assert.equal(await launcher.getAttribute('href'),'https://github.com/qq-core/qq/issues/49')
    assert.match(await launcher.locator('..').textContent(),/DYLD_LIBRARY_PATH.*\.\/bin\/qq.*Apple Silicon SDK/)
  } else assert.equal(await launcher.count(),0)
  const mac = page.locator('[data-os=macos]')
  const system = await mac.getAttribute('aria-pressed') === 'true' ? 'linux' : 'macos'
  file.search = 'os=windows&mode=ci&from=guide'
  file.hash = 'updates'
  await page.goto(file.href)
  assert.match(await page.textContent('#commands'),/-Json/)
  const entries = await page.evaluate(()=>history.length)
  await page.locator('[data-os='+system+']').press('Space')
  const saved = new URL(page.url())
  assert.equal(saved.pathname,file.pathname)
  assert.equal(saved.hash,'#updates')
  assert.deepEqual(Object.fromEntries(saved.searchParams),{os:system,mode:'ci',from:'guide'})
  assert.equal(await page.evaluate(()=>history.length),entries)
  const download = page.getByRole('link',{name:'Download an archive',exact:true})
  await page.evaluate(()=>{window.installPage=true})
  await Promise.all([page.waitForURL(url=>url.hash==='#downloads'),download.press('Enter')])
  assert.equal(page.url(),new URL('#downloads',saved).href)
  assert.equal(await page.evaluate(()=>window.installPage),true)
  await page.goBack()
  assert.equal(page.url(),saved.href)
  assert.equal(await page.locator('#first-program').evaluate(a=>a.search),'?os='+system+'&mode=ci')
  const commands = await page.textContent('#commands')
  // A user pasting into fish needs the whole script to reach sh as one argument.
  assert.match(commands,/^sh -c '[^']+'$/)
  assert.match(commands,/--json/)
  const fresh = await page.context().browser().newPage({userAgent:'Mozilla/5.0 (Android 13; Mobile)',viewport:{width:320,height:740}})
  async function checkLargeText(selector) {
    await fresh.addStyleTag({content:selector+'{font-size:48px}'})
    assert(await fresh.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),selector+' should fit at large text sizes')
  }
  async function checkCommands(count) {
    const panels = fresh.locator('.shell pre:visible')
    assert.equal(await panels.count(),count)
    await fresh.evaluate(()=>document.fonts.ready.then(()=>true))
    const fits = () => panels.evaluateAll(blocks=>blocks.every(pre=>pre.clientWidth && pre.scrollWidth<=pre.clientWidth))
    assert(await fits(),'Commands should fit at 320px')
    const url = fresh.getByText('https://qq-lang.com/install.')
    assert(await url.evaluate(el=>{
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getClientRects().length===1
    }),'Keep the installer URL on one line at 320px')
    await checkLargeText('.shell pre[id]')
    assert(await fits(),'Long commands should wrap at large text sizes')
  }
  try {
    await fresh.goto(saved.href)
    assert.equal(await fresh.textContent('#commands'),commands)
    await checkCommands(1)
    await checkLargeText('#update-commands code')
    await fresh.goto(new URL('learn.html?mode=ci#first',file).href)
    const result = fresh.locator('#first .fine')
    assert(await fresh.locator('#starter').isHidden())
    assert(await result.isHidden())
    assert(await fresh.locator('.choose-os').isVisible())
    const command = fresh.locator('#guide-command')
    assert(await command.isHidden())
    await fresh.locator('[data-os=linux]').press('Enter')
    assert(await fresh.locator('#starter').isVisible())
    assert(await result.isVisible())
    assert(await fresh.locator('.choose-os').isHidden())
    assert(await command.isVisible())
    assert.equal(await command.textContent(),'~/.qq/bin/qq')
    await checkLargeText('.course .fine')
    await fresh.locator('[data-os=windows]').press('Enter')
    await checkCommands(2)
    await fresh.uncheck('#ci')
    assert(await command.isHidden())
  } finally { await fresh.close() }
  await page.uncheck('#ci')
  assert.equal(new URL(page.url()).searchParams.get('mode'),null)
  console.log('SITE_INSTALL_URL_OK downloaded installer choices survive a new tab')

  file.search = 'os=windows&mode=ci'
  file.hash = 'first'
  await page.goto(file.href)
  const learn = new URL('learn.html#first',file)
  const program = page.getByRole('link',{name:'run your first program',exact:true})
  assert.equal(await page.locator('#starter').count(),0)
  const qq = '& "$HOME\\.qq\\bin\\qq.exe"'
  const hint = page.locator('#guide-command')
  assert(await hint.isVisible())
  assert.equal(await hint.textContent(),qq)
  await Promise.all([
    page.waitForURL(url=>url.pathname===learn.pathname && url.hash===learn.hash),
    program.press('Enter')
  ])
  assert(await page.locator('#ci').isChecked())
  assert.equal(await page.locator('[data-os=windows]').getAttribute('aria-pressed'),'true')
  const starter = await page.textContent('#starter')
  assert.equal(starter,[qq+' init hello','Set-Location hello',qq+' t -t interp',qq+' run -t interp -- hello'].join('\n'))
  assert.equal(await hint.textContent(),qq)
  await page.locator('#first a[href="guide.html#write-and-test-a-program"]').press('Enter')
  await page.locator('#write-and-test-a-program:target').waitFor()
  await page.goBack()
  assert.equal(await page.textContent('#starter'),starter)
  console.log('SITE_INSTALL_LEARN_OK the first project keeps the Windows and CI choices after visiting the Guide')
}
