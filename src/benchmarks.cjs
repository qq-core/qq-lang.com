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
const {compiler_revision:revision,method,direct,native,width,height} = snapshot
const languages = ['qq','Rust','Go','Python']
const names = {reports:'Requests',stacks:'Stacks',terrain:'Terrain'}
const jobs = {
  reports: ['Request report', 'Read a million requests. For each of 128 routes, count requests and server errors, sum the bytes and find p50, p95 and p99 latency. qq sorts integer latencies with a radix hybrid. Rust uses sort_unstable.'],
  stacks: ['Stack profile', 'Combine duplicate stacks from 200,000 rows. Write inclusive and self counts for 20,217 distinct path prefixes in byte order. Here and in the request report, qq uses OS-seeded SipHash-1-3 for string keys. Rust uses its default HashMap.'],
  terrain: ['Terrain routing', 'Find the cheapest route from the top left to every reachable cell on a 768 × 512 map. Write a 32-bit cost per cell. Each step costs 1 to 9. All four implementations cycle through ten distance buckets. A separate priority queue checks every distance, including the marker for water and unreachable land.'],
  links: ['HTML catalogue', 'Extract 8,192 links and 16,384 form controls from a generated page and write JSON. The parsers do different work. qq uses std/html, Python uses html.parser, and Go and Rust scan tags themselves. The Rust file also implements JSON escaping and HTTP over TCP. We show the two builds of the same qq file here. The raw data include all five programs.']
}
const keys = Object.keys(jobs)
const comparisons = Object.keys(names)
const labels = ['qq (direct)','qq (C11+Clang)',...languages.slice(1)]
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

