const fs = require('node:fs')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const {gunzipSync} = require('node:zlib')
const path = require('node:path')
const {download} = require('./icons.cjs')
const {scoreboard} = require('./scoreboard.cjs')
const highlight = require('./highlight.js')
const sourceLines = require('./listing.js')
const snapshot = require('../data/results.json')
const dataPilot = require('../data/qq-data.json')
const archive = fs.readFileSync(path.join(__dirname,'../data/apps.zip'))
const {compiler_revision:revision,method,tasks,width,height} = snapshot
const languages = ['qq','Rust','Go','Python']
const names = {reports:'HTTP logs',stacks:'Stacks',terrain:'Terrain'}
const comparisons = Object.keys(names)
// Only three jobs have the same byte-for-byte reference output across languages.
const keys = [...comparisons,'links']
const count = n => n.toLocaleString('en-US')
const production = p => p.qq_pretty_prod_o200k ?? p.prod_o200k
const hash = text => createHash('sha256').update(text).digest('hex')
const digest = /^[0-9a-f]{64}$/
const positive = n => Number.isSafeInteger(n) && n > 0
const ms = ns => (Math.round(ns/10000)/100).toFixed(2)
const row = (name,cells) => `<tr><th scope="row">${name}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`
const table = (head,rows,label) => `<table aria-label="${label}"><thead><tr>${head.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
function median(samples) {
  const sorted = samples.toSorted((a,b)=>a-b)
  const mid = Math.floor(sorted.length/2)
  return sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2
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

// Decode the same predecessor paths the map follows. Cache each cost once.
function checkedTerrain() {
  assert(positive(width) && positive(height))
  const record = tasks.terrain
  const cells = width*height
  assert.equal(record.input_bytes,cells+8)
  assert.equal(record.output_bytes,cells*4)
  const packed = fs.readFileSync(path.join(__dirname,'../data/terrain.gz'))
  const grid = gunzipSync(packed,{maxOutputLength:cells})
  assert.equal(grid.length,cells)
  assert(grid.every(b=>(b>>3)<=9 && (b&7)<=4),'Terrain cell encoding')
  const size = Buffer.alloc(8)
  size.writeUInt32LE(width)
  size.writeUInt32LE(height,4)
  assert.equal(hash(Buffer.concat([size,grid.map(b=>b>>3)])),record.input_sha256,'Terrain weights')

  const costs = Buffer.alloc(record.output_bytes)
  const steps = [-1,1,-width,width]
  const trail = []
  const blocked = 0xffffffff
  assert(grid[0]>>3 && (grid[0]&7)===4,'Terrain start')
  for (let i=1;i<cells;i++) {
    let j = i
    while (j && !costs.readUInt32LE(4*j)) {
      // A route cannot end on an unreachable cell or revisit its own trail.
      costs.writeUInt32LE(blocked,4*j)
      const dir = grid[j]&7
      if (dir===4) break
      const next = j+steps[dir]
      assert(grid[j]>>3 && next>=0 && next<cells,'Terrain step')
      if (dir<2) assert.equal(Math.floor(j/width),Math.floor(next/width),'Terrain row')
      trail.push(j)
      j = next
    }
    let cost = costs.readUInt32LE(4*j)
    assert(!trail.length || cost!==blocked,'Terrain route does not reach the start')
    while (trail.length) {
      const cell = trail.pop()
      cost += grid[cell]>>3
      costs.writeUInt32LE(cost,4*cell)
    }
  }
  assert.equal(hash(costs),record.output_sha256,'Terrain costs')
  return packed.toString('base64')
}
const terrain = checkedTerrain()

function controls(name, labels) {
  const buttons = labels.map((label,i)=>
    `<button data-show="${label}" aria-pressed="${!i}">${label}</button>`).join('')
  return `<div class="styles" role="group" aria-label="${name}">${buttons}</div>`
}

const metrics = [
  ['Run time','Time (ms)',p=>median(p.ns),ms,`Median of ${method.runs} runs · `],
  ['Source tokens','Tokens',production,count],
  ['Peak memory','Peak (KiB)',p=>p.peak_kib,count]
]

function overview() {
  const links = comparisons.map(key=>`<a href="#${key}">${names[key]}</a>`)
  return metrics.map(([label,unit,value,format,note=''])=>{
    const maximum = comparisons.map(key=>Math.max(...readings[key].map(value)))
    const rows = languages.map(lang=>row(lang,comparisons.map((key,j)=>{
      const n = value(tasks[key].programs[lang])
      return `<span style="--w:${(100*n/maximum[j]).toFixed(2)}%">${format(n)}</span>`
    })))
    return `<div data-panel="${label}"><div class="panel-name">${label}</div>
      ${table([unit,...links],rows,label+' by program. Lower is better.')}
      <p>${note}Lower is better</p></div>`
  }).join('')
}

function times(key) {
  const programs = readings[key]
  const end = Math.max(...programs.flatMap(p=>p.ns))
  const pos = n=>(100*n/end).toFixed(3)+'%'
  const rows = programs.map((sample,i)=>{
    const {ns,peak_kib} = sample
    const marks = ns.map(n=>`<circle cx="${pos(n)}" cy="10" r="2.6"/>`).join('')
    const middle = median(ns)
    const plot = `<svg class="trials" width="100%" height="20" aria-hidden="true"><rect width="${pos(middle)}" height="6" y="7"/>${marks}</svg>`
    return row(languages[i],[`<b>${ms(middle)}</b>`,plot,ms(Math.min(...ns))+'–'+ms(Math.max(...ns)),count(peak_kib),count(production(sample))])
  })
  const head = ['Language','Median (ms)',method.runs+' runs','Range (ms)','Peak KiB','Tokens']
  return `<div class="table-scroll" tabindex="0">${table(head,rows,names[key])}</div>`
}

const runScope = 'Each run includes startup, file I/O and exit. For each of these three tasks, all four programs wrote identical output.'
const sorts = {qq:'a radix hybrid',Rust:'sort_unstable',Go:'slices.Sort',Python:'list.sort'}

const latencySorts = `qq used ${sorts.qq} to sort the latency samples. Rust, Go and Python used comparison sorts.`

function sortCalls(code) {
  return `Rust called ${code(sorts.Rust)}, Go called ${code(sorts.Go)} and Python called ${code(sorts.Python)}.`
}

function forAgents(origin, agents, study) {
  const lines = [
    `# ${snapshot.versions.qq} benchmarks · ${method.runs} runs`,'',
    runScope,
    `For reports, ${latencySorts} ${sortCalls(name=>name)}`,'',
    'Median run time in ms. Peak memory in KiB from a separate run. The comparison counts o200k_base tokens after qq fmt --pretty for qq and on the original files for the other languages. Full file counts use the original source for all four.','',
    'job\tprogram\tlines\tfull_tokens\tmedian_ms\tmin_ms\tmax_ms\tpeak_kib\tprod_o200k\ttest_o200k\tqq_pretty_prod_o200k'
  ]
  for (const name of comparisons) {
    readings[name].forEach((p,i)=>{
      lines.push([name,languages[i],p.lines,p.o200k,ms(median(p.ns)),ms(Math.min(...p.ns)),ms(Math.max(...p.ns)),
        p.peak_kib,p.prod_o200k,p.test_o200k,p.qq_pretty_prod_o200k ?? ''].join('\t'))
    })
  }
  lines.push('', '15-application comparison. Build turns, model output tokens and production source tokens.',
    'One run per setup and task. The qq group used the project documentation and qq build --release. Source counts use o200k_base and exclude tests.',
    study.applicationScope,...study.text,study.applicationFindings,study.applicationMethod,study.applicationGuide,
    study.applicationComparison,study.applicationRecords,'',
    agents.text,origin+'benchmarks/#method',origin+'results.json',origin+'trials.json',origin+'apps.zip','')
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
    const code = sourceLines(lang==='qq'?highlight(program[lang]):html(program[lang]))
    const formatted = lang==='qq' ? ' · '+count(production(p))+' after formatting' : ''
    return `<p class="file-size">${count(p.lines)} lines · ${count(p.o200k)} tokens as shown${formatted}</p><pre tabindex="0"><code class="listing">${code}</code></pre>`
  }
  const others = languages.slice(1)
  const blocks = others.map(lang=>
    `<div data-panel="${lang}"><div class="panel-name code-name">${lang}</div>${file(lang)}</div>`).join('')
  const current = update ? `<p><a href="${repo}/blob/${html(update.revision)}/${update.file}">See the current qq version</a></p>` : ''
  return `<details class="program-source"><summary>Compare source code</summary>
    ${current}
    <div class="side-by-side">
      <div><div class="code-name">qq</div>${file('qq')}</div>
      <div data-picker="versus">${controls('Compare qq with',others)}${blocks}</div>
    </div>
  </details>`
}

