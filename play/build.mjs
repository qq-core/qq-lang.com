import {execFileSync} from 'node:child_process'
import {copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import favicons from '../src/favicons.cjs'
import {boundMemory, run} from './worker.mjs'

const here = name => new URL(name, import.meta.url)
export const gameFiles = ['game.qq', 'arena.qq', 'art.qq', 'sound.qq']
export const modules = ['bytes', 'encoding', 'html', 'iter', 'map', 'map_iter', 'mem', 'owned_map', 'sort', 'str', 'str_float', 'vec']

function compile(root, qq, stage, file, source = 'selfhost/src/' + file + '.qq', release = false) {
  execFileSync(qq, ['build', '-t', 'web', ...(release ? ['--release'] : []), source, '-o', join(stage, file)], {
    cwd: root, stdio: 'inherit',
    env: {...process.env, QQ_STD: join(root,'std'), TMPDIR: stage, TEMP: stage, TMP: stage}
  })
  const wasm = boundMemory(readFileSync(join(stage, file, 'app.wasm')))
  if (!WebAssembly.validate(wasm)) throw Error('Invalid ' + file + ' Wasm')
  return Buffer.from(wasm)
}

export function buildReader(view, qq, stage) {
  return compile(view, qq, stage, 'view')
}

export function build(repo, qq, header, arrow, profile, releaseBuild) {
  // All compiler inputs, including the generated SDK module, stay in a temporary tree.
  const stage = mkdtempSync(join(tmpdir(), 'qq-play-'))
  try {
    const src = join(stage, 'selfhost', 'src')
    const std = join(stage, 'std')
    cpSync(join(repo, 'selfhost'), join(stage, 'selfhost'), {recursive: true, verbatimSymlinks: true})
    cpSync(join(repo, 'std'), std, {recursive: true})
    for (const file of ['play.qq', 'play_std.qq']) copyFileSync(here(file), join(src, file))
    // Resolve private helpers with the same compiler that builds the playground.
    const roots = [...modules, 'gfx', 'math'].map(name => 'std/' + name + '.qq')
    const {mods} = JSON.parse(execFileSync(qq, ['map', '--summary', '--no-edges', '--json', ...roots], {
      cwd: stage, env: {...process.env, QQ_STD: std}, encoding: 'utf8'
    }))
    const rows = mods.map(({m: name}) => {
      const source = readFileSync(join(std, name + '.qq'), 'utf8')
      return '  "' + name + '": ' + JSON.stringify(source)
    })
    const local = gameFiles.slice(1).map((file,i) => '  "' + file.slice(0,-3) + '": ' + (i+1))
    function playground(byteColumns) {
      writeFileSync(join(src, 'play_std_sources.qq'), `BYTE_COLUMNS = ${byteColumns}

local(name str) uint:
 match name:
${local.join('\n')}
  _: 0

source(name str,files const []str) str:
 i=local(name)
 if i>0: return if i<files.len: files[i] else: ""
 if files.len==1&&name in "gfx","math": return ""
 match name:
${rows.join('\n')}
  _: ""
`)
      return compile(stage, qq, stage, 'play')
    }

    const demoScript = readFileSync(here('../src/demos.js'), 'utf8')
    function demo(file, source, title, link, release = false) {
      const wasm = compile(repo, qq, stage, file, source, release)
      const asset = name => readFileSync(join(stage, file, name), 'utf8')
      const runtime = asset('qq_web.js').replaceAll('./app.wasm', 'data:application/wasm;base64,' + wasm.toString('base64'))
      const capture = file === 'graph' && profile ? '<a href="docs.html#profile">Record stacks</a>' : ''
      const page = asset('index.html')
        .replace(/<title>[^<]*<\/title>/, `<title>${title} · qq</title>
${favicons.links}`)
        .replace(/<style>[\s\S]*?<\/style>/, '<meta name="theme-color" content="#fffaf0"><script src="site.js"></script><link rel="stylesheet" href="site.css">')
        .replace('</head>', '<link rel="stylesheet" href="demos.css"></head>')
        .replace('<body>', () => `<body class="example-app ${file==='graph'?'flame':file}-app">${header}
          <div class="back"><a href="examples.html">${arrow} Examples</a>${capture}<a href="${link}">Build instructions ${arrow}</a></div>
          <main id="main" tabindex="-1"><h1>${title}</h1><p>This example needs JavaScript and WebAssembly.</p></main>`)
        .replace('<script type="module" src="./qq_web.js">', () => '<script type="module">' + runtime + '\n' + demoScript)
      if (!page.includes('data:application/wasm')) throw Error('Cannot inline the generated WebAssembly module.')
      if (runtime.includes('./app.wasm')) throw Error('Cannot inline every generated WebAssembly URL.')
      return page
    }
    const compiler = playground(false)
    const byteCompiler = releaseBuild && playground(true)
    const sourceWithFormat = 'main() uses alloc mem io:\n puts(f"Hello, {arg(1)}!")\n'
    const format = run({compiler,source:sourceWithFormat,arg:'Cocoa'})
    assert(format.ok,format.stderr)
    assert.equal(format.stdout,'Hello, Cocoa!\n','A formatted string loads its library without an import')
    // The site and a downloaded project must compile the same game.
    const cwd = fileURLToPath(here('../dead-shift/'))
    const source = gameFiles.map(file => readFileSync(join(cwd,file),'utf8'))
    const game = run({compiler,source})
    assert(game.ok,game.stderr)
    const binary = join(stage,'game.wasm')
    execFileSync(qq,['build','-t','wasm32','--release','-o',binary,gameFiles[0]], {
      cwd, stdio:'inherit', env:{...process.env,QQ_STD:std}
    })
    assert(Buffer.from(game.bytes).equals(boundMemory(readFileSync(binary),512)), 'Dead Shift differs from the command-line build')
    writeFileSync(binary,game.bytes)
    execFileSync(process.execPath,['test.mjs',binary],{cwd,stdio:'inherit'})
    const flame = demo('graph', 'examples/flamegraph/main.qq', 'Flame graph', 'examples.html#draw-a-flame-graph-in-the-browser')
    const orbit = demo('orbit', 'examples/particle_field.qq', 'Orbit lab', 'examples.html#move-96-bodies-under-gravity', true)
    const ui = demo('ui', 'examples/web_ui.qq', 'Reflected UI', 'examples.html#edit-controls-generated-from-types', true)
    const wave = demo('wave', 'examples/web_wave.qq', 'A4 waveform', 'examples.html#plot-a-sound-wave', true)
    return {compiler, byteCompiler, flame, orbit, ui, wave}
  } finally {
    rmSync(stage, {recursive: true, force: true})
  }
}
