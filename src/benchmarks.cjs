const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const {parse} = require('marked')
const path = require('node:path')
const {arrow} = require('./icons.cjs')
const {languages,ms,count,total,row,comparison,measurementRows,selectJobs} = require('./overview.js')
const highlight = require('./highlight.js')
const snapshot = require('../data/results.json')
const {compiler_revision:revision,direct,native,width,height} = snapshot

const jobs = {
  reports: ['Request report', 'Read a million requests. For each of 128 routes, count requests and server errors, add up the bytes and find the exact p50, p95 and p99 latency. qq uses unkeyed wyhash and radix-hybrid integer sorting. Rust uses its default SipHash HashMap and comparison sort.'],
  stacks: ['Stack profile', 'Combine duplicate stacks from 200,000 rows. Write inclusive and self counts for 20,217 distinct path prefixes in byte order. qq uses unkeyed wyhash and Rust uses its default SipHash HashMap. Both sort by path.'],
  terrain: ['Terrain routing', 'Find the cheapest way from the top left to every reachable cell on a 768 × 512 map. Write a 32-bit cost for every cell, including a marker for water and unreachable land.'],
  links: ['HTML catalogue', 'Extract 8,192 links and 16,384 form controls from a package index. Decode the entities, ignore commented-out links and write JSON. qq uses std/html and Python uses html.parser. Go and Rust scan the tags themselves. The Rust file also implements JSON escaping and HTTP over TCP without external crates. All four files include HTTP support. This run only reads a file. We report HTML separately because the files include different amounts of parser and HTTP code.']
}
const keys = Object.keys(jobs)
const order = 'Each language runs once in each position per block of four rounds. Counting the switch from warmup to the first run, each language follows every other language four times.'
const link = key => `<a href="benchmarks.html#${key}">${jobs[key][0]}</a>`
const table = (head, rows, label) => `<div class="scroll-table"><table${label ? ` aria-label="${label}"` : ''}><thead><tr>${head.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
function median({ns}) {
  const sorted = ns.toSorted((a,b)=>a-b)
  return (sorted[5]+sorted[6])/2
}

const backends = {aarch64:'Direct ARM64', native:'C11 + Clang'}
const measurements = Object.fromEntries([direct,native].map(report=>[report.target,keys.map(key=>{
  const task = {id:key,name:jobs[key][0]}
  for (const lang of languages) {
    const p = report.tasks[key].programs[lang]
    task[lang] = {time:median(p), lines:p.lines, o200k:p.o200k, min:Math.min(...p.ns), max:Math.max(...p.ns)}
  }
  return task
})]))

function scores(tasks, other) {
  const wins = {time:0, lines:0, both:0, o200k:0}
  for (const task of tasks) {
    const a=task.qq, b=task[other]
    wins.time += a.time < b.time
    wins.lines += a.lines < b.lines
    wins.both += a.time < b.time && a.lines < b.lines
    wins.o200k += a.o200k < b.o200k
  }
  return wins
}

function results(report) {
  const tasks = selectJobs(measurements[report.target])
  const rows = languages.slice(1).map(lang => {
    const wins=scores(tasks,lang)
    return row(lang,[wins.time,wins.lines,wins.both,wins.o200k].map(n=>n+' / '+tasks.length))
  })
  return table(['Against','Faster','Fewer lines','Both','Fewer tokens'],rows)
}

function forAgents(versions,checkout,origin) {
  const lines = [
    '# qq whole-program benchmarks',
    '',
    versions+' · Apple M5 Max · '+direct.platform,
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
    'We rerun all four languages for each backend. Direct uses qq build -t aarch64 --release -O3. The Clang set uses qq build -t native --release -O3. The other commands are rustc --edition=2024 -O, go build and python3.',
    'The qq examples in results.json come from the current checkout. source_updates lists any that differ from the measured files. Program hashes, counts and timings refer to the originals in apps.zip.',
    'Use the measured checkout or unpack apps.zip and set QQ_BIN to the full path of the matching qq executable. From the root run python3 -B bench/apps/run.py --target native --json. On Apple Silicon macOS, repeat with --target aarch64. For token counts set QQ_TIKTOKEN_PATH to the js-tiktoken package directory. The HTML check compares decoded JSON, then verifies each serialization byte for byte. The other three jobs match reference output byte for byte.',
    'For a project decision, pick a representative task. Use the same tests, count failed attempts and report any missing library or platform support.',
    '',
    `[Raw samples and source](${origin}results.json) · [Runner and programs](${origin}apps.zip) · [Agent guide](${origin}llms.txt) · [Cheatsheet](${origin}ai.txt)`,'')
  return lines.join('\n')
}

function controls(name,options,style='styles') {
  const buttons = Object.entries(options).map(([key,label],i)=>
    `<button data-show="${key}" aria-pressed="${!i}">${label}</button>`).join('')
  return `<div class="${style}" role="group" aria-label="${name}">${buttons}</div>`
}
function overview() {
  const programs = {group:'First three',reports:'Requests',stacks:'Stacks',terrain:'Terrain',links:'HTML'}
  const metrics = {o200k:'Source tokens',time:'Runtime',lines:'Lines'}
  const tasks = selectJobs(measurements.aarch64)
  const {figures,note,label} = comparison(tasks)
  const options = Object.entries(backends).map(([id,name])=>`<option value="${id}">${name}</option>`)
  const url = 'benchmarks.html?backend=aarch64'
  return `<section class="wrap overview" id="benchmarks" aria-labelledby="measures">
    <div class="choose">
      <h2 id="measures">How fast is qq?</h2>
      ${controls('Choose a program',programs,'samples')}
    </div>
    <div class="summit">
      <div class="speeds" role="status" aria-atomic="true">${figures}</div>
      <div class="peak" aria-hidden="true">
        <img src="summit.svg" width="510" height="270" loading="lazy" alt="">
        <img src="explorer.svg" width="424" height="356" loading="lazy" alt="">
      </div>
    </div>
    <a id="all-results" href="${url}">All results ${arrow}</a>
    <details>
      <summary>${direct.versions.qq} · <span id="measure-label">${label}</span><span> · M5 Max · <span id="target">ARM64</span></span></summary>
      <div class="measure-title">
        ${controls('Measurements',metrics)}
        <label>qq backend <select id="backend">${options.join('')}</select></label>
      </div>
      ${table(['Program',...languages],measurementRows(tasks,'o200k',url),'Program measurements')}
      <p>Apple M5 Max · macOS. Median of 12 runs after one warmup, including startup and file I/O. <span id="measure-note">${note}</span> Source tokens count the whole file with <code>o200k_base</code>, excluding libraries, prompts, retries and tool output.</p>
      <a href="results.json" download>Raw results</a> · <a href="apps.zip" download>Source ZIP</a>
    </details>
    <script type="application/json" id="measurements">${JSON.stringify(measurements)}</script>
    <script src="overview.js?v=4" defer></script>
  </section>`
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
// The archive and both sets of measurements stay pinned to the original run.
function checkedSources(root,qq,sourceRevision,read) {
  const sources = {}, source_updates = {}
  for (const name of keys) {
    const file = name==='links' ? 'bench/links/links.qq' : `bench/apps/${name}/${name}.qq`
    execFileSync(qq,['check','--compact',file], {
      cwd:root, stdio:'inherit', env:{...process.env,QQ_STD:path.join(root,'std')}
    })
    const code = read(file,root)
    const original = snapshot.sources[name]
    sources[name] = {...original,qq:code}
    if (code !== original.qq) {
      const sha256 = createHash('sha256').update(code).digest('hex')
      source_updates[name] = {file,revision:sourceRevision,sha256}
    }
  }
  return {...snapshot,sources,source_updates}
}

function source(program,update,html) {
  const blocks=languages.slice(1).map(lang=>{
    const code = program[lang].trimEnd()
    return `<div data-panel="${lang}" ${lang==='Rust'?'':'hidden'}><pre tabindex="0"><code>${html(code)}</code></pre></div>`
  })
  return `<details class="program-source"><summary>Read the source</summary>
    ${update ? '<p>The qq example follows the current API. The timings and source counts cover the original file in the <a href="apps.zip" download>source ZIP</a>.</p>' : ''}
    <div class="side-by-side">
      <div><div class="code-name">qq</div><pre tabindex="0"><code>${highlight(program.qq.trimEnd())}</code></pre></div>
      <div data-picker="versus">${controls('Compare qq with',{Rust:'Rust',Go:'Go',Python:'Python'})}${blocks.join('')}</div>
    </div>
  </details>`
}

function benchmarks({save,read,html,template,header,footer,repo,origin,sourceRevision,root,qq}) {
  const report = checkedSources(root,qq,sourceRevision,read)
  save('results.json',JSON.stringify(report,null,2)+'\n')
  save('apps.zip',fs.readFileSync(path.join(__dirname,'../data/apps.zip')))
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
      ${source(report.sources[name],report.source_updates[name],html)}
    </section>`
  }).join('')
  const versions = Object.entries(native.versions).map(([lang,v])=>html(lang==='Python'?'Python '+v:v)).join(' · ')
  const checkout = repo+'/tree/'+revision
  const flexgrepSource = repo+'/blob/'+sourceRevision+'/examples/flexgrep/README.md'
  const cliReport = `## Command-line search with flexgrep

flexgrep is a recursive text search tool written in qq. We checked literal counts, regex matches and file paths against ripgrep 16.0.0 on 262,144 lines of text and one binary file.

For literal counts, median time was 4.458 ms for flexgrep and 4.020 ms for ripgrep. We ran 51 interleaved warm-cache trials after one warmup, including startup and excluding compilation.

We ran this separately on Linux 6.8.0-31 x86-64 with an Intel Core i9-14900K. We built flexgrep with qq 0.8.11, Clang 18.1.3 and \`qq build -t native --release\`.

[Current source and notes on this run](${flexgrepSource})`
  const counts = (unit,read) => new Intl.ListFormat('en-GB').format(languages.map((lang,i)=>
    count(read(lang)) + (i ? ' in ' : ' '+unit+' in ') + lang))
  const reportLines = counts('lines',lang=>direct.tasks.reports.programs[lang].lines)
  const sourceTokens = counts('tokens',lang=>total(selectJobs(measurements.aarch64),lang,'o200k'))
  const htmlTokens = counts('tokens',lang=>direct.tasks.links.programs[lang].o200k)
  const kernels = read('data/kernels.md')
  save('benchmarks.txt',forAgents(versions,checkout,origin)+'\n'+cliReport+'\n\n## Seven smaller programs\n\n'+kernels)
  const backend = controls('qq compiler backend',backends)
  save('benchmarks.html',template('benchmarks.html',{
    kernels:parse(kernels),flexgrep:parse(cliReport),
    header,footer,backend,sections,versions,checkout,order,reportLines,sourceTokens,htmlTokens,compiler:direct.versions.qq,links:keys.map(link).join(' · '),
    scores:readings(results),width,height
  }))
  return overview()
}
module.exports = benchmarks
