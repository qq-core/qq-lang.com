const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const windowsPath = '& "$HOME\\.qq\\bin\\qq.exe"'

async function buildButton(page,compiler) {
  await page.waitForLoadState()
  const section = page.locator('details:has(> #build-an-executable)')
  const command = compiler+' build --release'
  assert.deepEqual(await section.locator('code.command').allTextContents(),[command])
  const button = section.locator('.clip button')
  assert.equal(await button.getAttribute('aria-label'),'Copy '+command)
  return button
}

module.exports = async function install(page) {
  const file = pathToFileURL(path.join(__dirname,'..','out','install.html'))
  await page.goto(new URL('download.html',file).href)
  const release = page.getByRole('link',{name:'Release notes',exact:true})
  const version = (await page.textContent('h1')).replace('Download qq ','')
  assert.equal(await release.getAttribute('href'),'https://github.com/qq-core/qq/releases/tag/'+version)
  const changes = page.locator('#changes')
  if (version === 'v0.8.25' && !fs.existsSync(path.join(__dirname,'..','out','.preview'))) {
    await changes.getByRole('link',{name:'qq api-check'}).press('Enter')
    await page.locator('#compare-public-apis:target').waitFor()
    assert.match(await page.textContent('article'),/qq api-check --baseline api.json provider.qq/)
  } else assert.equal(await changes.count(),0)
  await page.goto(file.href)
  const launcher = page.getByRole('link',{name:'installed v0.8.21 launcher',exact:true})
  if (await page.locator('h1').textContent() === 'Install qq v0.8.21') {
    assert(await launcher.isVisible(),'The v0.8.21 macOS workaround is missing')
    assert.equal(await launcher.getAttribute('href'),'https://github.com/qq-core/qq/issues/49')
    assert.match(await launcher.locator('..').textContent(),/DYLD_LIBRARY_PATH.*\.\/bin\/qq.*Apple Silicon SDK/)
  } else assert.equal(await launcher.count(),0)
  const first = page.locator('#first-program')
  await page.check('#ci')
  assert.equal(await first.evaluate(a=>a.search),'?mode=ci','Let a new device detect its own system')
  const mac = page.locator('[data-os=macos]')
  const system = await mac.getAttribute('aria-pressed') === 'true' ? 'macos' : 'linux'
  file.search = 'os=windows&mode=ci&from=guide'
  file.hash = 'updates'
  await page.goto(file.href)
  assert.match(await page.textContent('#commands'),/-Json/)
  assert.equal(await first.evaluate(a=>a.search),'?os=windows&mode=ci')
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
  assert.equal(await first.evaluate(a=>a.search),'?os='+system+'&mode=ci')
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
  const check = page.locator('#setup-note code')
  assert.deepEqual(await check.allTextContents(),['qq --version','~/.qq/bin/qq'])
  await page.check('#ci')
  assert.deepEqual(await check.allTextContents(),['~/.qq/bin/qq --version'])
  console.log('SITE_INSTALL_URL_OK downloaded installer choices survive a new tab')

  file.search = 'os=windows&mode=ci'
  file.hash = 'first'
  await page.goto(file.href)
  const learn = new URL('learn.html#first',file)
  const program = page.getByRole('link',{name:'run your first program',exact:true})
  assert.equal(await page.locator('#starter').count(),0)
  const qq = windowsPath
  const hint = page.locator('#guide-command')
  assert.equal(await page.getByRole('link',{name:'write your first test',exact:true}).evaluate(a=>a.search),file.search)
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
  const writeTest = page.getByRole('link',{name:'write a test',exact:true})
  await writeTest.press('Enter')
  await page.locator('#write-and-test-a-program:target').waitFor()
  assert.equal(new URL(page.url()).search,'?os=windows&mode=ci')
  const guideCommands = page.locator('article code.command').first()
  assert.equal(await guideCommands.textContent(),['check','run -t interp','test -t interp'].map(args=>qq+' '+args+' limit.qq').join('\n'))
  await buildButton(page,qq)
  const bash = await page.locator('article code.language-sh').allTextContents()
  assert(bash.includes('~/.qq/bin/qq run -t interp lines.qq < names.txt'))
  assert(bash.includes('~/.qq/bin/qq run -t native distance.qq'))
  assert(bash.every(line=>line.startsWith('~/.qq/bin/qq ')))
  assert.equal(await page.locator('article').getByRole('link',{name:'install qq',exact:true}).evaluate(a=>a.search),file.search)
  assert.equal(await page.locator('a[aria-current=page]').evaluate(a=>a.search),file.search)
  const lookup = page.locator('article code').filter({hasText:'doc std/str.split_once'})
  const windows = await lookup.textContent()
  assert.equal(windows,qq+' doc std/str.split_once')
  await page.goBack()
  assert.equal(await page.textContent('#starter'),starter)
  await page.locator('[data-os=linux]').press('Enter')
  await writeTest.press('Enter')
  await page.locator('#write-and-test-a-program:target').waitFor()
  assert((await guideCommands.textContent()).startsWith('~/.qq/bin/qq check limit.qq'))
  await buildButton(page,'~/.qq/bin/qq')
  const linux = await lookup.textContent()
  assert.equal(linux,'~/.qq/bin/qq doc std/str.split_once')
  await page.goto(new URL('library.html',file).href)
  for (const query of [windows,linux]) {
    await page.locator('#filter').fill(query)
    assert.deepEqual(await page.locator('#modules dl>div:visible').evaluateAll(rows=>rows.map(row=>row.id)),['str.split_once'])
  }
  console.log('SITE_INSTALL_LEARN_OK the first project keeps the Windows and CI choices after visiting the Guide')
}

// Let the Guide load before the installer chooses its compiler path.
module.exports.checkGuideCopy = async function checkGuideCopy(page,guide) {
  let release
  const pending = new Promise(resolve=>{ release = resolve })
  await page.addInitScript(()=>{
    document.addEventListener('load',event=>{
      if (/\/docs\.js\b/.test(event.target.src)) window.docsReady = true
    },true)
  })
  await page.route(/\/install\.js\b/,async route=>{ await pending; await route.continue() })
  try {
    await page.goto(guide+'?os=windows&mode=ci#build-an-executable',{waitUntil:'commit'})
    await page.waitForFunction(()=>window.docsReady)
  } finally { release() }
  const button = await buildButton(page,windowsPath)
  await button.press('Enter')
  const command = windowsPath+' build --release'
  await page.waitForFunction(text=>window.copied===text,command)
  assert.equal(await page.getByRole('status').textContent(),'Copied '+command)
}
