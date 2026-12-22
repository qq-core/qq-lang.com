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

    function compile(root, file, source = 'selfhost/src/' + file + '.qq', release = false) {
      execFileSync(qq, ['build', '-t', 'web', ...(release ? ['--release'] : []), source, '-o', join(stage, file)], {
        cwd: root, stdio: 'inherit',
        env: {...process.env, QQ_STD: join(root,'std'), TMPDIR: stage, TEMP: stage, TMP: stage}
      })
      const wasm = boundMemory(readFileSync(join(stage, file, 'app.wasm')))
      if (!WebAssembly.validate(wasm)) throw Error('Invalid ' + file + ' Wasm')
      return Buffer.from(wasm)
    }
    function demo(file, source, title, link, release = false) {
      const wasm = compile(repo, file, source, release)
      const asset = name => readFileSync(join(stage, file, name), 'utf8')
      const runtime = asset('qq_web.js').replace('./app.wasm', 'data:application/wasm;base64,' + wasm.toString('base64'))
      const page = asset('index.html')
        .replace(/<title>[^<]*<\/title>/, '<title>' + title + ' · qq</title><link rel="icon" href="qq.svg" type="image/svg+xml">')
        .replace('<body>', '<body><div style="max-width:990px;margin:20px auto 0;padding:0 24px"><a style="color:inherit" href="index.html">← qq</a> &nbsp; <a style="color:inherit" href="' + link + '">Source and build instructions</a></div>')
        .replace('<script type="module" src="./qq_web.js">', () => '<script type="module">' + runtime)
      if (!page.includes('data:application/wasm')) throw Error('Cannot inline the generated WebAssembly module.')
      return page
    }
    const flame = demo('graph', 'examples/flamegraph/main.qq', 'Flame graph', 'examples.html#draw-a-flame-graph-in-the-browser')
    const orbit = demo('orbit', 'examples/particle_field.qq', 'Orbit lab', 'examples.html#move-96-bodies-under-gravity', true)
    const ui = demo('ui', 'examples/web_ui.qq', 'Reflected UI', 'examples.html#edit-controls-generated-from-types', true)
    return {compiler:compile(stage,'play'), reader:compile(view,'view'), flame, orbit, ui}
  } finally {
    rmSync(stage, {recursive: true, force: true})
  }
}