function streamingPilot({save,read,repo,html}) {
  const {base_revision:pin,controls,rounds,warmup,programs,summary,inputs,receipt,safety,host} = dataPilot
  const labels = {qq:'qq',c:'C17',rust:'Rust',go:'Go',zig:'Zig',blood:'Blood'}
  const names = Object.keys(labels)
  assert.deepEqual(dataPilot.labels,labels)
  assert.deepEqual(Object.keys(programs),names)
  assert.match(pin,/^[0-9a-f]{40}$/)
  assert.equal(dataPilot.full_size,true)
  assert.equal(controls.length,30)
  assert(positive(dataPilot.workload.rows) && positive(dataPilot.stream_bytes))
  assert.equal(dataPilot.stream_bytes,inputs['requests.csv'].bytes + inputs['events.ndjson'].bytes)
  assert(dataPilot.stream_bytes >= 500 * 2**20)
  assert.match(inputs['expected.out'].sha256,digest)
  assert.deepEqual(programs.qq.argv,['$QQ_BIN','build','--release','$CHECKOUT/bench/apps/data/data.qq','-o','$WORK/bin/qq'])
  assert.deepEqual(dataPilot.rustflags,['-C','link-arg=-fuse-ld=lld'])
  assert(receipt.release && receipt.target === 'native' && positive(receipt.bounds_retained))
  assert.equal(dataPilot.tools.qq,'qq '+receipt.compiler)
  assert.equal(receipt.reachable_trust_count,safety.reachable_trust_count)
  assert(programs.c.argv.includes('-DNDEBUG') && programs.c.argv.includes('-O3'))
  assert.deepEqual(programs.zig.argv.slice(2,4),['-O','fast'])
  assert.equal(receipt.artifact_sha256,programs.qq.built_sha256)
  for (const field of ['root_unsafe_blocks','root_uses_mem','root_extern']) assert.equal(safety[field],0)
  assert.equal(rounds.length,12)
  assert.deepEqual(warmup.map(s=>s.program),names)
  const order = rounds.map(round=>round.map(s=>s.program))
  for (const round of order) assert.deepEqual(round.toSorted(),names.toSorted())
  for (const [i,name] of names.entries()) {
    for (const other of names) {
      assert.equal(order.filter(round=>round[i]===other).length,2)
      assert.equal(order.reduce((n,round)=>n+round.filter((s,j)=>s===other && round[j-1]===name).length,0),name===other?0:2)
    }
  }
  const samples = rounds.flat()
  for (const {ns,peak_kib} of [...warmup,...samples]) {
    assert(positive(ns) && positive(peak_kib) && peak_kib < 64 * 1024)
  }
  const rows = names.map(name=>{
    const reads = samples.filter(s=>s.program===name)
    const ns = reads.map(s=>s.ns).toSorted((a,b)=>a-b)
    const q1 = (ns[2]+3*ns[3])/4, q3 = (3*ns[8]+ns[9])/4
    const middle = median(ns), iqr = q3-q1
    const peak = Math.max(...reads.map(s=>s.peak_kib))
    for (const [nameOfMeasure,ns] of Object.entries({q1_ms:q1,q3_ms:q3,median_ms:middle,iqr_ms:iqr})) {
      assert(Math.abs(summary[name][nameOfMeasure]-ns/1e6)<1e-9)
    }
    assert.equal(peak,summary[name].peak_kib)
    return row(labels[name],[ms(middle),ms(iqr),count(peak)])
  })
  assert(host.arch === 'x86_64' && Number.isSafeInteger(host.cpu) && host.cpu >= 0)
  save('qq-data.json',read('data/qq-data.json'))
  const contents = table(['Program','Median (ms)','IQR (ms)','Peak RSS (KiB)'],rows,'Streaming data pilot')
  const source = repo+'/blob/'+pin+'/bench/apps/data/'
  const methods = source+'README.md'
  return {
    streamingTable:'<div class="table-scroll" tabindex="0">'+contents+'</div>',
    inputRows:count(dataPilot.workload.rows),streamBytes:(dataPilot.stream_bytes/2**20).toFixed(2),
    streamingHost:html('CPU '+host.cpu+' on '+host.model.replaceAll(/\((R|TM)\)/g,'')+' (Linux x86-64)'),
    controlsCount:controls.length,invalidRows:count(dataPilot.workload.invalid),
    streamingVersion:html(dataPilot.tools.qq),bounds:count(receipt.bounds_retained),trusted:count(receipt.reachable_trust_count),
    streamingSource:methods+'#run',streamingMethods:methods+'#comparison',streamingReader:source+'data.qq',
    streamingRevision:pin.slice(0,8)
  }
}

