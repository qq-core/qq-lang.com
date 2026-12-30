const fs = require('node:fs')
const {hash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')
const cards = require('./brand/cards.cjs')
const catalogue = require('./showcase/catalog.cjs')
const showcase = require('./showcase/render.cjs')
const icons = require('./src/icons.cjs')
const {build, buildReader, gameFiles} = require('./play/build.mjs')
const {playerHTML, renderer} = require('./dead-shift/renderer.mjs')
const {run} = require('./play/worker.mjs')
const {diagnosticsUseBytes,retainPlaygroundFiles} = require('./src/playground-assets.cjs')
const {docs} = require('./src/markdown.cjs')
const {coverageCommand,packageExample} = require('./src/language-guide.cjs')
const readSpans = require('./src/read-worker.js')
const {checkGitHubLinks,releaseFiles,requireReleaseCheckout} = require('./src/github_links.cjs')
const {agentFiles,compressed,borrowedLineGuide,profileAvailable,profileGuide} = require('./src/guides.cjs')
const {releaseEditors,packageLinks,debugLink} = require('./src/editor-integrations.cjs')

// Check the source, including this file, and the two finished trees. Some text
// comes from the compiler checkout and some files bypass save().
const internal = /(?<![a-z0-9])(?:(?:local)?[g]emini\w*|[a]stra\w*|[s](?:cfg\d*|tage3)|[m]odern|[m]ir|[b]randex|[o]penlux|[r]oast[-_]\d+|@[v]iew(?![-_])|[d]x[-_ ](?:lab|trials?)|[t]\d{2,}|[m]3[ab]|[f][-_]\d{3,}|[i]ssue[-_ ]*#?\d+|[f]inding[-_ ]*#?\d+|[t]rial[-_ ]*#?\d+|[a]gent[-_ ]*#?\d+|(?:[p]ass|[t]rain)\s*#\w*|board(?:_(?:sub|ops))?[.]md|roadmap[_-]master|qq[_-]collab|fleet[_-]caps|status[_-]for[_-]aleksis)(?![a-z0-9])/i
const splitRow = /\bqq(?:\s*\(\s*|\s+)(?:direct\b|native\b|c11(?:\s*\+\s*clang)?\b)|\bqq['’]s?\s+(?:direct|native|c11)\b|\bqq[-_](?:direct|native|targets)\b|\bdirectMs\b|--target\s+both\b|\b(?:direct|native)\s+(?:and|vs\.?|versus)\s+(?:native|c11|clang)\b|\bboth\s+qq\s+(?:builds?|backends?)\b/i
const ignored = new Set(['.git','.proof','node_modules','out','preview','public','logs','proof','tmp','__pycache__','.DS_Store'])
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
    if (source && (dir === __dirname && ignored.has(name) || name === '.DS_Store' || name.startsWith('.env'))) continue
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

const args = process.argv.slice(2)
const releaseBuild = args[0] === '--release'
if (releaseBuild) {
  args.shift()
  if (args.length !== 2) throw new Error('Usage: npm run build:release -- QQ_CHECKOUT QQ_COMPILER')
}
const root = path.resolve(args[0] || '..')
const qq = path.resolve(args[1] || path.join(root, 'bin/qq'))
const view = path.resolve(args[2] || root)
const repository = 'qq-core/qq'
const repo = 'https://github.com/' + repository
const gameRepo = 'https://github.com/qq-core/qq-lang.com/tree/main/dead-shift'
const origin = 'https://qq-lang.com/'
const read = (name, dir = __dirname) => fs.readFileSync(path.join(dir, name), 'utf8')
const mark = read('brand/qq.svg')
const favicon = 'data:image/svg+xml;base64,' + Buffer.from(mark).toString('base64')

const urls = []
const descriptions = {
  index: 'A general-purpose language for coding agents. Try qq in your browser, see what the compiler checks and compare run times and source tokens.',
  play: 'Edit and run qq examples in your browser. Read the same program in a Python, JavaScript or Go style as you type.',
  docs: 'Write your first test in qq, follow the language guide or look up a standard library function.',
  packages: 'Create a qq library, use it from an app, share it through Git and check the lockfile offline.',
  install: 'Install qq on macOS, Linux or Windows. Pin the compiler and standard library for an agent or CI job, check for updates or download the release archives.',
  learn: 'Try qq in your browser or install it and run your first test on macOS, Linux or Windows.',
  download: 'Download the qq compiler, standard library, language server and VS Code extension.',
  safety: 'Change a ferry booking to see when the qq compiler will let you reuse a borrowed name.',
  tour: 'Walk through a ten-line qq program. Extract links from HTML, handle a missing attribute and see what the compiler checks.',
  library: 'Search the qq standard library by module, type or function. Follow a signature back to its definition.',
  guide: 'Write and test a log parser in qq. Try a change, read the compiler message and fix a borrow, a move or a missing effect.',
  agents: 'Try qq on a task from your own project. Check platform support, run the same tests and count the edits and retries.',
  editor: 'Install the qq VSIX in VS Code, Cursor or Devin Desktop. Get compiler diagnostics, debug a program or use the Tree-sitter grammar.',
  examples: 'Fly over a mountain range, mix a beat or pull galaxies apart. Explore qq and WebAssembly in your browser and download the projects.',
  ...Object.fromEntries(Object.entries(catalogue).map(([id,demo])=>[id,demo.about])),
  reference: 'Look up qq types, syntax, borrowing, effects and compilation targets in the language specification.',
  stability: 'Check which qq features and compiler interfaces are stable, evolving or experimental before choosing a toolchain.',
  contributing: 'Build and test the qq compiler and standard library from source, starting with the Rust bootstrap compiler.',
  benchmarks: 'Compare run time, source tokens and peak memory for qq, Rust, Go and Python. Read the programs and run them yourself.',
  flame: 'Paste folded stack samples into a flame graph written in qq. Inspect each frame in your browser using WebAssembly.',
  orbit: 'Move 96 bodies under gravity in a qq WebAssembly app. Try three presets, drag to attract bodies and watch the energy drift.',
  ui: 'Edit nested settings with controls generated from qq types. This WebAssembly app renders with WebGPU or Canvas2D.',
  wave: 'Play A4 and inspect its sampled waveform in a qq Web Audio and WebGL2 demo.'
}

// Serve /docs/ and /play/ under either a custom domain or a GitHub Pages project.
// The offline copy keeps explicit filenames so links work when opened from disk.
const pageRoute = slug => slug === 'index' ? '' : slug+'/'
const versions = new Map()
function assetURL(file) {
  assert(versions.has(file), 'Missing asset '+file)
  return file+'?v='+versions.get(file)
}
function save(file, contents) {
  if (/\.(css|js|svg|png|jpg|wasm)$/.test(file)) versions.set(file,hash('sha256',contents).slice(0,12))
  if (file.endsWith('.html')) contents = contents.replace('href="qq.svg"', 'href="'+favicon+'"')
  fs.writeFileSync(path.join(out, file), contents)
  if (file.startsWith('local-')) return
  if (file.endsWith('.html')) {
    const slug = file.slice(0,-5)
    const route = pageRoute(slug)
    urls.push(origin + route)
    contents = contents.replace(/(data-src|src|href)="([\w-]+\.(?:css|js|svg|png|jpg))"/g, (_,attr,file) => attr+'="'+assetURL(file)+'"')
    const summary = descriptions[slug]
    assert(summary,'Missing page description for '+slug)
    const description = html(summary)
    const title = contents.match(/<title>(.*?)<\/title>/)[1]
    let image = origin+'share.png?v=summit'
    let alt = 'qq. A general-purpose language for coding agents. Cocoa the quokka plants the qq flag at the summit.'
    if (route) {
      assert(Object.hasOwn(cards,slug), 'Missing link preview for '+slug)
      const png = fs.readFileSync(path.join(__dirname,'brand/cards',slug+'.png'))
      assert(png.readUInt32BE(16)===1200 && png.readUInt32BE(20)===630, 'Invalid preview size for '+slug)
      fs.mkdirSync(path.join(site,route), {recursive:true})
      fs.writeFileSync(path.join(site,route,'share.png'),png)
      image = origin+route+'share.png?v='+hash('sha256',png).slice(0,12)
      alt = html(cards[slug].join(' '))
      file = route+'index.html'
      contents = contents.replace(/(<a\b[^>]*?\s)href="#/g,'$1href="'+route+'#')
    }
    const base = route ? '../' : './'
    contents = contents.replace('<head>', `<head><base href="${base}">
<link rel="canonical" href="${origin}${route}">
<meta name="description" content="${description}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${origin}${route}">
<meta property="og:title" content="${title}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${alt}">`)
    contents = contents.replace(/(href|action)="([\w-]+)\.html(?=["?#])/g, (_, attr, name) => attr+'="'+(pageRoute(name) || './'))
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
const revision = releaseBuild ? requireReleaseCheckout(root,version)
  : fs.existsSync(path.join(root,'.git'))
    ? execFileSync('git', ['rev-parse','HEAD'], {cwd:root, encoding:'utf8'}).trim() : version
checkTree(__dirname,true)
const {tagAvailable,has:hasReleaseFile} = releaseFiles(root,version)
if (!tagAvailable) {
  console.warn(`Release-specific editor and profiling instructions are hidden. Build from a Git checkout with the ${version} tag to include them.`)
}
const profile = profileAvailable(hasReleaseFile,root,qq)
const coverage = coverageCommand(execFileSync(qq,['test','--help'],{cwd:root,encoding:'utf8',timeout:5000}))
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
const headerWithCurrent = (link, state) =>
  header.replace(`href="${link}.html"`, `href="${link}.html" aria-current="${state}"`)
const footer = `<footer class="end"><div class="wrap">
  <a class="end-mark" href="index.html" aria-label="qq home">${logo}</a>
  <div class="credit">© 2026 The qq contributors</div>
  <div class="end-links"><a href="examples.html">Examples</a><a href="agents.html">For agents</a><a href="editor.html">Editors</a></div>
  <img src="wave.svg" width="51" height="44" alt="">
</div></footer>`
const clipboard = template('clipboard.html',icons)
const copyPrompt = `<button class="button" id="agent" hidden>${icons.copy} Copy agent prompt</button>`
const agent = `<a class="button" id="agent-link" href="agents.html#agent-prompt">View agent prompt ${icons.arrow}</a>${copyPrompt}`
const prompt = 'Read https://qq-lang.com/llms.txt. Use the linked ai.txt as needed. Try one small, representative task from this project in qq. Use a separate directory and the same acceptance tests. Report elapsed time, retries, blockers and token counts if measured. Would you use qq here? Why?'

function page(slug, title, cls, body, scripts, style='home') {
  const tags = scripts.map(name => `<script src="${name}.js"></script>`).join('')
  save(slug+'.html', `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#fffaf0">
<title>${title}</title>
<link rel="icon" href="qq.svg" type="image/svg+xml">
<script src="site.js"></script>
<link rel="stylesheet" href="site.css">
<link rel="stylesheet" href="${style}.css">
</head>
<body class="${cls}">${slug==='learn' ? headerWithCurrent('learn','page') : header}
<main id="main" tabindex="-1">${body}</main>
${footer}${tags ? clipboard : ''}
${tags}</body></html>`)
}

const examples = {
  links: ['Extract links', 'HTML', '<a href="/docs">Read <b>the docs</b></a>', 'Read the docs -> /docs'],
  requests: ['HTTP logs', 'Path, status, ms', '/docs 200 18\n/search 200 163\n/checkout 503 842', '/checkout took 842 ms\nSlow: 1   5xx: 1'],
  latency: ['Latency', 'Milliseconds', '8 21 7 16 67 4 12 44 19 97 9 28 10 27 231 3 16 14 11 1230 2 8 19 26 641', 'p50 = 16 ms\np95 = 641 ms\np100 = 1230 ms'],
  counts: ['Word counts', 'Words', 'Go go qq QQ qq', 'go 2\nqq 3'],
  packet: ['Binary packet', 'Hex', '000668656c6c6f21', '6 B -> hello!'],
  fib: ['Fibonacci', '', null, '6765'],
  hello: ['Hello, world', '', null, 'hello from qq']
}
const editorScript = (...files) => ['draft','diagnostics',...files].map(file => read('src/'+file+'.js')).join('\n')
async function deadShift() {
  const names = [...gameFiles, 'renderer.qq', 'shaders.qq', 'player.html', 'renderer.mjs', 'build.mjs', 'test.mjs', 'README.md']
  const project = Object.fromEntries(names.map(name => [name,read('dead-shift/'+name)]))
  project.LICENSE = read('LICENSE')
  const {bindings,wasm} = await renderer(qq, {...process.env, QQ_STD:path.join(root,'std')})
  const art = file => read('brand/dead-shift/'+file+'.svg')
  const pane = template('dead-shift/panel.html', {
    ...icons, gameRepo, zombie:art('zombie'), moonPixel:art('moon'), shells:art('shells')
  })
  const markup = '<link rel="stylesheet" href="'+assetURL('site.css')+'"><style>'+read('src/dead-shift/panel.css')+'</style>'+pane
  // Load the source, editor and player together on the first visit to Dead Shift.
  const script = editorScript('dead-shift/editor','dead-shift/download','dead-shift/player')
  const args = [markup, project, gameFiles, bindings].map(arg=>JSON.stringify(arg)).join(',')
  save('dead-shift.js', `(function(host,markup,project,files,bindings,gpu){\n${playerHTML}\n${script}\n})(el('shift'),${args},decodeBytes('${wasm.toString('base64')}'))\n`)
  save('court.jpg',fs.readFileSync(path.join(__dirname,'brand/dead-shift/court.jpg')))
}

function checkReader(project) {
  const source = 'import std/str\nprobe(s str) bool: str.ends_with(s,".qq")\n'
  const word = 'ends_with'
  const offset = source.indexOf(word)
  for (const [i, translated] of ['endswith','endsWith','HasSuffix'].entries()) {
    const {text,sites,mixed,paused} = project(source,i+1)
    const linked = readSpans(sites).some(([start,end,at,until]) =>
      start === offset && source.slice(start,end) === word && text.slice(at,until) === translated)
    if (mixed || paused || !linked) throw Error(
      'The reader cannot link translated words to qq source. Pass a compatible reader checkout as the third build argument. See Build in README.md.'
    )
  }
}

function runtime(compiler, reader, byteColumns) {
  const columnSection = 'qq.character-columns'
  if (!byteColumns) {
    // An empty Wasm custom section names the diagnostic format of this binary.
    const name = Buffer.from(columnSection)
    compiler = Buffer.concat([compiler,Buffer.of(0,name.length+1,name.length),name])
  }
  const worker = read('play/worker.mjs').replaceAll('export function ', 'function ')
  save('prompt.js', `const agentPrompt = ${JSON.stringify(prompt)}\n`+read('src/prompt.js'))
  // Older pages can still ask for the byte-column compiler at its original URL.
  const compilerFile = byteColumns ? 'compiler.wasm' : 'compiler-characters.wasm'
  save(compilerFile, compiler)
  // Keep the worker URL used by older tabs paired with their compiler.
  save('run-worker.js', worker)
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
  const lazy = ['reader.wasm','read-worker.js','dead-shift.js']
  const files = {
    'compiler.wasm':assetURL(compilerFile), 'worker.js':assetURL('run-worker.js'),
    ...Object.fromEntries(lazy.map(file=>[file,assetURL(file)]))
  }
  const runtime = `const browserFiles=${JSON.stringify(files)}\nconst columnSection=${JSON.stringify(columnSection)}\n`+
    ['bytes','runner','runtime'].map(name=>read('src/'+name+'.js')).join('\n')
  save('runtime.js',runtime)
  save('playground.js',runtime+'\n'+editorScript('editor-positions','playground'))
}

// Build in isolation so a failed check leaves the last preview usable.
const tmp = path.join(__dirname,'tmp')
fs.mkdirSync(tmp,{recursive:true})
const stage = fs.mkdtempSync(path.join(tmp,'build-'))
const out = path.join(stage,'out')
const site = path.join(stage,releaseBuild ? 'public' : 'preview')
let keepStage = false
function replaceOutputs(outputs) {
  const moves = []
  function move(from,to) {
    fs.renameSync(from,to)
    moves.push([from,to])
  }
  try {
    for (const [dir,target] of outputs) {
      if (fs.existsSync(target)) move(target,dir+'.old')
      move(dir,target)
    }
  } catch (error) {
    // Restore the offline and HTTP copies together, including the preview marker.
    const errors = [error]
    for (const [from,to] of moves.reverse()) {
      try { fs.renameSync(to,from) } catch (undo) { errors.push(undo) }
    }
    if (errors.length > 1) {
      keepStage = true
      throw new AggregateError(errors,'Could not restore all outputs. Check the saved files in '+stage)
    }
    throw error
  }
}
async function main() {
  const reader = buildReader(view,qq,stage)
  const project = await require(path.join(view,'editors/vscode/reading/reader.js')).makeReader(reader)
  checkReader(project)
  const outputs = [out,site].map(dir=>[dir,path.join(__dirname,path.basename(dir))])
  for (const [dir,target] of outputs) {
    const existing = fs.lstatSync(target,{throwIfNoEntry:false})
    assert(!existing || (existing.isDirectory() && !fs.existsSync(path.join(target,'.git'))),
      'Expected a generated directory at '+target)
    fs.mkdirSync(path.join(dir,'skills','qq'),{recursive:true})
  }
  // Pair the offline tests with this build when both HTTP directories exist.
  if (!releaseBuild) fs.writeFileSync(path.join(out,'.preview'),'')
  // Source line numbers belong to the checkout that supplied the signatures.
  const libraryPage = require('./src/library.cjs').library(root,qq,repo+'/blob/'+revision,html)
  const pages = docs(root, sourceLinks, origin, save, !releaseBuild, libraryPage.moduleSizes)
  for (const file of ['site.css','demos.css','welcome.css','site.js','tabs.js','ticket.js','install.js','library.js','highlight.js']) save(file,read('src/'+file))
  save('home.css',['playground','ticket','home','editor','workspace','projects'].map(name=>read('src/'+name+'.css')).join('\n'))
  fs.copyFileSync(path.join(__dirname,'brand/share.png'), path.join(site,'share.png'))
  save('qq.svg', mark)
  for (const file of ['wave','quokka','pack','reader','ferry','alpine']) save(file+'.svg',read('brand/'+file+'.svg'))
  save('alpine-night.svg',require('./brand/night.cjs')(read('brand/alpine.svg')))
  save('sans.woff2', fs.readFileSync(path.join(__dirname, 'brand/ibmplexsans.woff2')))
  save('sans-OFL.txt',read('brand/ibmplexsans-OFL.txt'))
  save('mono.woff2', fs.readFileSync(path.join(__dirname, 'brand/ibmplexmono.woff2')))
  save('OFL.txt',read('brand/ibmplexmono-OFL.txt'))
  save('LICENSE.txt',read('LICENSE'))

  const {compiler, flame, orbit, ui, wave} = build(root, qq, header, icons.arrow, profile)
  save('flame.html',flame)
  save('orbit.html',orbit)
  save('ui.html',ui)
  save('wave.html',wave)
  await deadShift()
  showcase.render({page,save,qq,root,html,stage,revision})
  const mod = await WebAssembly.compile(compiler)
  runtime(compiler,reader,diagnosticsUseBytes(mod))
  const programs = {}, buttons = []
  for (const [name, [title,label,input,expected]] of Object.entries(examples)) {
    const source = read('src/'+name+'.qq').trimEnd()
    const result = run({compiler:mod,source,arg:input ?? undefined})
    assert(result.ok,name+': '+result.stderr)
    // A terminal uses the return value of main as the exit status.
    assert.equal(result.result,null,name+' should print its result')
    assert.equal(result.stdout,expected+'\n',name)
    const views = [1,2,3].map(style => {
      const {text,lines,mixed,paused,sites} = project(source,style)
      assert(!paused && !mixed, name+' '+style)
      return {text:text.trimEnd(),lines,words:readSpans(sites)}
    })
    programs[name] = {source,label,input,output:expected,views}
    buttons.push(`<button data-example="${name}" aria-pressed="${name==='links'}">${title}</button>`)
  }
  save('programs.js','const programs='+JSON.stringify(programs)+'\n')
  const p = programs.links
  const {body,scores} = require('./src/benchmarks.cjs')({save,read,html,template,repo,origin,sourceRevision:revision,root,qq})
  for (const file of ['install.sh','install.ps1']) save(file,read('scripts/'+file,root))
  const assets = repo+'/releases/download/'+version
  const vsix = `<a href="${assets}/qq-${version}.vsix">Download qq-${version}.vsix</a>`
  const checksums = `<a href="${assets}/SHA256SUMS.txt">Checksums</a>`
  const files = [
    ['macOS','Apple Silicon','aarch64-macos.tar.gz'],
    ['Linux','x86-64','x86_64-linux.tar.gz'],
    ['Linux','ARM64','aarch64-linux.tar.gz'],
    ['Windows','x86-64','x86_64-windows.zip']
  ]
  const downloads = files.map(([os,cpu,file]) => {
    const format = file.slice(file.indexOf('.'))
    const label = `${format} for ${os} ${cpu}, qq ${version}`
    return `<tr><td>${os}</td><td>${cpu}</td><td><a href="${assets}/qq-${version}-${file}" aria-label="${label}">${format}</a></td></tr>`
  }).join('')
  const macosLauncherNote = version === 'v0.8.21'
    ? `<p>With System Integrity Protection enabled, macOS clears <code>DYLD_LIBRARY_PATH</code> when the <a href="${repo}/issues/49">installed v0.8.21 launcher</a> starts <code>/bin/sh</code>. If your native runs or tests need that variable, run <code>./bin/qq</code> from the extracted Apple Silicon SDK.</p>`
    : ''
  const shell = (id,title,label='',code='') => template('shell.html',{id,title,label,code,copy:icons.copy})
  const commands = shell('commands','install commands')
  const setup = template('setup.html',{number,commands})
  const commandHint = '<span class="setup-note" hidden>In the docs, replace <code>qq</code> at the start of a command with <code id="guide-command"></code>.</span>'
  const starter = shell('starter','first program commands','Terminal',
    'qq init hello\ncd hello\nqq t -t interp\nqq run -t interp -- hello')
  const highlight = require('./src/highlight.js')
  const booking = require('./src/booking.cjs')
  const ticket = booking.render({run,compiler:mod,template,highlight})
  const playground = home => template('playground.html', {
    ...icons,examples:buttons.join(''),first:html(p.source),input:html(p.input),output:html(p.output),
    reading:html(p.views[0].text),
    heading:home?'<h2>Try qq</h2>':'<h1>Try qq</h1>',
    command:shell('local-command','Bash command','Bash'),
    panel:home?'hidden role="tabpanel" aria-labelledby="tab-try"':'aria-label="qq playground"',
    comparison:home?'id="comparison"':'',
    compare:home?'<button id="compare" aria-expanded="false" aria-controls="comparison">Read as Python, JS or Go</button>':''
  })
  const scripts = ['highlight','programs','playground']
  const home = template('index.html',{
    showcase:showcase.tiles(['galaxy','inks','ridge']),
    ...icons,...require('./src/home.cjs').report(scores,html),agent,playground:playground(true),ticket:ticket(true),
    options:Object.entries(examples).map(([name,[title]])=>`<option value="${name}">${title}</option>`).join('')
  })
  page('index','The qq Programming Language','tabs-home',home,[...scripts,'prompt','ticket','tabs'])
  page('play','Playground · qq','solo',playground(false),['highlight','programs','playground'])
  page('safety','Memory safety · qq','memory-page',ticket(false)+
    '<div class="wrap next-read"><a href="learn.html">Back to Learn</a> · <a href="guide.html#ownership-and-effects">Ownership and effects</a></div>',
    ['highlight','runtime','ticket'])
  page('learn','Get started with qq','first-visit',template('learn.html',{...icons,agent,setup,starter,commandHint}),['install','prompt'],'welcome')
  const packages = files.map(([os,cpu,file])=>[os,cpu,`${assets}/qq-${version}-${file}`])
  packages.push(['VS Code','Extension',`${assets}/qq-${version}.vsix`])
  const transfers = Object.entries(Object.groupBy(packages,([os])=>os)).map(([os,items])=>{
    const links = items.map(([,label,url])=>`<a href="${url}">${icons.download} ${label}</a>`)
    return `<section class="transfer"><h3>${os}</h3><div>${links.join('')}</div></section>`
  }).join('\n')
  const release = repo+'/releases/tag/'+version
  page('download','Download qq '+version,'downloads',
    template('download.html',{...icons,version,transfers,checksums,release,repo}),[],'welcome')
  const editors = releaseEditors(hasReleaseFile,root,version,qq)
  if (releaseBuild && editors.formatters && !editors.sdkFormatters) {
    console.warn(`The editor guide omits the installed GDB and LLDB formatter paths. To include them, use bin/qq and share/qq/debug/ from the same ${version} Linux or macOS SDK.`)
  }
  const editorPackages = packageLinks(editors)
  const editorDebug = '<p>'+debugLink(editors,version)+'</p>'
  pages.push({slug:'benchmarks',body,title:'Benchmarks'})
  for (const slug of ['docs','tour','install','packages']) {
    const body = template(slug+'.html',{
      ...icons,sample:highlight(p.source),sampleInput:html(p.input),sampleOutput:html(p.output),
      version,number,repo,setup,commandHint,downloads,checksums,vsix,
      library:highlight(packageExample.library),app:highlight(packageExample.app),workspace:html(packageExample.workspace),
      configHeader:html(packageExample.header),bridge:html(packageExample.bridge),caller:highlight(packageExample.caller),linkTable:html(packageExample.link),
      tag:sourceLinks.blob,release,macosLauncherNote,editorPackages,editorDebug,profileGuide:profile ? profileGuide(repo,version) : '',
      agentFiles,compressed:highlight(compressed),borrowedLine:slug === 'docs' ? borrowedLineGuide(libraryPage) : ''
    })
    const title = body.match(/<h1>([^<]+)<\/h1>/)[1]
    pages.push({slug,title,body})
  }
  pages.push(libraryPage)
  require('./src/docs.cjs').render(pages,{headerWithCurrent,footer,version,revision,repo,html,save,icons,vsix,checksums,gameRepo,clipboard,
    agent:copyPrompt,prompt,programs,editors,profile,coverage})
  const entries = urls.sort().map(url => '<url><loc>' + url + '</loc></url>').join('\n')
  fs.writeFileSync(path.join(site,'sitemap.xml'), '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries + '\n</urlset>\n')
  fs.writeFileSync(path.join(site,'robots.txt'), 'Sitemap: '+origin+'sitemap.xml\n')
  fs.writeFileSync(path.join(site,'CNAME'),new URL(origin).hostname+'\n')
  fs.writeFileSync(path.join(site,'.nojekyll'),'')
  checkTree(site)
  checkTree(out)
  const links = checkGitHubLinks(site,root,revision,version) + checkGitHubLinks(out,root,revision,version)
  assert(links > 0, 'No qq GitHub links checked')
  // Validate new content above. Only unchanged published files can carry the older worker interface.
  if (releaseBuild) retainPlaygroundFiles(site,path.join(__dirname,'public'))
  replaceOutputs(outputs)
  console.log(version, Object.keys(programs).length,'programs checked in Wasm and three reading styles')
  console.log('Open out/index.html or serve '+path.basename(site)+'/ over HTTP.')
}
main().catch(e => {console.error(e);process.exitCode=1})
  .finally(()=>{ if (!keepStage) fs.rmSync(stage,{recursive:true,force:true}) })
