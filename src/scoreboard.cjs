const assert = require('node:assert/strict')

const labels = {qq:'qq', rust:'Rust', go:'Go', blood:'Blood'}
const setups = ['qq','qq_skill','rust','go','blood']
const tasks = {'release-verifier':'Release verifier', 'http-queue':'HTTP job queue', 'csv-rules':'CSV rules checker'}
const counts = ['sourceTokens','turns','discoveryTurns','toolCalls','commands','failedCommands','errors',
  'wallSeconds','inputTokens','uncachedInputTokens','cacheReadTokens','outputTokens','binaryBytes']
const definitions = ['scope','setup','build','sourceTokens','agentTokens','errors','runtime','provenance']
const fields = (obj, keys) => assert.deepEqual(Object.keys(obj).sort(), [...keys].sort())
const validText = s => typeof s === 'string' && s.trim() && !/[\x00-\x1f]/.test(s)
const commit = s => typeof s === 'string' && /^[0-9a-f]{7,40}$/.test(s)

function check(data) {
  fields(data, ['date','versions','method','trials'])
  const {date,versions,method,trials} = data
  assert(validText(date) && /^\d{4}-\d\d-\d\d$/.test(date) && new Date(date).toISOString().startsWith(date))
  fields(versions, ['qq','blood','bloodCommit','rust','go'])
  assert([versions.qq,versions.blood].every(v => validText(v) && /^\d+\.\d+\.\d+$/.test(v)))
  assert(commit(versions.bloodCommit) && versions.rust === null && versions.go === null)
  fields(method, definitions)
  assert(definitions.every(k => validText(method[k])))
  assert.deepEqual(trials.map(t => t.id), Object.keys(tasks))
  for (const t of trials) {
    fields(t, ['id','name','task','workload','qqCommit','rustCrates','arms'])
    assert(t.name === tasks[t.id] && commit(t.qqCommit) && validText(t.task) && validText(t.workload))
    assert(Array.isArray(t.rustCrates) && t.rustCrates.every(validText) && (t.id === 'release-verifier') === !t.rustCrates.length)
    assert.deepEqual(t.arms.map(a => a.id), setups)
    for (const a of t.arms) {
      fields(a, ['id','accepted',...counts,'runtimeMs'])
      const context = t.id+' '+a.id
      assert.equal(a.accepted, true, context+' acceptance')
      for (const k of counts) assert(Number.isSafeInteger(a[k]) && a[k] >= 0, context+' '+k)
      assert(a.sourceTokens && a.turns && a.wallSeconds && a.binaryBytes && a.inputTokens && a.outputTokens, context)
      assert(a.discoveryTurns <= a.turns && a.failedCommands <= a.commands, context)
      // Each turn contributes at most its cache reads to the cached part of the input.
      const cached = a.inputTokens - a.uncachedInputTokens
      assert(cached >= 0 && cached <= a.cacheReadTokens, context+' cached input')
      const ms = a.runtimeMs
      assert(Array.isArray(ms) && ms.length === 3 && ms.every(n => Number.isFinite(n) && n >= 0.1 && Number.isSafeInteger(n*10)), context+' runtimeMs')
    }
  }
}

const descriptions = {
  'release-verifier': 'Verify a release containing 300 files. qq and Go used hardware SHA instructions. Rust used scalar SHA-256.',
  'http-queue': 'Four clients sent 4,000 requests to a job queue. Blood’s build time includes a reported 760-second stall.',
  'csv-rules': 'Check 50,000 rows against 30 rules and write an HTML report.'
}
const number = n => n.toLocaleString('en-GB')

function table(attributes, caption, columns, rows) {
  const head = columns.map(c=>`<th scope="col">${c}</th>`).join('')
  const cells = rows.map(([name,...values]) => `<tr><th scope="row">${name}</th>`+
    values.map(v=>`<td>${typeof v==='number' ? number(v) : v}</td>`).join('')+'</tr>')
  return `<div class="table-scroll" tabindex="0"><table${attributes}>${caption ? '<caption>'+caption+'</caption>' : ''}
    <thead><tr>${head}</tr></thead><tbody>${cells.join('')}</tbody></table></div>`
}

