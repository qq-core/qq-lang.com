const fs = require('node:fs')
const {parse} = require('marked')
const path = require('node:path')
const {arrow} = require('./icons.cjs')
const {ms,scores,comparison} = require('./overview.js')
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
function median({ns}) {
  const sorted = ns.toSorted((a,b)=>a-b)
  return (sorted[5]+sorted[6])/2
}

const backends = {aarch64:'Direct ARM64', native:'C11 + Clang'}
const measurements = Object.fromEntries([direct,native].map(report=>[report.target,keys.map(key=>{
  const task = {name:jobs[key][0].toLowerCase()}
  for (const lang of languages) {
    const p = report.tasks[key].programs[lang]
    task[lang] = {time:median(p), lines:p.lines, o200k:p.o200k, min:Math.min(...p.ns), max:Math.max(...p.ns)}
  }
  return task
})]))

function results(report) {
  const rows = languages.slice(1).map(lang => {
    const wins=scores(measurements[report.target],lang)
    return row(lang,[wins.time,wins.lines,wins.both,wins.o200k].map(n=>n+' / '+keys.length))
  })
  return table(['Against','Faster','Fewer lines','Both','Fewer tokens'],rows)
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
function overview() {
  const metrics = {time:'Less time', lines:'Fewer lines', o200k:'Fewer tokens'}
  const {rows,note,wins} = comparison(measurements.aarch64,'Rust','time')
  const options = Object.entries(backends).map(([id,label])=>`<option value="${id}">${label}</option>`)
  const others = languages.slice(1).map(lang=>`<button data-other="${lang}" aria-pressed="${lang==='Rust'}">${lang}</button>`)
  const counts = Object.entries(metrics).map(([id,label])=>`<button data-metric="${id}" aria-pressed="${id==='time'}"><span><b>${wins[id]}</b> / ${keys.length}</span><span>${label}</span></button>`)
  return `<section class="wrap overview" id="benchmarks" aria-labelledby="measures">
    <div class="measure-title">
      <h2 id="measures">Benchmarks</h2>
      <label><span>qq backend</span> <select id="backend">${options.join('')}</select></label>
    </div>
    <div class="rivals">qq <span>vs.</span>
      <div role="group" aria-label="Compare qq with">${others.join('')}</div>
    </div>
    <div class="comparison">
      <div class="totals" role="group" aria-label="Choose a measure">${counts.join('')}</div>
      ${table(['Program','qq ms','Rust ms','Difference'],keys.map((job,i)=>row(link(job),rows[i])))}
    </div>
    <div id="score" role="status"></div>
    <div class="notes">
      <p>${direct.versions.qq} · Apple M5 Max · <span id="measure-note">${note}</span> Each pair starts at zero and has its own scale. For HTML, qq and Python use parsers. Rust and Go scan tags.</p>
      <a href="benchmarks.html">All results and source ${arrow}</a>
    </div>
    <div class="field-note">
      <a class="map-link" href="benchmarks.html#map">${canvas(false)}<span>Explore the route ${arrow}</span></a>
      <div>
        <h3>How do you check ${count(width*height)} answers?</h3>
        <p>Give four programs the same map. Find the cheapest route to every reachable cell. Compare the four output files byte for byte.</p>
        <a href="benchmarks.html?versus=Rust#terrain">See the four implementations ${arrow}</a>
      </div>
    </div>
    <script type="application/json" id="measurements">${JSON.stringify(measurements)}</script>
    <script src="overview.js" defer></script>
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
      <div data-picker="versus">${controls('Compare qq with',{Rust:'Rust',Go:'Go',Python:'Python'})}${blocks.join('')}</div>
    </div>
  </details>`
}

function benchmarks({save,read,html,template,header,footer,repo,origin,sourceRevision}) {
  for (const file of ['apps.zip','results.json']) save(file,fs.readFileSync(path.join(__dirname,'../data',file)))
  const bytes=fs.readFileSync(path.join(__dirname,'../data/terrain.gz')).toString('base64')
  save('terrain.js',read('src/terrain.js').replace('@@GRID@@',bytes))
  save('overview.js',read('src/overview.js'))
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
  const flexgrepSource = repo+'/blob/'+sourceRevision+'/examples/flexgrep/README.md'
  const cliReport = `## Command-line search with flexgrep

flexgrep is a recursive text search tool written in qq. We checked literal counts, regex matches and file paths against ripgrep 16.0.0 on 262,144 lines of text and one binary file.

For literal counts, median time was 4.458 ms for flexgrep and 4.020 ms for ripgrep. We ran 51 interleaved warm-cache trials after one warmup, including startup and excluding compilation.

This is a separate run on Linux 6.8.0-31 x86-64 with an Intel Core i9-14900K. We built flexgrep with qq 0.8.11, Clang 18.1.3 and \`qq build -t native --release\`.

[Source, benchmark and run instructions](${flexgrepSource})`
  const counts = (unit,read) => new Intl.ListFormat('en-GB').format(languages.map((lang,i)=>
    count(read(lang)) + (i ? ' in ' : ' '+unit+' in ') + lang))
  const reportLines = counts('lines',lang=>direct.tasks.reports.programs[lang].lines)
  const sourceTokens = counts('tokens',lang=>keys.reduce((sum,key)=>sum+direct.tasks[key].programs[lang].o200k,0))
  const kernels = read('data/kernels.md')
  save('benchmarks.txt',forAgents(versions,checkout,origin)+'\n'+cliReport+'\n\n## Seven smaller programs\n\n'+kernels)
  const backend = controls('qq compiler backend',backends)
  save('benchmarks.html',template('benchmarks.html',{
    kernels:parse(kernels),flexgrep:parse(cliReport),
    header,footer,backend,sections,versions,checkout,order,reportLines,sourceTokens,compiler:direct.versions.qq,links:keys.map(link).join(' · '),
    scores:readings(results),map:canvas(true)
  }))
  return overview()
}
module.exports = benchmarks
