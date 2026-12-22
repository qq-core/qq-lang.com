import {execFileSync} from 'node:child_process'
import {copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {boundMemory} from './worker.mjs'

const here = name => new URL(name, import.meta.url)
export const modules = ['bytes', 'encoding', 'html', 'iter', 'map', 'map_iter', 'mem', 'sort', 'str', 'str_float', 'vec']

export function build(repo, qq, view = repo) {
  // All compiler inputs, including the generated SDK module, stay in a temporary tree.
  const stage = mkdtempSync(join(tmpdir(), 'qq-play-'))
  try {
    const src = join(stage, 'selfhost', 'src')
    const std = join(stage, 'std')
    cpSync(join(repo, 'selfhost', 'src'), src, {recursive: true})
    cpSync(join(repo, 'std'), std, {recursive: true})
    for (const file of ['play.qq', 'play_std.qq']) copyFileSync(here(file), join(src, file))
    // map_hash has no public declarations. Both map and map_iter import it.
    const rows = [...modules, 'map_hash'].map(name => {
      const source = readFileSync(join(std, name + '.qq'), 'utf8')
      return '  "' + name + '": ' + JSON.stringify(source)
    })
    writeFileSync(join(src, 'play_std_sources.qq'),
      'source(name str) str:\n match name:\n' + rows.join('\n') + '\n  _: ""\n')

    function compile(root, file, source = 'selfhost/src/' + file + '.qq') {
      execFileSync(qq, ['build', '-t', 'web', source, '-o', join(stage, file)], {
        cwd: root, stdio: 'inherit',
        env: {...process.env, QQ_STD: join(root,'std'), TMPDIR: stage, TEMP: stage, TMP: stage}
      })
      const wasm = boundMemory(readFileSync(join(stage, file, 'app.wasm')))
      if (!WebAssembly.validate(wasm)) throw Error('Invalid ' + file + ' Wasm')
      return Buffer.from(wasm)
    }
    const graph = compile(repo,'graph','examples/flamegraph/main.qq')
    const asset = name => readFileSync(join(stage,'graph',name),'utf8')
    const runtime = asset('qq_web.js').replace('./app.wasm','data:application/wasm;base64,'+graph.toString('base64'))
    const flame = asset('index.html')
      .replace('<title>main</title>', '<title>Flame graph · qq</title><link rel="icon" href="qq.svg" type="image/svg+xml">')
      .replace('<body>','<body><div style="max-width:990px;margin:20px auto 0;padding:0 24px"><a style="color:inherit" href="index.html">← qq</a> &nbsp; <a style="color:inherit" href="examples.html#draw-a-flame-graph-in-the-browser">Source and build instructions</a></div>')
      .replace('<script type="module" src="./qq_web.js">', () => '<script type="module">'+runtime)
    if (!flame.includes('data:application/wasm')) throw Error('Cannot inline the generated WebAssembly module.')
    return {compiler:compile(stage,'play'), reader:compile(view,'view'), flame}
  } finally {
    rmSync(stage, {recursive: true, force: true})
  }
}
