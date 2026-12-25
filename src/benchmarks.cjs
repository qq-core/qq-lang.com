const fs = require('node:fs')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const path = require('node:path')
const {arrow} = require('./icons.cjs')
const {scoreboard} = require('./scoreboard.cjs')
const highlight = require('./highlight.js')
const snapshot = require('../data/results.json')
const archive = fs.readFileSync(path.join(__dirname,'../data/apps.zip'))
const {compiler_revision:revision,method,tasks,width,height} = snapshot
const languages = ['qq','Rust','Go','Python']
const names = {reports:'Requests',stacks:'Stacks',terrain:'Terrain'}
const jobs = {
  reports: ['Request report', 'Read a million requests. For each of 128 routes, count requests and server errors, sum the bytes and find p50, p95 and p99 latency. qq sorts integer latencies with a radix hybrid. Rust uses sort_unstable.'],
  stacks: ['Stack profile', 'Combine duplicate stacks from 200,000 rows. Write inclusive and self counts for 20,217 distinct path prefixes in byte order. Here and in the request report, qq uses OS-seeded SipHash-1-3 for string keys. Rust uses its default HashMap.'],
  terrain: ['Terrain routing', 'Find the cheapest route from the top left to every reachable cell on a 768 × 512 map. Write a 32-bit cost per cell. Each step costs 1 to 9. All four implementations cycle through ten distance buckets. A separate priority queue checks every distance, including the marker for water and unreachable land.'],
  links: ['HTML catalogue', 'Extract 8,192 links and 16,384 form controls from a generated page and write JSON. The parsers do different work. qq uses std/html, Python uses html.parser, and Go and Rust scan tags themselves. The Rust file also implements JSON escaping and HTTP over TCP. We show only the qq timing here. The download includes all four programs.']
}
const keys = Object.keys(jobs)
const comparisons = Object.keys(names)
const count = n => n.toLocaleString('en-US')
const production = p => p.qq_pretty_prod_o200k ?? p.prod_o200k
const hash = text => createHash('sha256').update(text).digest('hex')
const digest = /^[0-9a-f]{64}$/
const positive = n => Number.isSafeInteger(n) && n > 0
const ms = ns => (Math.round(ns/10000)/100).toFixed(2)
const row = (name,cells) => `<tr><th scope="row">${name}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`
const table = (head,rows,label) => `<div class="scroll-table"><table aria-label="${label}"><thead><tr>${head.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
function median({ns}) {
  const sorted = ns.toSorted((a,b)=>a-b)
  const mid = sorted.length/2
  return (sorted[mid-1]+sorted[mid])/2
}

function measurements() {
  assert.equal(hash(archive),snapshot.archive_sha256)
  assert.match(method.compiler_sha256,digest)
  assert.match(method.peak_rss,/^GNU time %M in KiB/)
  assert.equal(method.cpu_affinity.length,1)
  assert(Number.isSafeInteger(method.cpu_affinity[0]) && method.cpu_affinity[0]>=0)
  assert.equal(method.runs,12)
  assert.equal(method.warmup,1)
  assert.equal(snapshot.target,'native')
  assert(['Linux x86_64','Linux aarch64'].includes(snapshot.platform))
  assert.deepEqual(Object.keys(snapshot).sort(),
    ['archive_sha256','compiler_revision','height','method','platform','sources','target','tasks','versions','width'])
  assert.deepEqual(Object.keys(tasks),keys)
  assert.deepEqual(Object.keys(snapshot.sources),keys)
  const orders = method.order_including_warmup
  assert.equal(orders.length,method.runs+method.warmup)
  for (const order of orders) assert.deepEqual(order.toSorted(),languages.toSorted())
  // Include the transition from the last warmup into the measured rounds.
  const runs = orders.slice(1)
  const sequence = [orders[0].at(-1),...runs.flat()]
  languages.forEach((lang,i)=>{
    for (const other of languages) {
      assert.equal(runs.filter(order=>order[i]===other).length,3)
      assert.equal(sequence.filter((name,j)=>name===other && sequence[j-1]===lang).length,lang===other?0:4)
    }
  })
  assert.match(revision,/^[0-9a-f]{40}$/)
  return Object.fromEntries(keys.map(key=>{
    const {programs,...input} = tasks[key]
    assert.deepEqual(Object.keys(programs),languages)
    assert.deepEqual(Object.keys(snapshot.sources[key]),languages)
    const safety = input.qq_safety
    assert.deepEqual(safety,{root_unsafe_blocks:0,root_uses_mem:0,
      ['root_extern' in safety ? 'root_extern':'extern']:0,ownership_errors:0,possible_leaks:0})
    assert.match(input.qq_source_sha256,digest)
    assert.match(input.input_sha256,digest)
    assert.match(input.output_sha256,digest)
    assert(positive(input.input_bytes) && positive(input.output_bytes))
    for (const lang of languages) {
      const p = programs[lang]
      assert.equal(hash(snapshot.sources[key][lang]),p.sha256,key+' '+lang)
      if (lang==='qq') assert(positive(p.qq_pretty_prod_o200k))
      else assert.equal(p.qq_pretty_prod_o200k,undefined)
      if (key==='links') {
        assert(positive(p.output_bytes))
        assert.match(p.output_sha256,digest)
      }
      if (key==='links' && lang==='qq') assert(positive(p.test_o200k))
      else {
        assert.equal(p.prod_o200k,p.o200k)
        assert.equal(p.test_o200k,0)
      }
      assert(p.ns.length===method.runs && p.ns.every(positive))
      assert([p.o200k,p.prod_o200k,p.lines,p.peak_kib,p.exe_bytes].every(positive))
      assert.match(p.exe_sha256,digest)
    }
    return [key,Object.values(programs)]
  }))
}
const readings = measurements()
const sourceSize = languages.map(lang=>{
  const tokens = comparisons.reduce((sum,key)=>sum+production(tasks[key].programs[lang]),0)
  return lang+' '+count(tokens)
}).join(' · ')
const cpu = method.cpu.replaceAll(/\((R|TM)\)/g,'')
const platform = [cpu,snapshot.platform,method.os_version,'CPU '+method.cpu_affinity[0]].join(' · ')
const command = `taskset -c ${method.cpu_affinity[0]} python3 -B bench/apps/run.py --runs ${method.runs} --rss --json`
const sizes = 'Tokens count production source with o200k_base. We use qq fmt --pretty for qq and the checked-in formatting for Rust, Go and Python. We exclude tests and libraries. We timed the original files.'
const memory = 'Peak KiB is the maximum resident set size from one extra run per program. We used GNU time and checked each output.'
const order = 'Each program runs three times in each position. From the last warmup onwards, each follows every other program four times.'
const flags = 'We used qq build --release. On this machine that selects the native target with Clang at -O3. The runner adds --receipt to record the build and -o to name the executable. Rust used rustc --edition=2024 -F unsafe-code -O with --remap-path-prefix. Go used go build -trimpath. Both remove the checkout path. Python used the interpreter running the benchmark.'

function controls(name,options,style='styles') {
  const buttons = Object.entries(options).map(([key,label],i)=>
    `<button data-show="${key}" aria-pressed="${!i}">${label}</button>`).join('')
  return `<div class="${style}" role="group" aria-label="${name}">${buttons}</div>`
}
function overview(html,agents,checkout) {
  const effort = agents.totals.map(a=>{
    const tokens = a.inputTokens+a.outputTokens
    assert(positive(tokens))
    return row(a.label,[count(tokens),a.failedCommands+' / '+a.commands,count(a.wallSeconds)])
  })
  const difference = (n,less) => Math.abs(n)+'% '+(n>0 ? less : 'more')
  const work = {
    reports:'Summarise a million HTTP requests by route.',
    stacks:'Build a profile from 200,000 stack samples.',
    terrain:`Find the cheapest paths on a ${width} × ${height} map.`
  }
  const panels = comparisons.map((key,i)=>{
    const [qq,rust] = readings[key]
    const time = Math.round(100*(1-median(qq)/median(rust)))
    const tokens = Math.round(100*(1-production(qq)/production(rust)))
    const elapsed = time ? `${difference(time,'less')} time` : 'about the same time'
    const size = tokens ? `${difference(tokens,'fewer')} source tokens` : 'about the same number of source tokens'
    const rows = readings[key].map((p,j)=>{
      const label = j===0 ? languages[j] : `<a href="benchmarks.html?versus=${languages[j]}#${key}">${languages[j]}</a>`
      return row(label,[ms(median(p)),count(p.peak_kib),count(production(p))])
    })
    return `<div data-panel="${key}"${i?' hidden':''}>
      <h3>${work[key]}</h3>
      ${table(['Language','Time (ms)','Peak memory (KiB)','Source tokens'],rows,jobs[key][0])}
      <p>Compared with Rust, the qq version ran in <b>${elapsed}</b> with <b>${size}</b>.</p>
      <a href="benchmarks.html#${key}">Source and timings ${arrow}</a>
    </div>`
  }).join('')
  return `<section class="wrap overview" id="benchmarks" aria-labelledby="measures" data-picker="job">
    <div class="choose">
      <h2 id="measures">How fast is qq?</h2>
      ${controls('Choose a program',names,'samples')}
    </div>
    <div class="summit">
      <div class="speeds" aria-live="polite" aria-atomic="true">${panels}</div>
      <div class="peak" aria-hidden="true">
        <img src="summit.svg" width="510" height="270" loading="lazy" alt="">
        <img src="explorer.svg" width="424" height="356" loading="lazy" alt="">
      </div>
    </div>
    <p>${html(snapshot.versions.qq)} · ${html(cpu)} · ${html(snapshot.platform)}. Median of ${method.runs} runs with identical output.</p>
    <details class="method">
      <summary>How we measured</summary>
      <p>We built the qq programs with <code>qq build --release</code> at <a href="${checkout}">${revision.slice(0,7)}</a>. After one warmup, we timed each program from startup to exit, including file I/O. We measured peak memory separately.</p>
      <p>${sizes}</p>
    </details>
    <details class="effort">
      <summary>Agent time and token use</summary>
      <p>Agents built a release verifier, an HTTP job queue and a CSV checker. Totals include all retries. The qq agent used <code>ai.txt</code>. ${html(agents.scope)}</p>
      ${table(['Language','Input + output tokens','Failed / total commands','Wall time (s)'],effort,'Agent effort across three tasks')}
      <p><a href="benchmarks.html#agents">Full trials</a> · <a href="benchmarks.html#skill-runs">qq with SKILL.md</a></p>
    </details>
    <div class="bench-links"><a id="all-results" href="benchmarks.html">All benchmarks ${arrow}</a></div>
  </section>`
}

function summary() {
  const rows = languages.map((label,i)=>row(label,comparisons.map(key=>ms(median(readings[key][i])))))
  return table(['Program',...comparisons.map(k=>`<a href="#${k}">${names[k]}</a>`)],rows,'Median wall time in milliseconds')
}
function publishedRows(key) {
  return key==='links' ? readings[key].slice(0,1) : readings[key]
}
function times(key) {
  const programs = publishedRows(key)
  const end = Math.max(...programs.flatMap(p=>p.ns))
  const rows = programs.map((sample,i)=>{
    const {ns,peak_kib}=sample
    const pos=n=>(100*n/end).toFixed(3)+'%'
    const marks=ns.map(n=>`<circle cx="${pos(n)}" cy="10" r="2.6"/>`).join('')
    const plot=`<svg class="trials" width="100%" height="20" aria-hidden="true"><rect width="${pos(median(sample))}" height="6" y="7"/>${marks}</svg>`
    return row(languages[i],[`<b>${ms(median(sample))}</b>`,plot,ms(Math.min(...ns))+'–'+ms(Math.max(...ns)),count(peak_kib),count(production(sample))])
  })
  return table(['Program','Median (ms)',method.runs+' runs','Range (ms)','Peak KiB','Tokens'],rows,jobs[key][0])
}
function forAgents(versions,checkout,origin,agents) {
  const lines = [
    '# Whole programs',
    '',
    method.date+' · '+platform,
    versions,
    '[Compiler and standard library]('+checkout+')',
    flags,
    '',
    'One interleaved run. Each median covers '+method.runs+' fresh processes after one warmup. '+order,
    'Times include startup, file I/O and exit. They exclude builds, fixture generation and verification. All inputs are synthetic. Close results can switch order.',
    'The raw data have 16 result rows with 12 timings each. For 15 rows, the standard deviation was less than 5% of the mean. Go terrain had a 6.66% coefficient of variation, with a 12-run range of 5.788 to 7.199 ms.',
    memory,sizes,
    'Lines and full_tokens cover the original files, including comments and tests.',
    '',
    'Production tokens across requests, stacks and terrain · '+sourceSize,
    'job\tprogram\tlines\tfull_tokens\tmedian_ms\tmin_ms\tmax_ms\tpeak_kib\tprod_o200k\ttest_o200k\tqq_pretty_prod_o200k'
  ]
  for (const name of keys) {
    publishedRows(name).forEach((p,i)=>{
      lines.push([name,languages[i],p.lines,p.o200k,ms(median(p)),ms(Math.min(...p.ns)),ms(Math.max(...p.ns)),
        p.peak_kib,p.prod_o200k,p.test_o200k,p.qq_pretty_prod_o200k ?? ''].join('\t'))
    })
  }
  lines.push('',...keys.map(name=>name+' — '+jobs[name][1]),'',
    'The HTML programs return equal parsed JSON. Go and Python serialize some values differently, so the runner checks each verified output byte for byte. The other three jobs match the reference byte for byte.',
    'The source panels, results.json and apps.zip show the measured files. The source_updates object holds newer qq files separately. Each qq build receipt covers the executable and the source with its imports.',
    'Unpack apps.zip on Linux x86-64 or AArch64 with GNU time. Pick an available CPU. On Apple Silicon macOS omit taskset and --rss. Set QQ_BIN to the absolute path of the matching qq executable and QQ_STD to the corresponding std folder. For source counts install Node.js and set QQ_TIKTOKEN_PATH to the js-tiktoken package directory. Run this from the extracted folder.',
    '',command,'',
    `[Raw samples and source](${origin}results.json) · [Runner and programs](${origin}apps.zip) · [Agent guide](${origin}llms.txt)`,
    '',`[qq-data, qq-http, qq-rg, qq-gzip and qq-hash](${origin}benchmarks/#runners) have separate Linux runners. The times and ZIP above cover only the four measured programs.`,
    '',agents.text,`[Agent trial data (JSON)](${origin}trials.json)`,'')
  return lines.join('\n')
}

