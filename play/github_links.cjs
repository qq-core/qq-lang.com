const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const {checkGitHubLinks,releaseFiles,requireReleaseCheckout} = require('../src/github_links.cjs')

const repo = 'https://github.com/qq-core/qq/'
const raw = 'https://raw.githubusercontent.com/qq-core/qq/'
function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'qq-site-links-'))
  t.after(() => fs.rmSync(tmp,{recursive:true,force:true}))
  const source = path.join(tmp,'source'), output = path.join(tmp,'public')
  fs.mkdirSync(path.join(source,'std'),{recursive:true})
  fs.mkdirSync(output)
  fs.writeFileSync(path.join(source,'std','some file.qq'),'')
  const check = (revision,...urls) => {
    fs.writeFileSync(path.join(output,'guide.html'),urls.map(url=>`<a href="${url}">Go</a>`).join('\n'))
    return checkGitHubLinks(output,source,revision,'v0.8.19')
  }
  return {source,check}
}

test('file and directory links resolve in the pinned revision',t => {
  const {source,check} = fixture(t)
  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  git('init','-q')
  git('add','std')
  const revision = git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',git('write-tree'),'-m','Fixture')
  fs.writeFileSync(path.join(source,'std','new.qq'),'')
  const blob = repo+'blob/'+revision+'/', tree = repo+'tree/'+revision+'/'
  assert.equal(check(revision,blob+'std/some%20file.qq#L1',tree+'std/',repo+'blob/v0.8.19/std/missing-locally.qq'),3)
  assert.equal(check(revision,raw+revision+'/std/some%20file.qq'),1)
  assert.throws(() => check(revision,raw+revision+'/std/new.qq'),/Broken qq GitHub URL/)
  assert.throws(() => check(revision,blob+'std/new.qq'),/Broken qq GitHub URL/)
  const encoded = '%'+revision.charCodeAt(0).toString(16)+revision.slice(1)
  assert.throws(() => check(revision,repo+'blob/'+encoded+'/std/new.qq'),/Broken qq GitHub URL/)
  assert.throws(() => check(revision,tree+'std/some%20file.qq'),/Broken qq GitHub URL/)
  const older = repo+'blob/'+revision.slice(0,-1)+(revision.endsWith('a') ? 'b' : 'a')+'/std/some%20file.qq'
  assert.throws(() => check(revision,older),/Broken qq GitHub URL/)
  fs.writeFileSync(path.join(source,'.git','shallow'),revision+'\n')
  assert.equal(check(revision,older),1)
  assert.throws(() => check(revision,blob+'std/new.qq'),/Broken qq GitHub URL/)
})

test('a source archive checks the release it contains',t => {
  const {check} = fixture(t)
  const revision = 'v0.8.19', blob = repo+'blob/'+revision+'/'
  assert.equal(check(revision,blob+'std/some%20file.qq'),1)
  assert.throws(() => check(revision,blob+'std/missing.qq'),/Broken qq GitHub URL/)
})

test('the Language Guide renders independently of the downloadable cheatsheet',t => {
  const {source} = fixture(t)
  const {docs} = require('../src/markdown.cjs')
  const {guide} = require('../src/guides.cjs')
  const guides = ['ai.txt','llms.txt','skills/qq/SKILL.md']
  const frontmatter = '---\r\nname: qq\r\n# Skill metadata\r\n---\r\n\r\n'
  const body = 'Use the same SDK as your project.'
  for (const file of ['SPEC.md','STABILITY.md','CONTRIBUTING.md','examples/README.md',
    'editors/vscode/README.md',...guides]) {
    const target = path.join(source,file)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    const text = file === guides[2] ? frontmatter+'# Working in qq\r\n\r\n'+body+'\r\n' : '# Guide\n\n'+body+'\n'
    fs.writeFileSync(target,text)
  }
  const build = preview => {
    const saved = new Map()
    const pages = docs(source,{},'https://qq-lang.com/',(file,text)=>saved.set(file,text),preview)
    const page = pages.find(page=>page.slug==='guide')
    const walkthrough = guide(page,{html:String,version:'v0.8.21'})
    assert.match(walkthrough,/<figcaption>Listing 1[.] Read one timing from a log<\/figcaption>/)
    assert(!walkthrough.includes(body),'Cheatsheet prose does not appear in the Language Guide')
    return {saved,notice:page.notice}
  }
  const release = build(false), preview = build(true)
  assert.equal(release.notice,'')
  assert.match(preview.notice,/^This preview documents /)
  for (const file of guides) {
    const skill = file === guides[2]
    const eol = skill ? '\r\n' : '\n'
    const heading = skill ? frontmatter+'# Working in qq' : '# Guide'
    const releaseText = release.saved.get(file)
    assert(releaseText.startsWith(heading+eol+eol+body+eol),file)
    assert(!releaseText.includes(preview.notice),file)
    const tail = releaseText.slice(heading.length)
    assert.equal(preview.saved.get(file),heading+eol+eol+preview.notice+tail,file)
  }
})

