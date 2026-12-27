const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const {checkGitHubLinks} = require('../src/github_links.cjs')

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

test('optional editor instructions require a Git tag and DAP needs a working command',t => {
  const {source} = fixture(t)
  const release = 'v0.8.21'
  const {releaseEditors} = require('../src/editor-integrations.cjs')
  for (const file of ['editors/nvim/README.md','editors/nvim/lua/qq/init.lua','editors/README.md',
    'editors/zed/README.md','editors/zed/extension.toml','editors/zed/build.py',
    'selfhost/src/cli_dap.qq','docs/debugging.md','editors/vscode/debug.js']) {
    const target = path.join(source,file)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.writeFileSync(target,'')
  }
  const qq = path.join(source,'qq')
  fs.writeFileSync(qq,'#!/bin/sh\ntest "$*" = "help dap"\n',{mode:0o755})
  const known = {packages:['zed','neovim'],guide:true,iconTheme:false,queries:false,formatters:false,sdkFormatters:false,dap:true,vscodeDebug:true}
  const absent = {packages:[],guide:false,iconTheme:false,queries:false,formatters:false,sdkFormatters:false,dap:false,vscodeDebug:false}
  assert.deepEqual(releaseEditors(source,release,release,qq),absent)
  assert.deepEqual(releaseEditors(source,'v0.8.20',release,qq),absent)

  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  git('init','-q')
  git('add','.')
  const revision = git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',git('write-tree'),'-m','Fixture')
  git('update-ref','refs/heads/'+release,revision)
  assert.deepEqual(releaseEditors(source,revision,release,qq),absent)
  git('update-ref','refs/tags/'+release,revision)
  assert.deepEqual(releaseEditors(source,revision,release,qq),known)
  const noAdapter = {...known,dap:false,vscodeDebug:false}
  fs.writeFileSync(qq,'#!/bin/sh\nexit 2\n')
  assert.deepEqual(releaseEditors(source,revision,release,qq),noAdapter)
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
  const get = () => releaseEditors(source,revision,release,qq)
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
  assert.equal(profileAvailable(source,revision,version,fakeQQ),false)
  assert.equal(profileAvailable(source,version,version,fakeQQ),false)
  git('update-ref','refs/tags/'+version,revision)
  assert.equal(profileAvailable(source,revision,version,fakeQQ),true)
  fs.writeFileSync(fakeQQ,'#!/bin/sh\nexit 1\n')
  assert.equal(profileAvailable(source,revision,version,fakeQQ),false)
})