// The archive and measurements stay pinned to the original run.
function checkedSources(root,qq,sourceRevision,read) {
  const source_updates = {}
  for (const name of keys) {
    const file = name==='links' ? 'bench/links/links.qq' : `bench/apps/${name}/${name}.qq`
    execFileSync(qq,['check','--compact','--warn-leaks',file], {
      cwd:root, stdio:'inherit', env:{...process.env,QQ_STD:path.join(root,'std')}
    })
    const code = read(file,root)
    if (code !== snapshot.sources[name].qq) {
      source_updates[name] = {file,revision:sourceRevision,sha256:hash(code),code}
    }
  }
  return {...snapshot,source_updates}
}

function source(key,update,html,repo) {
  const program = snapshot.sources[key]
  const file = lang=>{
    const p = tasks[key].programs[lang]
    const tests = p.test_o200k ? ` · ${count(p.prod_o200k)} production tokens · ${count(p.test_o200k)} test tokens` : ''
    const code = lang==='qq' ? highlight(program.qq) : html(program[lang])
    return `<p class="file-size">${count(p.lines)} lines · ${count(p.o200k)} tokens${tests}</p><pre tabindex="0"><code>${code}</code></pre>`
  }
  const blocks=languages.slice(1).map(lang=>
    `<div data-panel="${lang}" ${lang==='Rust'?'':'hidden'}>${file(lang)}</div>`)
  const current = update ? ` <a href="${repo}/blob/${update.revision}/${update.file}">See the current qq version</a>.` : ''
  return `<details class="program-source"><summary>Read the source</summary>
    <p>These are the original files and their full token counts.${current}</p>
    <div class="side-by-side">
      <div><div class="code-name">qq</div>${file('qq')}</div>
      <div data-picker="versus">${controls('Compare qq with',{Rust:'Rust',Go:'Go',Python:'Python'})}${blocks.join('')}</div>
    </div>
  </details>`
}

