const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')
const icons = require('./src/icons.cjs')
const {build, modules, gameFiles} = require('./play/build.mjs')
const {playerHTML, renderer} = require('./dead-shift/renderer.mjs')
const {run} = require('./play/worker.mjs')
const {docs} = require('./src/markdown.cjs')
const {checkGitHubLinks} = require('./src/github_links.cjs')

// Check the source, including this file, and the two finished trees. Some text
// comes from the compiler checkout and some files bypass save().
const internal = /(?<![a-z0-9])(?:(?:local)?[g]emini\w*|[a]stra\w*|[b]randex|[d]x[-_ ](?:lab|trials?)|[t]\d{2,}|[m]3[ab]|[f][-_]\d{3,}|[i]ssue[-_ ]*#?\d+|[f]inding[-_ ]*#?\d+|[t]rial[-_ ]*#?\d+|[a]gent[-_ ]*#?\d+|(?:[p]ass|[t]rain)\s*#\w*|board(?:_sub)?[.]md|roadmap[_-]master|qq[_-]collab|fleet[_-]caps|status[_-]for[_-]aleksis)(?![a-z0-9])/i
const splitRow = /\bqq(?:\s*\(\s*|\s+)(?:direct\b|native\b|c11(?:\s*\+\s*clang)?\b)|\bqq['’]s?\s+(?:direct|native|c11)\b|\bqq[-_](?:direct|native|targets)\b|\bdirectMs\b|--target\s+both\b|\b(?:direct|native)\s+(?:and|vs\.?|versus)\s+(?:native|c11|clang)\b|\bboth\s+qq\s+(?:builds?|backends?)\b/i
const ignored = new Set(['.git','.proof','node_modules','out','public','logs','proof','tmp','__pycache__','.DS_Store'])
function checkCopy(file, text) {
  // Short codes can occur by chance in embedded programs and compressed terrain.
  const copy = text.replace(/(?:;base64,|decodeBytes\(['"]|bytes:['"])[A-Za-z0-9+/]{128,}={0,2}/g,' ')
    .replace(/\\u([a-f\d]{4})|(?:\\x|%)([a-f\d]{2})|&#x([a-f\d]+);|&#(\d+);/gi,
      (_,u,h,x,d)=>String.fromCodePoint(d ? Number(d) : parseInt(u || h || x,16)))
    .replace(/&(?:nbsp|tab|newline);/gi,' ').replace(/&num;/gi,'#').replace(/&hyphen;|[‐‑–]/g,'-')
    .replace(/&(?:lowbar|underbar);/gi,'_').replace(/&period;/gi,'.')
    .replace(/[\u200B-\u200D\uFEFF]/g,'').normalize('NFKC')
  const plain = copy.replace(/<\/?(?:em|strong|b|i|code|span)\b[^>]*>/gi,'')
  for (const [pattern,reason] of [[internal,'Internal identifier'],[splitRow,'Unexpected benchmark label']]) {
    const match = pattern.exec(copy) || pattern.exec(plain)
    if (match) throw Error(reason+' in '+file+':'+match.input.slice(0,match.index).split('\n').length)
  }
}
function checkTree(dir, source = false) {
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const name = entry.name
    if (source && (dir === __dirname && ignored.has(name) || name.startsWith('.env'))) continue
    const file = path.join(dir,name)
    const relative = path.relative(__dirname,file)
    checkCopy(relative,name)
    if (entry.isDirectory()) checkTree(file,source)
    else {
      assert(entry.isFile(), 'Expected a regular file at '+relative)
      if (/\.(?:jpe?g|png|woff2?|wasm|gz)$/i.test(name)) continue
      // Read names and text without extracting the downloadable source archive.
      const bytes = /\.zip$/i.test(name) ? execFileSync(qq,['run','-t','interp',path.join(__dirname,'src/archive.qq'),'--',file],{
        env:{...process.env,QQ_STD:path.join(root,'std')},maxBuffer:5*1024*1024
      }) : fs.readFileSync(file)
      checkCopy(relative,new TextDecoder('utf-8',{fatal:true}).decode(bytes))
    }
  }
}

const root = path.resolve(process.argv[2] || '..')
const qq = path.resolve(process.argv[3] || path.join(root, 'bin/qq'))
checkTree(__dirname,true)

const view = path.resolve(process.argv[4] || root)
const repository = 'qq-core/qq'
const repo = 'https://github.com/' + repository
const gameRepo = 'https://github.com/qq-core/qq-lang.com/tree/main/dead-shift'
const origin = 'https://qq-lang.com/'
const read = (name, dir = __dirname) => fs.readFileSync(path.join(dir, name), 'utf8')
const out = path.join(__dirname, 'out')
const site = path.join(__dirname, 'public')
const mark = read('brand/qq.svg')
const favicon = 'data:image/svg+xml;base64,' + Buffer.from(mark).toString('base64')

const urls = []
const descriptions = {
  index: 'qq is a general-purpose programming language for coding agents. Try qq in your browser and compare source size, agent effort and runtime.',
  play: 'Edit and run qq examples in your browser. Read the same program in a Python, JavaScript or Go style as you type.',
  docs: 'Learn qq with a small HTML parser, look up a library function or find the commands to build and test a project.',
  packages: 'Create a qq library, use it from an app, share it through Git and check the lockfile offline.',
  install: 'Install qq on macOS, Linux or Windows. Pin the compiler and standard library for an agent or CI job, check for updates or download the release archives.',
  learn: 'Walk through a ten-line qq program. Extract links from HTML, handle a missing attribute and see what the compiler checks.',
  library: 'Search the qq standard library by module, type or function. Follow a signature back to its definition.',
  guide: 'A qq cheatsheet for coding agents. Start with a working program, then look up syntax, ownership rules and compiler commands.',
  agents: 'Try qq on a task from your own project. Check platform support, run the same tests and count the edits and retries.',
  editor: 'Set up qq in VS Code. Jump to definitions across files, apply compiler fixes and review a diff in a familiar syntax.',
  examples: 'Run qq examples from a multi-file log analyser to a browser flame graph and a bare-metal RISC-V kernel.',
  reference: 'Look up qq types, syntax, borrowing, effects and compilation targets in the language specification.',
  stability: 'Check which qq features and compiler interfaces are stable, evolving or experimental before choosing a toolchain.',
  contributing: 'Build and test the qq compiler and standard library from source, starting with the Rust bootstrap compiler.',
  benchmarks: 'Compare qq with Rust, Go and Python on real programs. See the code size, time and token counts for 15 coding agent runs.',
  links: 'Run the HTML catalogue and loopback HTTP tests with qq, Rust, Go and Python. See what each extractor handles.',
  flame: 'Paste folded stack samples into a flame graph written in qq. Inspect each frame in your browser using WebAssembly.',
  orbit: 'Move 96 bodies under gravity in a qq WebAssembly app. Try three presets, drag to attract bodies and watch the energy drift.',
  ui: 'Edit nested settings with controls generated from qq types. This WebAssembly app renders with WebGPU or Canvas2D.',
  wave: 'Play A4 and inspect its sampled waveform in a qq Web Audio and WebGL2 demo.'
}

// Serve /docs/ and /play/ under either a custom domain or a GitHub Pages project.
// The offline copy keeps explicit filenames so links work when opened from disk.
function save(file, contents) {
  if (file.endsWith('.html')) contents = contents.replace('href="qq.svg"', 'href="'+favicon+'"')
  fs.writeFileSync(path.join(out, file), contents)
  if (file.startsWith('local-')) return
  if (file.endsWith('.html')) {
    const slug = file.slice(0,-5)
    const route = slug === 'index' ? '' : slug+'/'
    urls.push(origin + route)
    assert(Object.hasOwn(descriptions,slug), 'Missing page description for '+slug)
    const description = html(descriptions[slug])
    const title = contents.match(/<title>(.*?)<\/title>/)[1]
    contents = contents.replace('<head>', `<head><base href="${route ? '../' : './'}">
<link rel="canonical" href="${origin}${route}">
<meta name="description" content="${description}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${origin}${route}">
<meta property="og:title" content="${title}">
<meta property="og:image" content="${origin}share.png?v=workbench">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="qq. A general-purpose language for coding agents. Cocoa the quokka presses Enter at a mint computer.">
<meta name="twitter:card" content="summary_large_image">`)
    if (slug !== 'index') {
      fs.mkdirSync(path.join(site, slug), {recursive:true})
      file = slug+'/index.html'
      if (slug !== 'play') contents = contents.replaceAll('href="#', 'href="'+slug+'/#')
    }
    contents = contents.replace(/href="([\w-]+)\.html(?=["?#])/g, (_, name) => 'href="'+(name === 'index' ? './' : name+'/'))
  }
  fs.writeFileSync(path.join(site, file), contents)
}
const html = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const template = (file, data) => read('src/'+file).replace(/<!--(\w+)-->/g, (_, key) => {
  assert(Object.hasOwn(data, key), 'unknown template value ' + key)
  return data[key]
})
const number = execFileSync(qq,['--version'], {
  encoding:'utf8', env:{...process.env,QQ_STD:path.join(root,'std')}
}).trim().match(/^qq (\d+\.\d+\.\d+)$/)[1]
const version = 'v'+number
const revision = fs.existsSync(path.join(root,'.git'))
  ? execFileSync('git', ['rev-parse','HEAD'], {cwd:root, encoding:'utf8'}).trim() : version
const guide = read('llms.txt',root)
assert.equal(guide.split('\n',1)[0], '# qq '+version)
for (const [,pin] of guide.matchAll(/install\.(?:sh|ps1) --?version (\S+)/gi)) {
  assert.equal(pin,number,'llms.txt installer version')
}
assert.equal(read('ai.txt',root).split('\n',1)[0], '# qq '+version+' cheatsheet')
const sourceLinks = {
  blob:repo+'/blob/'+revision, tree:repo+'/tree/'+revision,
  raw:'https://raw.githubusercontent.com/'+repository+'/'+revision
}
const logo = mark.replace(/\s*<style>.*?<\/style>/,'').replace('fill="#153d37"','fill="currentColor"')
const header = template('nav.html',{...icons,repo,logo,version})
const footer = `<footer class="base"><div class="wrap"><div class="footlinks"><a class="footmark" href="index.html" aria-label="qq home">${logo}</a><span>© 2026 The qq contributors</span><a href="ai.txt">ai.txt</a><a href="llms.txt">llms.txt</a><a href="editor.html">VS Code</a><a href="stability.html">Stability</a><a href="https://github.com/qq-core/qq-lang.com/tree/main/brand">Brand</a><a href="LICENSE.txt">Apache 2.0</a></div><img src="wave.svg" width="290" height="246" loading="lazy" alt="Cocoa the quokka waving"></div></footer>`

const examples = {
  links: ['Extract links', 'HTML', '<a href="/docs">Read <b>the docs</b></a>', 'Read the docs -> /docs'],
  latency: ['Latency', 'Milliseconds', '8 21 7 16 67 4 12 44 19 97 9 28 10 27 231 3 16 14 11 1230 2 8 19 26 641', 'p50 = 16 ms\np95 = 641 ms\np100 = 1230 ms'],
  counts: ['Word counts', 'Words separated by spaces', 'Go go qq QQ qq', 'go 2\nqq 3'],
  packet: ['Binary packet', 'Hex', '000668656c6c6f21', '6 B -> hello!'],
  fib: ['Fibonacci', '', null, '6765'],
  sum: ['Sum', '', null, '55'],
  hello: ['Hello, world', '', null, 'hello from qq']
}

async function deadShift() {
  const names = [...gameFiles, 'renderer.qq', 'shaders.qq', 'player.html', 'renderer.mjs', 'build.mjs', 'test.mjs', 'README.md']
  const project = Object.fromEntries(names.map(name => [name,read('dead-shift/'+name)]))
  project.LICENSE = read('LICENSE')
  const {bindings,wasm} = await renderer(qq, {...process.env, QQ_STD:path.join(root,'std')})
  const art = file => read('brand/dead-shift/'+file+'.svg')
  const pane = template('dead-shift/panel.html', {
    ...icons, gameRepo, zombie:art('zombie'), moonPixel:art('moon'), shells:art('shells')
  })
  const markup = '<link rel="stylesheet" href="site.css"><style>'+read('src/dead-shift/panel.css')+'</style>'+pane
  // Load the source, editor and player together on the first visit to Dead Shift.
  const script = ['editor','download','player'].map(file => read('src/dead-shift/'+file+'.js')).join('\n')
  const args = [markup, project, gameFiles, bindings].map(arg=>JSON.stringify(arg)).join(',')
  save('dead-shift.js', `(function(host,markup,project,files,bindings,gpu){\n${playerHTML}\n${script}\n})(el('shift'),${args},decodeBytes('${wasm.toString('base64')}'))\n`)
  save('court.jpg',fs.readFileSync(path.join(__dirname,'brand/dead-shift/court.jpg')))
}

function runtime(compiler, reader) {
  const worker = read('play/worker.mjs').replaceAll('export function ', 'function ')
  save('playground.js', ['runner','playground','ferry'].map(name=>read('src/'+name+'.js')).join('\n'))
  save('compiler.wasm', compiler)
  save('worker.js', worker)
  // Offline previews cannot fetch file URLs. Load the fallback only on first use.
  save('local-compiler.js', `window.localCompiler={bytes:"${compiler.toString('base64')}",worker:${JSON.stringify(worker)}}\n`)
  const readerSource = read('editors/vscode/reading/reader.js',view)
  const adapter = readerSource.replace(
    "const { randomBytes } = require('node:crypto')",
    "const randomBytes = n => {\n  const bytes = new Uint8Array(n)\n  globalThis.crypto.getRandomValues(bytes)\n  return {readBigUInt64LE: () => new DataView(bytes.buffer).getBigUint64(0,true)}\n}"
  )
  assert.notEqual(adapter, readerSource, 'browser reader crypto adapter')
  const script = `const module={exports:{}}\n${adapter}\n${read('src/read-worker.js')}`
  save('read-worker.js',script)
  save('reader.wasm',reader)
  save('local-reader.js', `window.localReader={bytes:"${reader.toString('base64')}",worker:${JSON.stringify(script)}}\n`)
}

async function main() {
  for (const dir of [out,site]) fs.mkdirSync(path.join(dir,'skills','qq'),{recursive:true})
  for(const file of ['site.css','home.css','site.js','install.js','library.js','highlight.js']) save(file,read('src/'+file))
  fs.copyFileSync(path.join(__dirname,'brand/share.png'), path.join(site,'share.png'))
  save('qq.svg', mark)
  for(const file of ['wave.svg','quokka.svg','terminal.svg','tracks.svg','summit.svg','explorer.svg','ferry.svg']) save(file,read('brand/'+file))
  save('sans.woff2', fs.readFileSync(path.join(__dirname, 'brand/ibmplexsans.woff2')))
  save('sans-OFL.txt',read('brand/ibmplexsans-OFL.txt'))
  save('mono.woff2', fs.readFileSync(path.join(__dirname, 'brand/ibmplexmono.woff2')))
  save('OFL.txt',read('brand/ibmplexmono-OFL.txt'))
  save('LICENSE.txt',read('LICENSE'))

  const {compiler, reader, flame, orbit, ui, wave} = build(root, qq, view)
  save('flame.html',flame)
  save('orbit.html',orbit)
  save('ui.html',ui)
  save('wave.html',wave)
  runtime(compiler,reader)
  await deadShift()
  const project = await require(path.join(view,'editors/vscode/reading/reader.js')).makeReader(reader, { linesOnly: true })
  const mod = await WebAssembly.compile(compiler)
  const programs = {}
  const buttons = []
  for (const [name, [title,label,input,output]] of Object.entries(examples)) {
    const source = read('src/'+name+'.qq').trimEnd()
    const result = run({compiler:mod,source,arg:input ?? undefined})
    assert(result.ok, result.stderr)
    assert.equal([result.stdout.trimEnd(),result.result].filter(Boolean).join('\n'),output,name)
    const views = [1,2,3].map(style => {
      const {text,lines,mixed,paused} = project(source,style)
      assert(!mixed && !paused, name+' '+style)
      return {text:text.trimEnd(),lines}
    })
    programs[name] = {source,label,input,output,views}
    buttons.push(`<button data-example="${name}" aria-pressed="${name==='links'}">${title}</button>`)
  }
  save('programs.js','const programs='+JSON.stringify(programs)+'\n')
  const p = programs.links
  const overview = require('./src/benchmarks.cjs')({save,read,html,template,header,footer,repo,origin,sourceRevision:revision,root,qq})
  for (const file of ['install.sh','install.ps1']) save(file,read('scripts/'+file,root))
  const assets = repo+'/releases/download/'+version
  const vsix = `<a href="${assets}/qq-${version}.vsix">Download qq-${version}.vsix</a>`
  const checksums = `<a href="${assets}/SHA256SUMS.txt">Checksums</a>`
  const downloads = [
    ['macOS','Apple Silicon','aarch64-macos.tar.gz'],
    ['Linux','x86-64','x86_64-linux.tar.gz'],
    ['Linux','ARM64','aarch64-linux.tar.gz'],
    ['Windows','x86-64','x86_64-windows.zip']
  ].map(([os,cpu,file]) => {
    const format = file.slice(file.indexOf('.'))
    const label = `${format} for ${os} ${cpu}, qq ${version}`
    return `<tr><td>${os}</td><td>${cpu}</td><td><a href="${assets}/qq-${version}-${file}" aria-label="${label}">${format}</a></td></tr>`
  }).join('')
  const shell = (id,title,label='',code='') => template('shell.html',{id,title,label,code,copy:icons.copy})
  const commands = shell('commands','install commands')
  const setup = template('setup.html',{number,commands})
  const starter = shell('starter','first program commands','Terminal',
    'qq init hello\ncd hello\nqq t -t interp\nqq run -t interp -- hello')
  const clipboard = template('clipboard.html',icons)
  const highlight = require('./src/highlight.js')
  const ferry = read('src/ferry.qq').trimEnd()
  const ride = (source,arg) => run({compiler:mod,source,arg,scfg:true})
  const ticket = ride(ferry,'keep')
  assert.equal(ticket.stdout,'Cocoa\n')
  assert.equal(ride(ferry,'cancel').stdout,'Pip\n')
  const invalid = ride(ferry.replace('return ',''),'keep')
  assert(!invalid.ok && !invalid.stdout)
  assert.match(invalid.stderr,/main\.qq:7:\d+: error\[E130\]/)
  const main = template('index.html',{...icons,...sourceLinks,gameRepo,overview,footer,version,setup,starter,clipboard,
    header:header.replace('href="benchmarks.html"','href="#benchmarks"'),
    ferry:highlight(ferry), guest:html(ticket.stdout.trim()),
    checkTicket:shell('check-ticket','safety check command','Check locally','qq check --safety-cfg-cutover main.qq'),
    examples:buttons.join(''), first:html(p.source), input:html(p.input), output:html(p.output),
    reading:html(p.views[0].text), modules:modules.map(m => '<code>'+m+'</code>').join(', ')
  }).replaceAll('href="index.html#','href="#')
  save('index.html', main)
  save('play.html', main.replace('The qq Programming Language</title>', 'Playground · qq</title>'))
  const pages = docs(root, sourceLinks, origin, save)
  for (const slug of ['docs','learn','install','packages']) {
    const body = template(slug+'.html',{
      sample:highlight(p.source), version,number,repo,setup,starter,downloads,checksums,vsix,
      library:highlight('kib(n uint) uint: n*1024\n\ntest "two kibibytes":\n assert(kib(2)==2048)'),
      app:highlight('import units/lib\n\nmain() uses io: print_u(lib.kib(2))'),
      tag:sourceLinks.blob, release:repo+'/releases/tag/'+version
    })
    const title = body.match(/<h1>([^<]+)<\/h1>/)[1]
    const toc = [...body.matchAll(/<h2 id="([^"]+)">([^<]+)/g)].map(([,id,title])=>({id,title}))
    pages.push({slug,title,body:slug === 'install' ? body+clipboard : body,toc})
  }
  // Source line numbers belong to the checkout that supplied the signatures.
  pages.push(require('./src/library.cjs').library(root,qq,repo+'/blob/'+revision,html))
  require('./src/docs.cjs').render(pages,{header,footer,version,revision,repo,html,save,icons,vsix,checksums,gameRepo})
  const entries = urls.sort().map(url => '<url><loc>' + url + '</loc></url>').join('\n')
  fs.writeFileSync(path.join(site,'sitemap.xml'), '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries + '\n</urlset>\n')
  fs.writeFileSync(path.join(site,'robots.txt'), 'Sitemap: '+origin+'sitemap.xml\n')
  checkTree(site)
  checkTree(out)
  const links = checkGitHubLinks(site) + checkGitHubLinks(out)
  assert(links > 0, 'No qq GitHub links checked')
  console.log(version, Object.keys(programs).length,'programs checked in Wasm and three reading styles')
}
main().catch(e => {console.error(e);process.exitCode=1})
