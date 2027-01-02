const assert = require('node:assert/strict')

const labels = {qq:'qq', rust:'Rust', go:'Go', blood:'Blood'}
const setups = ['qq','qq_skill','rust','go','blood']
const tasks = {chronodag:'Chronodag workflow engine', packvault:'Packvault release auditor', railmesh:'Railmesh corridor simulator'}
const counts = ['sourceTokens','prodSourceTokens','loc','turns','discoveryTurns','toolCalls','commands',
  'failedCommands','errors','wallSeconds','inputTokens','uncachedInputTokens','cacheReadTokens',
  'outputTokens','totalTokens','binaryBytes']
const operations = {
  chronodag:['check','compile','eval_w1','eval_w4','diff','serve_4k'],
  packvault:['check','compile','diff','audit_w1','audit_w4','serve_4k'],
  railmesh:['check','compile','diff','sim_w1','sim_w4','serve_2k']
}
const definitions = ['scope','setup','build','sourceTokens','agentTokens','errors','runtime','provenance']
const fields = (obj, keys) => assert.deepEqual(Object.keys(obj).sort(), [...keys].sort())
const validText = s => typeof s === 'string' && s.trim() && !/[\x00-\x1f]/.test(s)
const version = s => validText(s) && /^\d+\.\d+\.\d+$/.test(s)
const commit = s => typeof s === 'string' && /^[0-9a-f]{7,40}$/.test(s)
const integer = n => Number.isSafeInteger(n) && n >= 0
const positive = n => Number.isSafeInteger(n) && n > 0
const finite = n => Number.isFinite(n) && n > 0

function check(data) {
  fields(data, ['date','versions','method','trials'])
  const {date,versions,method,trials} = data
  assert(validText(date) && /^\d{4}-\d\d-\d\d$/.test(date) && new Date(date).toISOString().startsWith(date))
  fields(versions, ['qq','blood','bloodCommit','rust','go'])
  assert([versions.qq,versions.blood,versions.rust,versions.go].every(version))
  assert(commit(versions.bloodCommit))
  fields(method, definitions)
  assert(definitions.every(k => validText(method[k])))
  assert.deepEqual(trials.map(t => t.id), Object.keys(tasks))
  assert.equal(versions.qq, trials.at(-1).qqVersion)
  for (const t of trials) {
    fields(t, ['id','name','task','workload','qqVersion','qqCommit','rustCrates','scopeNote','arms'])
    assert(t.name === tasks[t.id] && version(t.qqVersion) && commit(t.qqCommit))
    assert(validText(t.task) && validText(t.workload) && validText(t.scopeNote))
    assert(Array.isArray(t.rustCrates) && t.rustCrates.every(validText))
    assert.deepEqual(t.arms.map(a => a.id), setups)
    for (const a of t.arms) {
      fields(a, ['id','accepted',...counts,'qqPrettyProdSourceTokens','cleanBuildSeconds',
        'runtimeRoundsMs','runtimeMedianSumMs','runtimeOpsMedianMs'])
      const context = t.id+' '+a.id
      assert.equal(a.accepted, true, context+' acceptance')
      for (const k of counts) assert(integer(a[k]), context+' '+k)
      for (const k of ['sourceTokens','prodSourceTokens','loc','turns','toolCalls','commands',
        'wallSeconds','inputTokens','outputTokens','totalTokens','binaryBytes']) assert(positive(a[k]), context+' '+k)
      if (a.id === 'qq' || a.id === 'qq_skill') assert(positive(a.qqPrettyProdSourceTokens), context)
      else assert.equal(a.qqPrettyProdSourceTokens, null, context)
      assert(finite(a.cleanBuildSeconds) && finite(a.runtimeMedianSumMs), context)
      assert(Array.isArray(a.runtimeRoundsMs) && a.runtimeRoundsMs.length === 5 &&
        a.runtimeRoundsMs.every(finite), context+' runtime rounds')
      assert.deepEqual(Object.keys(a.runtimeOpsMedianMs).sort(), operations[t.id].slice().sort())
      assert(operations[t.id].every(k => finite(a.runtimeOpsMedianMs[k])), context+' runtime operations')
      const sum = Object.values(a.runtimeOpsMedianMs).reduce((n,ms)=>n+ms,0)
      assert.equal(a.runtimeMedianSumMs, Number(sum.toFixed(2)), context+' sum of medians')
      assert(a.discoveryTurns <= a.turns && a.failedCommands <= a.commands, context)
      assert.equal(a.uncachedInputTokens,a.inputTokens,context+' uncached input')
      assert.equal(a.totalTokens,a.inputTokens+a.cacheReadTokens+a.outputTokens,context+' total agent tokens')
    }
  }
}

const number = n => n.toLocaleString('en-GB')

function table(attributes, caption, columns, rows) {
  const head = columns.map(c=>`<th scope="col">${c}</th>`).join('')
  const cells = rows.map(([name,...values]) => `<tr><th scope="row">${name}</th>`+
    values.map(v=>`<td>${typeof v==='number' ? number(v) : v}</td>`).join('')+'</tr>')
  return `<div class="table-scroll" tabindex="0"><table${attributes}><caption>${caption}</caption>
    <thead><tr>${head}</tr></thead><tbody>${cells.join('')}</tbody></table></div>`
}

