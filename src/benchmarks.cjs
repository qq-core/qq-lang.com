const fs = require('node:fs')
const path = require('node:path')
const highlight = require('./highlight.js')
const {compiler_revision:revision,direct,native,sources,width,height} = require('../data/results.json')

const languages = ['qq','Rust','Go','Python']
const jobs = {
  reports: ['Request report', 'Read a million requests. For each of 128 routes, count requests and server errors, add up the bytes and find the exact p50, p95 and p99 latency.'],
  stacks: ['Stack profile', 'Combine duplicate stacks from 200,000 rows. Write inclusive and self counts for 20,217 distinct path prefixes in byte order.'],
  terrain: ['Terrain routing', 'Find the cheapest way from the top left to every reachable cell on a 768 × 512 map. Write a 32-bit cost for every cell, including a marker for water and unreachable land.'],
  links: ['HTML catalogue', 'Extract 8,192 links and 16,384 form controls from a package index. Decode the entities, ignore commented-out links and write JSON. qq uses std/html and Python uses html.parser. Go and Rust scan the tags themselves. The Rust file also implements JSON escaping and HTTP over TCP without external crates. All four files include HTTP support. This run only reads a file.']
}
const keys = Object.keys(jobs)
const order = 'Each language runs once in every position in a block of four rounds.'
const link = key => `<a href="benchmarks.html#${key}">${jobs[key][0]}</a>`
const count = n => n.toLocaleString('en-US')
const table = (head, rows) => `<div class="scroll-table"><table><thead><tr>${head.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
const row = (name,cells) => `<tr><th scope="row">${name}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`
const ms = t => (t/1e6).toFixed(2)
function median({ns}) {
  const sorted = ns.toSorted((a,b)=>a-b)
  return (sorted[5]+sorted[6])/2
}

function results(report) {
  const scores = languages.slice(1).map(lang => {
    let faster=0, shorter=0, both=0, tokens=0
    for (const {programs} of Object.values(report.tasks)) {
      const a=programs.qq, b=programs[lang]
      const fast=median(a)<median(b), short=a.lines<b.lines
      faster+=fast
      shorter+=short
      both+=fast && short
      tokens+=a.o200k<b.o200k
    }
    return row(lang,[faster,shorter,both,tokens].map(n=>n+' / '+keys.length))
  })
  return table(['Against','Faster','Fewer lines','Both','Fewer tokens'],scores)
}

function forAgents(versions,checkout,origin) {
  const lines = [
    '# qq whole-program benchmarks',
    '',
    versions+' · '+direct.platform,
    '[Compiler and standard library]('+checkout+')',
    '',
    'Each backend has its own run. Each number is a median over 12 fresh processes after one warmup. '+order+' Times include startup, file I/O and exit. All inputs are synthetic. Check ranges in the raw data before drawing conclusions from close results.',
    'Lines and o200k_base tokens cover the complete source file, including comments and tests. Library source, prompts, retries and tool output are excluded.',
    '',
    'job\tlanguage\tlines\ttokens\tdirect_set_ms\tclang_set_ms'
  ]
  for (const name of keys) for (const lang of languages) {
    const a=direct.tasks[name].programs[lang], b=native.tasks[name].programs[lang]
    lines.push([name,lang,a.lines,a.o200k,ms(median(a)),ms(median(b))].join('\t'))
  }
  lines.push('',...keys.map(name=>name+' — '+jobs[name][1]),'',
    'Only the qq backend changes between sets. Direct uses qq build -t aarch64 --release -O3. The Clang set uses -t native. The other commands are rustc --edition=2024 -O, go build and python3.',
    'Use the measured checkout or unpack apps.zip and set QQ_BIN to the full path of the matching qq executable. From the root run python3 -B bench/apps/run.py --target native --json. On Apple Silicon macOS, repeat with --target aarch64. For token counts set QQ_TIKTOKEN_PATH to the js-tiktoken package directory. The HTML check compares decoded JSON, then verifies each serialization byte for byte. The other three jobs match reference output byte for byte.',
    'For a project decision, pick a representative task. Use the same tests, count failed attempts and report any missing library or platform support.',
    '',
    `[Raw samples and source](${origin}results.json) · [Runner and programs](${origin}apps.zip) · [Agent guide](${origin}llms.txt) · [Cheatsheet](${origin}ai.txt)`,'')
  return lines.join('\n')
}

function controls(name,options) {
  const buttons = Object.entries(options).map(([key,label],i)=>
    `<button data-show="${key}" aria-pressed="${!i}">${label}</button>`).join('')
  return `<div class="styles" role="group" aria-label="${name}">${buttons}</div>`
}
function overview(){
  const metrics = {time:'Time (ms)',lines:'Lines',o200k:'Tokens'}
  const html = 'The HTML example uses qq’s standard library. Rust scans tags without crates.'
  const notes = {
    time: 'Direct ARM64 on Apple Silicon. Median of 12 runs including startup and file I/O.',
    lines: 'Whole files, including blanks and comments. '+html,
    o200k: 'Whole files with o200k_base. Prompts and retries excluded. '+html
  }
  const tables = Object.keys(metrics).map(key=>{
    const rows = keys.map(job=>{
      const {programs}=direct.tasks[job]
      const values=languages.map(lang=>key==='time'?median(programs[lang]):programs[lang][key])
      return row(link(job),values.map(n=>{
        const text=key==='time'?ms(n):count(n)
        return n===Math.min(...values)?`<strong>${text}</strong>`:text
      }))
    })
    return `<div data-panel="${key}" ${key==='time'?'':'hidden'}>${table(['Program',...languages],rows)}
      <p class="fine">${direct.versions.qq}. ${notes[key]} <a href="benchmarks.html">Compare all ${keys.length*languages.length} programs</a></p></div>`
  }).join('')
  return `<section class="wrap overview" id="benchmarks">
  <div class="compare" data-picker>
    <div class="measure-title"><h2>Benchmarks</h2>${controls('Compare programs by',metrics)}</div>
    ${tables}
  </div>
  <a class="map-link" href="benchmarks.html#map">${canvas(false)}Explore the terrain map →</a>
  </section>`
}

function canvas(interactive) {
  return `<canvas id="terrain-map" width="${width}" height="${height}" ${interactive?'tabindex="0" aria-label="Route from the top left. Click or use the arrow keys to move the destination."':'aria-hidden="true"'} hidden></canvas>`
}
function times({programs}) {
  const end = Math.max(...Object.values(programs).flatMap(p=>p.ns))
  const rows = languages.map(lang=>{
    const sample=programs[lang], {ns,lines,o200k}=sample
    const pos=n=>(100*n/end).toFixed(3)+'%'
    const marks=ns.map(n=>`<circle cx="${pos(n)}" cy="10" r="2.6"/>`).join('')
    const plot=`<svg class="trials" width="100%" height="20" aria-hidden="true"><rect width="${pos(median(sample))}" height="6" y="7"/>${marks}</svg>`
    return row(lang,[`<b>${ms(median(sample))}</b>`,plot,ms(Math.min(...ns))+'–'+ms(Math.max(...ns)),lines,o200k])
  })
  return table(['Program','Median (ms)','12 runs','Range (ms)','Lines','Tokens'],rows)
}
function source(name,html) {
  const blocks=languages.slice(1).map(lang=>{
    const code = sources[name][lang].trimEnd()
    return `<div data-panel="${lang}" ${lang==='Rust'?'':'hidden'}><pre tabindex="0"><code>${html(code)}</code></pre></div>`
  })
  return `<details class="program-source"><summary>Read the source</summary>
    <div class="side-by-side">
      <div><div class="code-name">qq</div><pre tabindex="0"><code>${highlight(sources[name].qq.trimEnd())}</code></pre></div>
      <div data-picker>${controls('Compare qq with',{Rust:'Rust',Go:'Go',Python:'Python'})}${blocks.join('')}</div>
    </div>
  </details>`
}

function benchmarks({save,read,html,template,header,footer,repo,origin,sourceRevision}) {
  for (const file of ['apps.zip','results.json']) save(file,fs.readFileSync(path.join(__dirname,'../data',file)))
  const bytes=fs.readFileSync(path.join(__dirname,'../data/terrain.gz')).toString('base64')
  save('terrain.js',read('src/terrain.js').replace('@@GRID@@',bytes))
  save('benchmarks.css',read('src/benchmarks.css'))
  const readings = fn => [direct,native].map((report,i)=>
    `<div data-panel="${report.target}" ${i?'hidden':''}>${fn(report)}</div>`).join('')
  const sections = keys.map(name=>{
    const [title,desc]=jobs[name]
    const task=direct.tasks[name]
    return `<section class="workload" id="${name}">
      <h2>${title}</h2><p>${desc}</p>
      ${readings(r=>times(r.tasks[name]))}
      <div class="volume">${count(task.input_bytes)} bytes in · ${name==='links'?'24,576 records checked':count(task.output_bytes)+' bytes checked'}</div>
      ${source(name,html)}
    </section>`
  }).join('')
  const versions = Object.entries(native.versions).map(([lang,v])=>html(lang==='Python'?'Python '+v:v)).join(' · ')
  const checkout = repo+'/tree/'+revision
  const flexgrepSource = repo+'/tree/'+sourceRevision+'/examples/flexgrep'
  const flexgrep = `<section id="flexgrep">
    <h2>Command-line search with flexgrep</h2>
    <p><code>flexgrep</code> is a recursive text search tool written in qq. The benchmark checks counts, regex records and matching paths against ripgrep 16.0.0 on 262,144 text lines and one binary file.</p>
    <p>On Linux 6.8.0-31 x86-64 with an Intel Core i9-14900K, qq 0.8.11 built with clang 18.1.3 using <code>qq build -t native --release</code>. After one warm-up, 51 interleaved warm-cache runs measured 4.458 ms for flexgrep and 4.020 ms for ripgrep. The times include process startup and exclude compilation. This is a separate command-line measurement from the Apple Silicon comparison above.</p>
    <p><a href="${flexgrepSource}/README.md">Source, benchmark and run instructions</a></p>
  </section>`
  const counts = (unit,read) => new Intl.ListFormat('en-GB').format(languages.map((lang,i)=>
    count(read(lang)) + (i ? ' in ' : ' '+unit+' in ') + lang))
  const reportLines = counts('lines',lang=>direct.tasks.reports.programs[lang].lines)
  const sourceTokens = counts('tokens',lang=>keys.reduce((sum,key)=>sum+direct.tasks[key].programs[lang].o200k,0))
  const kernels = read('data/kernels.md')
  const cliReport = `## Flexgrep command-line search\n\nA recursive qq text search tool. Counts, regex records and matching paths were checked against ripgrep 16.0.0 on 262,144 text lines and one binary file. On Linux 6.8.0-31 x86-64 with an Intel Core i9-14900K, qq 0.8.11 and clang 18.1.3, 51 interleaved warm-cache runs after one warm-up measured 4.458 ms for flexgrep and 4.020 ms for ripgrep. Timings include process startup and exclude compilation. This result uses a different machine and workload from the four-language benchmarks above.\n\n[Source and benchmark instructions](${flexgrepSource}/README.md)`
  save('benchmarks.txt',forAgents(versions,checkout,origin)+'\n'+cliReport+'\n\n## Seven smaller programs\n\n'+kernels)
  const backend = controls('qq compiler backend',{aarch64:'Direct ARM64',native:'C11 + Clang'})
  save('benchmarks.html',template('benchmarks.html',{
    kernels:require('marked').parse(kernels),
    header,footer,backend,sections,versions,checkout,order,reportLines,sourceTokens,compiler:direct.versions.qq,links:keys.map(link).join(' · '),
    scores:readings(results),map:canvas(true),flexgrep
  }))
  return overview()
}
module.exports = benchmarks
