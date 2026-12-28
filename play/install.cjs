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
  const commands = await page.textContent('#commands')
  assert.match(commands,/--json/)
  const fresh = await page.context().browser().newPage()
  try {
    await fresh.goto(saved.href)
    assert.equal(await fresh.textContent('#commands'),commands)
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
  await Promise.all([
    page.waitForURL(url=>url.pathname===learn.pathname && url.hash===learn.hash),
    program.press('Enter')
  ])
  assert(await page.locator('#ci').isChecked())
  assert.equal(await page.locator('[data-os=windows]').getAttribute('aria-pressed'),'true')
  const starter = await page.textContent('#starter')
  assert.match(starter,/& "\$HOME\\\.qq\\bin\\qq\.exe" init hello/)
  assert.match(starter,/^Set-Location hello$/m)
  console.log('SITE_INSTALL_LEARN_OK the first project keeps the Windows and CI choices')
}