function scoreboard(data) {
  check(data)
  const {date,versions,method,trials} = data
  // The download also includes a second qq setup. Compare one build per language here.
  const programs = trials.map(t=>t.arms.filter(a=>a.id!=='qq_skill'))
  const totals = programs[0].map(({id},i)=>{
    const total = {id}
    for (const k of counts) {
      total[k] = programs.reduce((sum,arms)=>sum+arms[i][k],0)
      assert(Number.isSafeInteger(total[k]), 'Invalid total for '+id+' '+k)
    }
    return total
  })
  const limits = 'The reports omit the agent model and effort settings. Each timing range covers three interleaved runs. The reports omit the processor, full build flags and warmup policy. Only the CSV rules checker report records CPU pinning.'
  const text = [
    '## Earlier coding agent trials','',
    `Historical results from ${date}. One run per task and language. The qq runs used ai.txt. Blood’s queue task includes a reported 760-second stall.`,''
  ]
  function plainTable(title, columns, rows) {
    text.push(title,columns.join('\t'),...rows.map(row=>row.join('\t')),'')
  }
  function builds(arms, title) {
    const rows = arms.map(a=>[labels[a.id],a.sourceTokens,a.wallSeconds,a.failedCommands+' / '+a.commands,
      a.turns,a.discoveryTurns,a.inputTokens,a.outputTokens])
    const columns = ['Language','Source tokens','Wall (s)','Failed / total commands','Turns','Turns before coding','Input tokens','Output tokens']
    plainTable(title ? title+' · Agent effort' : 'Build totals across three tasks',columns,rows)
    // Keep all four languages together on narrow screens.
    const metrics = columns.slice(1).map((name,i)=>[name==='Wall (s)' ? 'Elapsed time (s)' : name, ...rows.map(row=>row[i+1])])
    const attrs = title ? '' : ' aria-label="Build totals across three tasks"'
    return table(' class="effort"'+attrs,title ? 'Agent effort' : '',['Measure',...rows.map(row=>row[0])],metrics)
  }
  function timings(arms, title) {
    const columns = ['Program','Median (ms)','Min (ms)','Max (ms)']
    const rows = arms.map(a=>{
      const [min,median,max] = a.runtimeMs.toSorted((a,b)=>a-b)
      return [labels[a.id],median.toFixed(1),min.toFixed(1),max.toFixed(1)]
    })
    plainTable(title+' · Program runtime',columns,rows)
    return table('','Program runtime',columns,rows)
  }
  const html = [`<p id="agent-method">${limits}</p>`, `<details id="totals"><summary>Build totals across three tasks</summary>
    <p>Each agent had one attempt per task. The qq runs used v${versions.qq} and <code>ai.txt</code>. Blood’s total includes a reported 760-second stall.</p>
    ${builds(totals)}</details>`]
  text.push(method.sourceTokens+' Input and output come from the agent service. Turns before code are part of the total.','',limits,'')

  trials.forEach((t,i)=>{
    const deps = t.rustCrates.length ? 'Rust used '+t.rustCrates.join(', ')+'.' : 'All programs used the standard library only.'
    text.push('### '+t.name,'',t.task+' qq '+versions.qq+' at '+t.qqCommit+'. '+deps,'')
    const effort = builds(programs[i],t.name)
    text.push(t.workload,'')
    html.push(`<details id="trial-${t.id}"><summary>${t.name}</summary><p>${descriptions[t.id]}</p>
      ${effort}
      ${timings(programs[i],t.name)}
    </details>`)
  })
  return {html:html.join('\n'),text:text.join('\n'),programCount:trials.length*totals.length}
}

module.exports = {scoreboard}