function benchmarks({save,read,html,template,header,footer,repo,origin,sourceRevision,root,qq}) {
  const report = checkedSources(root,qq,sourceRevision,read)
  const trials = read('data/trials.json')
  const agents = scoreboard(JSON.parse(trials))
  save('trials.json',trials)
  save('results.json',JSON.stringify(report,null,2)+'\n')
  save('apps.zip',archive)
  const bytes=fs.readFileSync(path.join(__dirname,'../data/terrain.gz')).toString('base64')
  save('terrain.js',read('src/terrain.js').replace('@@GRID@@',bytes))
  save('benchmarks.css',read('src/benchmarks.css'))
  const sections = keys.map(name=>{
    const [title,desc]=jobs[name]
    const task=tasks[name]
    return `<section class="workload" id="${name}">
      <h2>${title}</h2><p>${desc}</p>
      ${times(name)}
      <div class="volume">${count(task.input_bytes)} bytes in · ${name==='links'?'24,576 records checked':count(task.output_bytes)+' bytes checked'}</div>
      ${source(name,report.source_updates[name],html,repo)}
    </section>`
  }).join('')
  const versions = Object.entries(snapshot.versions).map(([lang,v])=>lang==='Python'?'Python '+v:v).join(' · ')
  const checkout = repo+'/tree/'+revision
  save('benchmarks.txt',forAgents(versions,checkout,origin,agents))
  save('benchmarks.html',template('benchmarks.html',{
    header,footer,sections,sourceSize,sizes,memory,summary:summary(),agents:agents.html,width,height,
    runners:repo+'/blob/'+sourceRevision+'/bench/apps',
    versions:html(versions),checkout,revision:revision.slice(0,7),order,command:html(command),flags:html(flags),
    platform:html(platform),date:method.date,runs:method.runs
  }))
  return overview(html,agents,checkout)
}
module.exports = benchmarks