function applications(repo,read,html) {
  const source = repo+'/blob/446d7a44b46c1ce6b8c3ca95d4c7246a1692c107/bench/agent_cost/'
  const file = 'paired-application-records.csv'
  const csv = read('data/'+file).replaceAll('\r\n','\n')
  assert.equal(hash(csv),'cc89e4946936fefc1de24b33e04e01bee7ede9db567a595341dd00bee768cb02',
    'Use the application records from '+source+file)
  // This pinned CSV has no quoted fields or embedded newlines.
  assert(!csv.includes('"'))
  const [header,...records] = csv.trimEnd().split('\n').map(line=>line.split(','))
  assert.equal(records.length,15)
  assert.equal(new Set(records.map(record=>record[0])).size,records.length)
  const column = name=>{
    const index = header.indexOf(name)
    assert(index>=0,'Missing column '+name)
    return records.map(record=>record[index])
  }
  const numbers = name=>{
    const values = column(name).map(Number)
    assert(values.every(positive),name)
    return values
  }
  const groups = ['qq','Rust','Go','Blood'].map(language=>{
    const key = language.toLowerCase()
    const output = numbers(key+'_output_tokens')
    return {language,output,turns:numbers(key+'_build_turns'),source:numbers(key+'_source_tokens'),
      mean:output.reduce((sum,n)=>sum+n,0)/records.length}
  })
  const head = ['Language','Median build turns','Median output tokens','Mean output tokens','Median source tokens']
  const results = groups.map(({language,turns,output,mean,source})=>
    [language,median(turns),median(output),Math.round(mean),median(source)])
  const rows = results.map(([language,...values])=>row(language,values.map(count)))
  const contents = table(head,rows,'Results across 15 applications')
  const names = column('workload').map(html)
  const columns = ['Application',...groups.map(g=>g.language)]
  function byTask(key,measure) {
    const label = measure+' by application'
    const values = names.map((name,i)=>row(name,groups.map(g=>count(g[key][i]))))
    return `<details><summary id="application-${key}">${label}</summary>
      <div class="table-scroll application-results effort" tabindex="0">${table(columns,values,label)}</div></details>`
  }
  const [qq,rust,go,blood] = groups
  const higher = qq.output.filter((tokens,i)=>tokens>rust.output[i]).length
  const gap = (100*(qq.mean/rust.mean-1)).toFixed(1)
  const smaller = other=>qq.source.filter((n,i)=>n<other.source[i]).length
  assert(qq.mean>rust.mean && qq.turns.every((n,i)=>n>rust.turns[i] && n>go.turns[i]))
  const crates = column('rust_crates_allowed').filter(allowed=>allowed==='true').length
  const revisions = new Set(column('qq_source_revision')).size
  return {
    applicationComparison:source+'friction.md#building-15-applications',
    applicationRecords:source+file,
    applicationScope:`On ${higher} of ${records.length} tasks, qq sessions produced more model output tokens than Rust sessions. The mean per task was ${gap}% higher for qq. The records omit the model, effort setting, input tokens and elapsed time. We can’t compare total cost or time to a working program.`,
    applicationFindings:`qq used fewer production source tokens than Rust on ${smaller(rust)} tasks, Go on ${smaller(go)} and Blood on ${smaller(blood)}. Rust and Go each took fewer build turns than qq on every task.`,
    applicationMethod:`Rust could use crates on ${crates} tasks. The qq records cover ${revisions} compiler revisions marked 0.8.20. The checks matched results on the cases they covered. Some compressed files differed in size.`,
    applicationGuide:`A second qq group started with the standalone guide and took a median of ${median(numbers('qq_guide_build_turns'))} build turns.`,
    text:[head,...results].map(values=>values.join('\t')),
    applicationTable:'<div class="table-scroll application-results" tabindex="0">'+contents+'</div>',
    applicationCounts:byTask('turns','Build turns')+byTask('output','Model output tokens')+byTask('source','Production source tokens')
  }
}