test('the release build requires the tag and a clean checkout',t => {
  const {source} = fixture(t)
  const release = 'v0.8.21', file = path.join(source,'std','some file.qq')
  const requireTag = () => requireReleaseCheckout(source,release)
  assert.throws(requireTag,/needs a Git checkout/)

  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  git('init','-q')
  git('add','std')
  const snapshot = () => git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',git('write-tree'),'-m','Fixture')
  const revision = snapshot()
  git('update-ref','HEAD',revision)
  git('update-ref','refs/heads/'+release,revision)
  assert.throws(requireTag,/needs a Git checkout/)
  git('update-ref','refs/tags/'+release,revision)
  assert.equal(requireTag(),revision)

  fs.writeFileSync(file,'changed')
  assert.throws(requireTag,/clean checkout/)
  git('add','std')
  assert.throws(requireTag,/clean checkout/)
  git('update-ref','HEAD',snapshot())
  assert.throws(requireTag,/Check out v0\.8\.21/)
  git('checkout','-q','--detach',revision)
  fs.writeFileSync(path.join(source,'std','new.qq'),'')
  assert.throws(requireTag,/clean checkout/)
})

test('the Book uses the release file list even when local previews are ignored',t => {
  const {source} = fixture(t)
  const {loadBook} = require('../src/book.cjs')
  const release = 'v0.8.21'
  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  git('init','-q')
  git('add','std')
  fs.writeFileSync(path.join(source,'.git/info/exclude'),'/docs/book/\n')
  const book = 'docs/book'
  fs.cpSync(path.join(__dirname,'fixtures/book'),path.join(source,book),{recursive:true})
  const tag = () => {
    const tree = git('write-tree')
    const revision = git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',tree,'-m','Fixture')
    git('update-ref','HEAD',revision)
    git('update-ref','refs/tags/'+release,revision)
    assert.equal(requireReleaseCheckout(source,release),revision)
    return releaseFiles(source,release).read
  }

  assert.equal(loadBook(source,tag()),null)
  assert.equal(loadBook(source).tracked,false)
  git('add','-f',book+'/SUMMARY.json',book+'/README.md')
  const incomplete = tag()
  assert.throws(() => loadBook(source,incomplete),/Book file is missing: docs\/book\/ownership[.]md/)
  git('add','-f',book)
  const read = tag()
  const edition = loadBook(source,read)
  assert.equal(edition.chapters.length,2)
  assert.equal(loadBook(source).tracked,true)
  fs.appendFileSync(path.join(source,book,'README.md'),'\nDraft sentence.\n')
  assert.equal(loadBook(source).tracked,false)
  assert.equal(loadBook(source,read).index.source,edition.index.source)
  assert.match(loadBook(source).index.source,/Draft sentence[.]/)
})