function scoreboard(data,escape) {
  check(data)
  const {date,versions,method,trials} = data
  const comparisons = trials.map(t=>t.arms.filter(a=>a.id!=='qq_skill').map(a=>[labels[a.id],a]))
  const skill = trials.map(t=>[t.name,t.arms.find(a=>a.id==='qq_skill')])
  function sum(entries) {
    const total = {}
    for (const k of counts) {
      total[k] = entries.reduce((n,[,arm])=>n+arm[k],0)
      assert(Number.isSafeInteger(total[k]), 'Invalid total for '+k)
    }
    return total
  }
  const totals = comparisons[0].map(([name],i)=>[name,sum(comparisons.map(entries=>entries[i]))])
  const qqVersions = [...new Set(trials.map(t=>'v'+t.qqVersion))].join(' and ')
  const tools = `The trials used qq ${qqVersions}, Rust ${versions.rust}, Go ${versions.go} and Blood v${versions.blood} (${versions.bloodCommit}).`
  const buildTotals = 'Build totals across three tasks'
  const secondSetup = 'Second qq setup with SKILL.md'
  const text = [
    '## Three coding agent trials','',
    `Results from ${date}. ${method.scope}`,'',
    tools,'',method.setup,'',method.runtime,'',method.build,'',method.sourceTokens,'',method.agentTokens,''
  ]
  function plainTable(title, columns, rows) {
    text.push(title,columns.join('\t'),...rows.map(row=>row.join('\t')),'')
  }
  function builds(entries, title, category='Language') {
    const rows = entries.map(([name,a])=>[name,a.sourceTokens,a.wallSeconds,a.failedCommands+' / '+a.commands,
      a.turns,a.discoveryTurns,a.uncachedInputTokens,a.cacheReadTokens,a.outputTokens,a.totalTokens])
    const columns = [category,'Source tokens','Elapsed time (s)','Failed / total commands','Turns','Turns before coding',
      'Uncached input tokens','Cache read tokens','Output tokens','Total agent tokens']
    plainTable(title+' · Agent effort',columns,rows)
    const metrics = columns.slice(1).map((name,i)=>[name,...rows.map(row=>row[i+1])])
    return table(' class="effort"','Agent effort',['Measure',...rows.map(row=>row[0])],metrics)
  }
  function timings(entries, title, category='Program') {
    const columns = [category,'Sum of medians (ms)','Min round (ms)','Max round (ms)']
    const rows = entries.map(([name,a])=>[name,a.runtimeMedianSumMs.toFixed(2),
      Math.min(...a.runtimeRoundsMs).toFixed(2),Math.max(...a.runtimeRoundsMs).toFixed(2)])
    plainTable(title+' · Program runtime',columns,rows)
    return table('','Program runtime',columns,rows)
  }
  const setupText = escape(method.setup).replace(/ai\.txt|SKILL\.md|qq build --release/g, s=>`<code>${s}</code>`)
  const html = [`<div id="agent-method"><p>${tools}</p>
    <p>${setupText}</p>
    <p>${escape(method.runtime)}</p>
    <p>${escape(method.build)}</p></div>`,
    `<details><summary id="totals">${buildTotals}</summary>
    <p>${escape(method.scope)}</p>
    ${builds(totals,buildTotals)}</details>`]

  trials.forEach((t,i)=>{
    const deps = t.rustCrates.length ? 'Rust used '+t.rustCrates.join(', ')+'.' : 'All programs used the standard library only.'
    const setup = 'qq '+t.qqVersion+' at '+t.qqCommit+'. '+deps
    text.push('### '+t.name,'',t.task+' '+setup,'',t.scopeNote,'')
    const effort = builds(comparisons[i],t.name)
    text.push(t.workload,'')
    html.push(`<details><summary id="trial-${t.id}">${t.name}</summary><p>${escape(t.workload)}</p>
      <p>${escape(t.scopeNote)}</p>
      <p>${escape(setup)}</p>
      ${effort}
      ${timings(comparisons[i],t.name)}
    </details>`)
  })
  text.push('### '+secondSetup,'')
  html.push(`<details><summary id="skill-runs"><span>${secondSetup.replace('SKILL.md','<code>SKILL.md</code>')}</span></summary>
    ${builds([...skill,['Total',sum(skill)]],secondSetup,'Task')}
    ${timings(skill,secondSetup,'Task')}
  </details>`)
  html.push(`<p>${escape(method.sourceTokens).replace('o200k_base','<code>o200k_base</code>')}</p>
    <p>${escape(method.agentTokens)}</p>`)
  text.push(method.provenance,'')
  return {html:html.join('\n'),text:text.join('\n'),programCount:trials.reduce((n,t)=>n+t.arms.length,0)}
}

module.exports = {scoreboard}
