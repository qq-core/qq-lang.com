const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

module.exports = async function install(page) {
  const file = pathToFileURL(path.join(__dirname,'..','out','install.html'))
  await page.goto(file.href)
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
}
