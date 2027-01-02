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
  assert.equal(check(revision,raw+revision+'/std/some%20file.qq',tree),2)
  assert.throws(() => check(revision,raw+revision+'/std/new.qq'),/Broken qq GitHub URL/)
  assert.throws(() => check(revision,blob+'std/new.qq'),/Broken qq GitHub URL/)
  const encoded = '%'+revision.charCodeAt(0).toString(16)+revision.slice(1)
  assert.throws(() => check(revision,repo+'blob/'+encoded+'/std/new.qq'),/Broken qq GitHub URL/)
  assert.throws(() => check(revision,tree+'std/some%20file.qq'),/Broken qq GitHub URL/)
  const older = repo+'blob/'+revision.slice(0,-1)+(revision.endsWith('a') ? 'b' : 'a')+'/std/some%20file.qq'
  const missing = repo+'tree/missing-revision'
  assert.throws(() => check(revision,missing),/Broken qq GitHub URL/)
  assert.throws(() => check(revision,older),/Broken qq GitHub URL/)
  fs.writeFileSync(path.join(source,'.git','shallow'),revision+'\n')
  assert.equal(check(revision,older,missing),2)
  assert.throws(() => check(revision,blob+'std/new.qq'),/Broken qq GitHub URL/)
})

test('a source archive checks the release it contains',t => {
  const {check} = fixture(t)
  const revision = 'v0.8.19', blob = repo+'blob/'+revision+'/'
  assert.equal(check(revision,blob+'std/some%20file.qq'),1)
  assert.throws(() => check(revision,blob+'std/missing.qq'),/Broken qq GitHub URL/)
})

test('GitHub links reject dot segments before URL parsing',t => {
  const {check} = fixture(t)
  const tag = 'v0.8.19', tree = repo+'tree/'+tag, file = 'std/some%20file.qq'
  const blob = repo+'blob/'+tag+'/'
  assert.equal(check(tag,tree,blob+file+'?path=./std/#L1',raw+tag+'/'+file),3)
  for (const link of [tree+'/./',tree+'/.',tree+'/std/..',tree+'/std/%2e%2e,',blob+'%2E/'+file,raw+tag+'/src/.%2e/'+file]) {
    assert.throws(()=>check(tag,link),/Broken qq GitHub URL/)
  }
})

function docSource(t) {
  const {source} = fixture(t)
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
  return {source,guides,frontmatter,body}
}

test('the manuals match the SDK’s diagnostics and output checks',t => {
  const {source} = docSource(t)
  const {docs} = require('../src/markdown.cjs')
  fs.appendFileSync(path.join(source,'SPEC.md'),[
    '', '8,192 specializations in total.',
    '- `qq lsp` uses stdio.',
    '- `qq lsp`',
    '- `qq cost --json std/str.qq` lists functions.',
    '- `qq cost [--json]`',
    '- See the audit. In `std/map.qq`, `std/collections.qq` and `std/owned_map.qq`, use `*_fast()`. See [target limitations](#target-limitations).',
    '### Target limitations',
    '- **Inline instructions.** The interpreter and WebAssembly trap with `0x1f` on execution.',
    '- **Interpreter stubs.** An `extern` call traps `0x1f` in the self-hosted interpreter and `0x30` in Stage 0.',
    '- It delegates package operations, single-letter aliases, other tools.',
    '| Code | Cause |\n|---|---|\n| `E107`, `E108`, `E109` | Unknown type, symbol or member. |',
    '`--verify-output` checks supported machine-code output or the structure of a WebAssembly module.',
    'For `web`, the digest covers `app.wasm`.',
    'For `qq test --verify-output`, choose a supported direct native target explicitly.'
  ].join('\n\n'))
  fs.appendFileSync(path.join(source,'STABILITY.md'),[
    '', '## Diagnostic Code Permanence (`Stable v0.7+`)',
    '`E020` allows `64` depth / `8,192` total.',
    'For `-t web` these fields cover only `app.wasm`.',
    'You can check executables for Windows, raw code for `riscv32-raw` and WebAssembly for `wasm32`.',
    'To check a test driver before running it, name a direct target for your operating system and processor.'
  ].join('\n\n'))
  // The source preview can still report the version of the last SDK.
  for (const [version,preview] of [['v0.8.23',false],['v0.8.24',false],['v0.8.24',true]]) {
    const pages = docs(source,{version},'https://qq-lang.com/',()=>{},preview)
    const body = slug => pages.find(page=>page.slug===slug).body
    const revised = version==='v0.8.24' && !preview
    const limit = revised ? '16,384' : '8,192'
    assert(body('reference').includes(limit+' specializations in total'))
    assert(body('stability').includes('<code>'+limit+'</code> total'))
    assert.equal(body('reference').match(/qq dap /g)?.length ?? 0,revised ? 1 : 0)
    assert.equal(body('reference').includes('It delegates package commands'),revised)
    assert.equal(body('reference').includes('The interpreter and WebAssembly trap'),!revised)
    assert.equal(body('reference').includes('0x30'),!revised)
    assert.equal(body('reference').includes('<code>wasm32-wasi</code> build rejects'),revised)
    assert.equal(body('reference').includes('exits with status 2'),revised)
    assert.equal(body('reference').includes('<code>qq test -t interp</code> skips that test'),revised)
    assert.equal(body('reference').includes('<code>qqc test -t interp</code> can skip'),revised)
    assert.equal(body('reference').includes('#diagnostic-code-permanence-stable-v07">all diagnostic codes</a>'),revised)
    for (const name of ['qq pkg-audit','qq profile --compare','collections.str_set_keyed']) {
      assert.equal(body('reference').includes(name),revised,name)
    }
    assert.equal(body('reference').includes('Unknown enum variant or invalid pattern.'),revised)
    for (const slug of ['reference','stability']) {
      assert.equal(body(slug).includes('<code>aarch64-raw</code>'),revised)
      assert.equal(body(slug).includes('<code>wasm-web</code>'),revised)
      assert.equal(body(slug).includes('<code>-t wasm32</code> or <code>-t web</code>'),revised)
    }
  }
})