test('optional editor instructions require a Git tag and DAP needs a working command',t => {
  const {source} = fixture(t)
  const release = 'v0.8.21'
  const {debugLink,debugPackageLinks,releaseEditors} = require('../src/editor-integrations.cjs')
  for (const file of ['editors/nvim/README.md','editors/nvim/lua/qq/init.lua','editors/README.md',
    'editors/nvim/lua/qq/dap.lua','editors/zed/README.md','editors/zed/extension.toml','editors/zed/build.py',
    'editors/zed/debug_adapter_schemas/qq.json','editors/sublime/README.md','editors/sublime/qq.sublime-syntax',
    'editors/sublime/.python-version','selfhost/src/cli_dap.qq','docs/debugging.md','editors/vscode/debug.js']) {
    const target = path.join(source,file)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.writeFileSync(target,'')
  }
  fs.writeFileSync(path.join(source,'editors/zed/README.md'),'## Debug\n')
  fs.writeFileSync(path.join(source,'editors/sublime/README.md'),'## Edit and debug\n')
  const qq = path.join(source,'qq')
  fs.writeFileSync(qq,'#!/bin/sh\ntest "$*" = "help dap"\n',{mode:0o755})
  const known = {tagAvailable:true,packages:['zed','neovim','sublime-text'],debugPackages:['zed'],guide:true,iconTheme:false,queries:false,formatters:false,sdkFormatters:false,dap:true,vscodeDebug:true}
  const absent = {tagAvailable:false,packages:[],debugPackages:[],guide:false,iconTheme:false,queries:false,formatters:false,sdkFormatters:false,dap:false,vscodeDebug:false}
  const get = () => {
    const {tagAvailable,has} = releaseFiles(source,release)
    return {tagAvailable,...releaseEditors(has,source,release,qq)}
  }
  assert.deepEqual(get(),absent)

  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  git('init','-q')
  git('add','.')
  const snapshot = () => git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',git('write-tree'),'-m','Fixture')
  const revision = snapshot()
  git('update-ref','refs/heads/'+release,revision)
  assert.deepEqual(get(),absent)
  git('update-ref','refs/tags/'+release,revision)
  const withoutCommands = {...known,vscodeDebug:false}
  assert.deepEqual(get(),withoutCommands)
  assert.match(debugLink(get(),release),/href="editor\.html#debug-adapter"/)
  const manifest = path.join(source,'editors/vscode/package.json')
  const commands = ['qq.debugFile','qq.debugTest'].map(command => ({command}))
  fs.writeFileSync(manifest,JSON.stringify({contributes:{debuggers:[{type:'qq'}],commands:commands.slice(0,1)}}))
  git('add','editors/vscode')
  git('update-ref','refs/tags/'+release,snapshot())
  assert.deepEqual(get(),withoutCommands)
  fs.writeFileSync(manifest,JSON.stringify({contributes:{debuggers:[{type:'qq'}],commands}}))
  assert.deepEqual(get(),withoutCommands)
  git('add','editors/vscode')
  git('update-ref','refs/tags/'+release,snapshot())
  assert.deepEqual(get(),known)
  assert.match(debugLink(get(),release),/href="editor\.html#vscode-debug"/)
  const links = state => debugPackageLinks(state,repo.slice(0,-1),release)
  assert.match(links(get()),/editors\/zed\/README\.md#debug"[^<]+Zed/)
  fs.writeFileSync(path.join(source,'editors/nvim/README.md'),'## Debugging\n')
  fs.writeFileSync(path.join(source,'editors/sublime/plugin.py'),'')
  assert.deepEqual(get(),known)
  const noAdapter = {...known,debugPackages:[],dap:false,vscodeDebug:false}
  fs.writeFileSync(qq,'#!/bin/sh\nexit 2\n')
  assert.deepEqual(get(),noAdapter)
  assert.equal(links(get()),'')
  const terminal = debugLink(get(),release,'')
  assert.match(terminal,/href="#debugging"/)
  assert(terminal.includes('VS Code debugging is unavailable with the '+release+' downloads.'))
})

test('installed formatter instructions require all three files from the release',t => {
  const {source} = fixture(t)
  const release = 'v0.8.21'
  const {releaseEditors} = require('../src/editor-integrations.cjs')
  const files = ['qq_debug.py','qq_gdb.py','qq_lldb.py']
  const tagged = path.join(source,'editors/vscode')
  fs.mkdirSync(tagged,{recursive:true})
  for (const file of files) fs.writeFileSync(path.join(tagged,file),'# '+file)
  const qq = path.resolve(source,'../sdk/bin/qq')
  const installed = path.resolve(source,'../sdk/share/qq/debug')
  fs.mkdirSync(path.dirname(qq),{recursive:true})
  fs.mkdirSync(installed,{recursive:true})
  fs.writeFileSync(qq,'#!/bin/sh\nexit 2\n',{mode:0o755})

  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  git('init','-q')
  git('add','.')
  const revision = git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',git('write-tree'),'-m','Fixture')
  git('update-ref','refs/tags/'+release,revision)
  const get = () => releaseEditors(releaseFiles(source,release).has,source,release,qq)
  assert.equal(get().formatters,true)
  assert.equal(get().sdkFormatters,false)
  for (const file of files) fs.copyFileSync(path.join(tagged,file),path.join(installed,file))
  assert.equal(get().sdkFormatters,true)
  assert.equal(get().dap,false)
  fs.writeFileSync(path.join(tagged,files[0]),'# newer source')
  assert.equal(get().sdkFormatters,true)
  fs.writeFileSync(path.join(installed,files[0]),'# older formatter')
  assert.equal(get().sdkFormatters,false)
})

test('profiling instructions require a matching Git tag and a working command',t => {
  const {source} = fixture(t)
  const {profileAvailable} = require('../src/guides.cjs')
  const version = 'v0.8.20'
  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  const fakeQQ = path.join(source,'qq')
  fs.writeFileSync(fakeQQ,'#!/bin/sh\ntest "$*" = "profile --help"\n',{mode:0o755})
  const get = () => profileAvailable(releaseFiles(source,version).has,source,fakeQQ)
  assert.equal(get(),false)
  git('init','-q')
  git('add','std')
  const snapshot = () => git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',git('write-tree'),'-m','Fixture')
  git('update-ref','refs/tags/'+version,snapshot())
  for (const file of ['selfhost/src/cli_profile.qq','bench/qq_profile/README.md']) {
    const target = path.join(source,file)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.writeFileSync(target,'')
  }
  git('add','selfhost','bench')
  const revision = snapshot()
  assert.equal(get(),false)
  git('update-ref','refs/tags/'+version,revision)
  assert.equal(get(),true)
  fs.writeFileSync(fakeQQ,'#!/bin/sh\nexit 1\n')
  assert.equal(get(),false)
})