function benchmarks({save,read,html,template,repo,origin,sourceRevision,root,qq}) {
  const report = checkedSources(root,qq,sourceRevision,read)
  const trials = read('data/trials.json')
  const trialData = JSON.parse(trials)
  const agents = scoreboard(trialData,html)
  save('trials.json',trials)
  save('results.json',JSON.stringify(report,null,2)+'\n')
  save('apps.zip',archive)
  save('terrain.js',read('src/bytes.js')+'\n'+read('src/terrain.js').replace('@@GRID@@',terrain))
  save('benchmarks.css',read('src/listing.css')+'\n'+read('src/benchmarks.css'))
  const applicationStudy = applications(repo,read,html)
  save('benchmarks.txt',forAgents(origin,agents,applicationStudy))

  const scores = Object.fromEntries(languages.map(lang=>{
    const p = tasks.reports.programs[lang]
    return [lang,{ms:median(p.ns)/1e6,tokens:production(p),sort:sorts[lang]}]
  }))
  const programs = Object.fromEntries(comparisons.map(key=>[
    key,times(key)+source(key,report.source_updates[key],html,repo)
  ]))
  const cpu = method.cpu_affinity[0]
  const platform = [method.cpu.replaceAll(/\((R|TM)\)/g,''),snapshot.platform,'CPU '+cpu].join(' · ')
  const affinity = `taskset -c ${cpu}`
  const command = `GOTOOLCHAIN=${snapshot.versions.Go} ${affinity} python3 -B bench/apps/run.py --runs ${method.runs} --rss --json`
  const body = template('benchmarks.html',{
    runScope,latencySorts,sortCalls:sortCalls(name=>`<code>${name}</code>`),
    download,controls:controls('Compare programs by',metrics.map(([label])=>label)),overview:overview(),
    ...streamingPilot({save,read,repo,html}),
    ...programs,date:html(method.date),width,height,cells:count(width*height),runs:method.runs,
    checkout:repo+'/tree/'+revision,revision:revision.slice(0,7),version:html(snapshot.versions.qq),
    platform:html(platform),affinity,command:html(command),
    runners:repo+'/blob/'+sourceRevision+'/bench/apps/README.md#separate-runners',
    ...applicationStudy,agents:agents.html,programCount:agents.programCount,agentDate:html(trialData.date)
  })
  return {body,scores}
}
module.exports = benchmarks