test('lookup commands match each published SDK and leave previews alone', t => {
  const {source} = docSource(t)
  const {docs} = require('../src/markdown.cjs')
  const oldGuide = '- `qq guide std [mod...]`'
  const old24 = [
    '- `qq doc [--html] [--no-deps] [--no-std] [-o out.md] [files...] | qq doc --compact [--all] <mod...> | qq doc std/<mod>.<symbol>`',
    oldGuide, '- `qq std [mod...]`'
  ]
  const old25 = [
    '- `qq doc [--html] [--deps|--no-deps] [--no-std] [-o FILE] [files...]`',
    '- `qq doc --compact [--all] <mod...> | qq doc --all <mod...>`',
    '- `qq doc [--compact] std/<mod>.<symbol> [std/<mod>.<symbol>...]`',
    oldGuide, '- `qq std [mod...] [--all] [--lines] [--json]`'
  ]
  const cases = [
    ['v0.8.24',old24,false], ['v0.8.25',old25,false],
    ['v0.8.24',old24,true], ['v0.8.25',old25,true], ['v0.8.26',old25,false]
  ]
  for (const [version,rows,preview] of cases) {
    fs.writeFileSync(path.join(source,'SPEC.md'), ['# Reference','### Library lookups and code inspection','',
      oldGuide+' names the long form.', '', ...rows, '- `qq find [--all] [--json] <terms...>`'].join('\r\n'))
    const pages = docs(source,{version},'https://qq-lang.com/',()=>{},preview)
    const {body} = pages.find(page => page.slug === 'reference')
    const release = !preview && version !== 'v0.8.26'
    assert(body.includes('<code>qq guide std [mod...]</code> names the long form.'))
    assert.equal(body.includes('<code>qq guide [std] [mod...]</code>'),release)
    assert.equal(body.includes('qq guide bufio'),release)
    assert.equal(body.includes('qq std bufio --lines'),release)
    assert.equal(body.includes('library.html#bufio.Reader.read_line_into'),release)
    assert.equal(body.includes('--after'),release && version === 'v0.8.25')
    for (const text of ['[--deps|--no-deps]','qq doc [--compact] std/','[std/&lt;mod&gt;.&lt;symbol&gt;...]',
      'qq std [mod...] [--all] [--lines] [--json]']) {
      assert.equal(body.includes(text),rows === old25 || release,text)
    }
  }
})

test('the 0.8.25 command forms follow release help without changing a preview', t => {
  const {source} = docSource(t)
  const {docs} = require('../src/markdown.cjs')
  fs.appendFileSync(path.join(source,'SPEC.md'), [
    '', '- `qq check|c [--dead [--export Name]...]`',
    '- `qq info NAME [--json]`',
    '- `qq doc --compact [--all] <mod...> | qq doc --all <mod...>`',
    '- `qq build [-g|--debug] [--timings] [--receipt PATH]`',
    '- `qq run [-g|--debug] [files...] [-- args...]`',
    '- `qq test|t|d [-t TARGET] [paths...]`',
    '- `qq test [-t native|interp] --coverage [paths...]`',
    '', 'Try `qq run [-g|--debug] greeting.qq`.'
  ].join('\r\n'))
  for (const [version,preview] of [['v0.8.24',false],['v0.8.25',false],['v0.8.25',true],['v0.8.26',false]]) {
    const pages = docs(source,{version},'https://qq-lang.com/',()=>{},preview)
    const {body} = pages.find(page => page.slug === 'reference')
    const revised = !preview && version === 'v0.8.25'
    for (const token of ['--dead-deps','--module','--after','--emit-def','--verify-output','qq test --doc']) {
      assert.equal(body.includes(token),revised,token)
    }
    assert.equal(body.match(/--profile/g)?.length ?? 0,revised ? 2 : 0)
    assert.equal(body.match(/--timings/g)?.length ?? 0,revised ? 2 : 1)
    assert(body.includes('qq run [-g|--debug] greeting.qq'))
  }
})