// The JSON preserves the two historical views of a single interleaved run.
function measurements() {
  assert.equal(hash(archive),snapshot.archive_sha256)
  assert.match(method.compiler_sha256,digest)
  assert.match(method.peak_rss,/^GNU time %M in KiB/)
  assert.equal(method.cpu_affinity.length,1)
  assert(Number.isSafeInteger(method.cpu_affinity[0]) && method.cpu_affinity[0]>=0)
  assert.equal(method.runs,10)
  assert.equal(method.warmup,1)
  assert.deepEqual(method.qq_targets,{[labels[0]]:direct.target,[labels[1]]:'native'})
  assert.equal(native.target,'native')
  assert(direct.target)
  assert.equal(direct.target,{'Linux x86_64':'x86_64-linux','Linux aarch64':'aarch64-linux'}[direct.platform])
  assert.deepEqual(Object.keys(direct.tasks),keys)
  assert.deepEqual(Object.keys(native.tasks),keys)
  assert.equal(method.order_including_warmup.length,method.runs+method.warmup)
  for (const order of method.order_including_warmup) assert.deepEqual(order.toSorted(),labels.toSorted())
  const rounds = method.order_including_warmup.slice(1)
  labels.forEach((label,i)=>{
    for (const name of labels) {
      assert.equal(rounds.filter(r=>r[i]===name).length,2)
      if (name!==label) assert.equal(rounds.filter(r=>r[r.indexOf(label)+1]===name).length,2)
    }
  })
  assert.deepEqual(native.versions,direct.versions)
  assert.equal(native.platform,direct.platform)
  assert.match(revision,/^[0-9a-f]{40}$/)
  return Object.fromEntries(keys.map(key=>{
    const {programs:a,...input} = direct.tasks[key]
    const {programs:b,...other} = native.tasks[key]
    assert.deepEqual(input,other)
    for (const lang of languages.slice(1)) assert.deepEqual(a[lang],b[lang])
    const safety = input.qq_safety
    assert.deepEqual(safety,{root_unsafe_blocks:0,root_uses_mem:0,
      ['root_extern' in safety ? 'root_extern':'extern']:0,ownership_errors:0,possible_leaks:0})
    assert.match(input.qq_source_sha256,digest)
    const {ns,peak_kib,exe_sha256,exe_bytes} = b.qq
    assert.deepEqual({...a.qq,ns,peak_kib,exe_sha256,exe_bytes},b.qq)
    for (const lang of languages) {
      const p = a[lang]
      assert.equal(hash(snapshot.sources[key][lang]),p.sha256,key+' '+lang)
      if (lang==='qq') assert(positive(p.qq_pretty_prod_o200k))
      else assert.equal(p.qq_pretty_prod_o200k,undefined)
      if (key==='links' && lang==='qq') assert(positive(p.test_o200k))
      else {
        assert.equal(p.prod_o200k,p.o200k)
        assert.equal(p.test_o200k,0)
      }
    }
    const samples = [a.qq,b.qq,a.Rust,a.Go,a.Python]
    for (const p of samples) {
      assert(p.ns.length===method.runs && p.ns.every(positive))
      assert([p.o200k,p.prod_o200k,p.lines,p.peak_kib,p.exe_bytes].every(positive))
      assert.match(p.exe_sha256,digest)
    }
    return [key,samples]
  }))
}
const readings = measurements()
const sourceSize = languages.map(lang=>{
  const tokens = comparisons.reduce((sum,key)=>sum+production(direct.tasks[key].programs[lang]),0)
  return lang+' '+count(tokens)
}).join(' · ')
const cpu = method.cpu.replaceAll(/\((R|TM)\)/g,'')
const platform = [cpu,direct.platform,method.os_version,'CPU '+method.cpu_affinity[0]].join(' · ')
const command = `taskset -c ${method.cpu_affinity[0]} python3 -B bench/apps/run.py --target both --runs 10 --rss --json`
const sizes = 'Tokens count production source with o200k_base. We use qq fmt --pretty for qq and the checked-in formatting for Rust, Go and Python. We exclude tests and libraries. We timed the original files.'
const memory = 'Peak KiB is the maximum resident set size from one extra run per program. We used GNU time and checked each output.'
const order = 'The runner sets the order in advance. Over ten rounds each program runs twice in every position and follows every other program twice within rounds.'
const backends = `qq (direct) emits machine code for ${direct.target} without LLVM. qq (C11+Clang) compiles the same file through C11 with Clang.`
const flags = `We ran qq build --release -O3 with -t ${direct.target} and -t native. The direct backend ignores -O3. We used rustc --edition=2024 -F unsafe-code -O with --remap-path-prefix and go build -trimpath. Both flags remove the local checkout path. Python used the interpreter running the benchmark.`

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
  const panels = comparisons.map((key,i)=>{
    const rows = readings[key].map((p,j)=>{
      const label = j<2 ? labels[j] : `<a href="benchmarks.html?versus=${labels[j]}#${key}">${labels[j]}</a>`
      return row(label,[ms(median(p)),count(p.peak_kib),count(production(p))])
    })
    return `<div data-panel="${key}"${i?' hidden':''}>
      ${table(['Program','Median (ms)','Peak KiB','Tokens'],rows,jobs[key][0])}
      <a href="benchmarks.html#${key}">${jobs[key][0]} · ten runs and code ${arrow}</a>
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
    <p>${html(direct.versions.qq)} at <a href="${checkout}">${revision.slice(0,7)}</a> · ${html(cpu)} · ${html(direct.platform)}. Medians cover ten runs after one warmup and include startup, file I/O and exit. The direct backend emits machine code without LLVM. We measured peak memory in a separate run.</p>
    <p>Production tokens across the three jobs (<code>o200k_base</code>)<br><strong>${sourceSize}</strong><br>We used <code>qq fmt --pretty</code> for qq and the checked-in formatting for the others. We excluded tests and libraries.</p>
    <details class="effort">
      <summary>How much work did the agents do?</summary>
      <p>We asked coding agents to verify a release bundle, serve an HTTP job queue and check CSV rows against a set of rules. Each row totals one run per task, including retries. ${html(agents.scope)}</p>
      ${table(['Setup','Input + output tokens','Failed / total commands','Wall time (s)'],effort,'Agent effort across three tasks')}
    </details>
    <div class="bench-links"><a id="all-results" href="benchmarks.html">All results ${arrow}</a><a href="benchmarks.html#agents">Agent trials and methods ${arrow}</a></div>
  </section>`
}

function summary() {
  const rows = labels.map((label,i)=>row(label,comparisons.map(key=>ms(median(readings[key][i])))))
  return table(['Program',...comparisons.map(k=>`<a href="#${k}">${names[k]}</a>`)],rows,'Median wall time in milliseconds')
}
function publishedRows(key) {
  return key==='links' ? readings[key].slice(0,2) : readings[key]
}
function times(key) {
  const programs = publishedRows(key)
  const end = Math.max(...programs.flatMap(p=>p.ns))
  const rows = programs.map((sample,i)=>{
    const {ns,peak_kib}=sample
    const pos=n=>(100*n/end).toFixed(3)+'%'
    const marks=ns.map(n=>`<circle cx="${pos(n)}" cy="10" r="2.6"/>`).join('')
    const plot=`<svg class="trials" width="100%" height="20" aria-hidden="true"><rect width="${pos(median(sample))}" height="6" y="7"/>${marks}</svg>`
    return row(labels[i],[`<b>${ms(median(sample))}</b>`,plot,ms(Math.min(...ns))+'–'+ms(Math.max(...ns)),count(peak_kib),count(production(sample))])
  })
  return table(['Program','Median (ms)','10 runs','Range (ms)','Peak KiB','Tokens'],rows,jobs[key][0])
}
function forAgents(versions,checkout,origin,agents) {
  const lines = [
    '# Whole programs',
    '',
    method.date+' · '+platform,
    versions,
    '[Compiler and standard library]('+checkout+')',
    backends,
    flags,
    '',
    'One interleaved run. Each median covers ten fresh processes after one warmup. '+order,
    'Times include startup, file I/O and exit. They exclude builds, fixture generation and verification. All inputs are synthetic. Close results can switch order.',
    memory,sizes,
    'Lines and full_tokens cover the original files, including comments and tests. Both qq rows count the same source.',
    '',
    'Production tokens across requests, stacks and terrain · '+sourceSize,
    'job\tprogram\tlines\tfull_tokens\tmedian_ms\tmin_ms\tmax_ms\tpeak_kib\tprod_o200k\ttest_o200k\tqq_pretty_prod_o200k'
  ]
  for (const name of keys) {
    publishedRows(name).forEach((p,i)=>{
      lines.push([name,labels[i],p.lines,p.o200k,ms(median(p)),ms(Math.min(...p.ns)),ms(Math.max(...p.ns)),
        p.peak_kib,p.prod_o200k,p.test_o200k,p.qq_pretty_prod_o200k ?? ''].join('\t'))
    })
  }
  lines.push('',...keys.map(name=>name+' — '+jobs[name][1]),'',
    'The HTML check compares decoded JSON, then verifies each serialization byte for byte. The other three jobs match the reference byte for byte.',
    'The source panels, results.json and apps.zip show the measured files. The source_updates object holds newer qq files separately. Each qq build receipt covers the executable and the source with its imports.',
    'Unpack apps.zip on Linux x86-64 or AArch64 with GNU time. Pick an available CPU. On Apple Silicon macOS omit taskset -c 0 and --rss. Set QQ_BIN to the absolute path of the matching qq executable and QQ_STD to the corresponding std folder. For source counts install Node.js and set QQ_TIKTOKEN_PATH to the js-tiktoken package directory. Run this from the extracted folder.',
    '',command,'',
    `[Raw samples and source](${origin}results.json) · [Runner and programs](${origin}apps.zip) · [Agent guide](${origin}llms.txt)`,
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
    const p = direct.tasks[key].programs[lang]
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
    const task=direct.tasks[name]
    return `<section class="workload" id="${name}">
      <h2>${title}</h2><p>${desc}</p>
      ${times(name)}
      <div class="volume">${count(task.input_bytes)} bytes in · ${name==='links'?'24,576 records checked':count(task.output_bytes)+' bytes checked'}</div>
      ${source(name,report.source_updates[name],html,repo)}
    </section>`
  }).join('')
  const versions = Object.entries(direct.versions).map(([lang,v])=>lang==='Python'?'Python '+v:v).join(' · ')
  const checkout = repo+'/tree/'+revision
  save('benchmarks.txt',forAgents(versions,checkout,origin,agents))
  save('benchmarks.html',template('benchmarks.html',{
    header,footer,sections,sourceSize,sizes,memory,summary:summary(),agents:agents.html,width,height,
    versions:html(versions),checkout,revision:revision.slice(0,7),order,command:html(command),flags:html(flags),
    platform:html(platform),date:method.date,backends:html(backends)
  }))
  return overview(html,agents,checkout)
}
module.exports = benchmarks