test('repository roots link to the pinned tree in HTML and downloaded guides',t => {
  const {source} = docSource(t)
  const {docs} = require('../src/markdown.cjs')
  const refs = {tree:repo+'tree/main',blob:repo+'blob/main',raw:raw+'main'}
  const links = '\n[Root](../../) [Readme](../..#readme) [Code](../../std/test.qq)\n'
  fs.writeFileSync(path.join(source,'std/test.qq'),'')
  const skill = 'skills/qq/SKILL.md'
  for (const file of ['editors/vscode/README.md',skill]) fs.appendFileSync(path.join(source,file),links)
  const saved = new Map()
  const pages = docs(source,refs,'https://qq-lang.com/',(file,text)=>saved.set(file,text),false)
  const editor = pages.find(page=>page.slug==='editor').body
  for (const url of [refs.tree,refs.tree+'#readme']) {
    assert(editor.includes(`href="${url}"`))
    assert(saved.get(skill).includes(`(${url})`))
  }
  assert(editor.includes(`href="${refs.blob}/std/test.qq"`))
  assert(saved.get(skill).includes(`(${refs.raw}/std/test.qq)`))
})

test('links to source titles use the permanent article IDs',t => {
  const {source} = docSource(t)
  const {docs} = require('../src/markdown.cjs')
  fs.writeFileSync(path.join(source,'llms.txt'),'# qq v1.0\n')
  fs.writeFileSync(path.join(source,'SPEC.md'),'# Specification v1.0\n')
  fs.writeFileSync(path.join(source,'STABILITY.md'),
    '# Stability\n\n[Agents](llms.txt#qq-v10) and [Reference](SPEC.md#specification-v10)\n')
  const pages = docs(source,{},'https://qq-lang.com/',()=>{},false)
  const page = slug => pages.find(p=>p.slug===slug)
  for (const [slug,id] of [['agents','using-qq-with-an-agent'],['reference','language-reference']]) {
    assert.equal(page(slug).sections[0].id,id)
    assert(page('stability').body.includes(`href="${slug}.html#${id}"`))
  }
})

test('the Language Guide renders independently of the downloadable cheatsheet',t => {
  const {source,guides,frontmatter,body} = docSource(t)
  const {docs} = require('../src/markdown.cjs')
  const {guide} = require('../src/guides.cjs')
  const build = preview => {
    const saved = new Map()
    const pages = docs(source,{},'https://qq-lang.com/',(file,text)=>saved.set(file,text),preview)
    const page = pages.find(page=>page.slug==='guide')
    const walkthrough = guide(page,{html:String,version:'v0.8.21'})
    assert.match(walkthrough,/<figcaption>Listing 1[.] [^<]+<\/figcaption>/)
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
  // The skill can start with instructions immediately after its metadata.
  const skill = guides[2], metadata = frontmatter.trimEnd()+'\r\n'
  fs.writeFileSync(path.join(source,skill),metadata+body)
  assert.equal(build(true).saved.get(skill),metadata+preview.notice+'\r\n\r\n'+body)
  assert.equal(build(false).saved.get(skill),metadata+body)
})

test('agent downloads match the edition before publication',t => {
  const {source} = docSource(t)
  const {docs} = require('../src/markdown.cjs')
  const checkTree = require('../src/public-copy.cjs')
  const output = path.join(source,'out')
  fs.mkdirSync(path.join(output,'skills','qq'),{recursive:true})
  const write = (file,text) => fs.writeFileSync(path.join(output,file),text)
  const check = preview => checkTree(output,source,null,{preview,offline:true})
  const render = (preview,version='v0.8.24') => {
    const pages = docs(source,{version},'https://qq-lang.com/',write,preview)
    for (const {slug,notice} of pages) if (slug==='guide' || slug==='agents') write(slug+'.html',notice)
    return fs.readFileSync(path.join(output,'ai.txt'),'utf8')
  }
  fs.writeFileSync(path.join(source,'ai.txt'),'# Guide\n\nTry `match s { "ok" => 1, _ => 0 }`.\n')
  for (const preview of [false,true]) {
    assert(render(preview).includes('`match s {"ok": 1 _: 0}`'))
    check(preview)
  }
  render(true,'v0.8.25')
  assert.throws(()=>check(true),/colon for match arms/)
  const example = render(true)
  write('ai.txt',example + '\n`match s {"=>": 1 _: 0}`\n')
  check(true)
  write('ai.txt',example + '\n```qq\nmatch s:\n "ok" => 1\n```\n')
  assert.throws(()=>check(true),/colon for match arms/)
  write('ai.txt',example+example)
  assert.throws(()=>check(true),/one preview notice/)
  write('ai.txt',example)
  assert.throws(()=>check(false),/Preview notice/)
  fs.unlinkSync(path.join(output,'llms.txt'))
  assert.throws(()=>check(true),/Missing guides.*llms.txt/)
})

test('the release build requires the tag and a clean checkout',t => {
  const {source} = fixture(t)
  const release = 'v0.8.21', file = path.join(source,'std','some file.qq')
  const requireTag = () => requireReleaseCheckout(source,release)
  function library(revision) {
    const {render} = require('../src/docs.cjs')
    const {releaseRevision} = releaseFiles(source,release)
    let page
    render([{slug:'library',body:''}],{revision,releaseRevision,version:release,repo:repo.slice(0,-1),
      html:String,headerWithCurrent:()=>'',save:(name,html)=>{if (name==='library.html') page=html}})
    return page
  }
  assert.throws(requireTag,/needs a Git checkout/)
  assert(!library(release).includes('class="edition"'))

  const git = (...args) => execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim()
  git('init','-q')
  git('add','std')
  const snapshot = () => git('-c','user.name=Test','-c','user.email=test@example.com','commit-tree',git('write-tree'),'-m','Fixture')
  const revision = snapshot()
  git('update-ref','HEAD',revision)
  git('update-ref','refs/heads/'+release,revision)
  assert.throws(requireTag,/needs a Git checkout/)
  assert(library(revision).includes('class="edition"'))
  git('update-ref','refs/tags/'+release,revision)
  assert.equal(requireTag(),revision)
  assert(!library(revision).includes('class="edition"'))

  fs.writeFileSync(file,'changed')
  assert.throws(requireTag,/clean checkout/)
  git('add','std')
  assert.throws(requireTag,/clean checkout/)
  const next = snapshot()
  git('update-ref','HEAD',next)
  assert.throws(requireTag,/Check out v0\.8\.21/)
  const page = library(next)
  for (const ref of [next,release]) assert(page.includes(`href="${repo}tree/${ref}/std"`))
  git('checkout','-q','--detach',revision)
  fs.writeFileSync(path.join(source,'std','new.qq'),'')
  assert.throws(requireTag,/clean checkout/)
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
  const known = {tagAvailable:true,packages:['zed','neovim','sublime-text'],debugPackages:['zed'],guide:true,iconTheme:false,queries:false,formatters:false,sdkFormatters:false,dap:true,vscodeMinimum:'1.91.0',vscodeDebug:true}
  const absent = {tagAvailable:false,packages:[],debugPackages:[],guide:false,iconTheme:false,queries:false,formatters:false,sdkFormatters:false,dap:false,vscodeMinimum:undefined,vscodeDebug:false}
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
  const withoutCommands = {...known,vscodeMinimum:undefined,vscodeDebug:false}
  assert.deepEqual(get(),withoutCommands)
  assert.match(debugLink(get(),release),/href="editor\.html#debug-adapter"/)
  const manifest = path.join(source,'editors/vscode/package.json')
  const commands = ['qq.debugFile','qq.debugTest'].map(command => ({command}))
  fs.writeFileSync(manifest,JSON.stringify({contributes:{debuggers:[{type:'qq'}],commands:commands.slice(0,1)}}))
  git('add','editors/vscode')
  git('update-ref','refs/tags/'+release,snapshot())
  assert.deepEqual(get(),withoutCommands)
  fs.writeFileSync(manifest,JSON.stringify({engines:{vscode:'^1.91.0'},contributes:{debuggers:[{type:'qq'}],commands}}))
  assert.deepEqual(get(),withoutCommands)
  git('add','editors/vscode')
  git('update-ref','refs/tags/'+release,snapshot())
  fs.writeFileSync(manifest,JSON.stringify({engines:{vscode:'^1.99.0'}}))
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
  // The source build has its own prerequisites even when the SDK has no debugger.
  const {editor} = require('../src/guides.cjs')
  const build = '<p>Install Python 3.9 or later.</p><pre><code>npm run package</code></pre>'
  const shell = text => [{type:'code',lang:'sh',text}]
  const sections = [
    {id:'build-from-source',body:build,tokens:shell('npm run package')},
    {id:'extension-test',tokens:shell('npm run compile')}
  ]
  const page = editor({sections},{editors:get(),version:release,repo,html:String,vsix:'',checksums:'',
    programs:{fib:{source:'',views:[]}}})
  assert(page.includes(build),'Keep the source prerequisites with the build commands')
  assert.match(page,/VS Code 1\.91\.0/)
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
