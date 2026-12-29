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
  return `<div class="table-scroll" tabindex="0"><table${attributes}><caption>${caption}</caption>
    <thead><tr>${head}</tr></thead><tbody>${cells.join('')}</tbody></table></div>`
}

function scoreboard(data) {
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
  const guideSetup = 'The language tables use the qq runs that started with ai.txt. The second qq setup used the standalone SKILL.md. Both setups could query compiler documentation. There was one session per task and setup.'
  const tokenCounts = 'Source tokens count whole files with o200k_base, including comments and tests. The agent service reported input and output tokens. Input includes cached tokens. The counts alone do not establish price.'
  const qqBuild = 'Both sets of qq programs were rebuilt with qq build --release. The rebuilt executables matched the measured ones byte for byte.'
  const buildTotals = 'Build totals across three tasks'
  const secondSetup = 'Second qq setup with SKILL.md'
  const limits = 'The reports omit the agent model and effort settings. Each timing range covers three interleaved runs. The reports omit the processor, full build flags and warmup policy. Only the CSV rules checker report records CPU pinning.'
  const text = [
    '## Earlier coding agent trials','',
    `Historical results from ${date} with qq v${versions.qq}. Blood’s queue task includes a reported 760-second stall.`,'',
    guideSetup,'',tokenCounts,'',qqBuild,limits,''
  ]
  function plainTable(title, columns, rows) {
    text.push(title,columns.join('\t'),...rows.map(row=>row.join('\t')),'')
  }
  function builds(entries, title, category='Language') {
    const rows = entries.map(([name,a])=>[name,a.sourceTokens,a.wallSeconds,a.failedCommands+' / '+a.commands,
      a.turns,a.discoveryTurns,a.inputTokens,a.outputTokens])
    const columns = [category,'Source tokens','Elapsed time (s)','Failed / total commands','Turns','Turns before coding','Input tokens','Output tokens']
    plainTable(title+' · Agent effort',columns,rows)
    // Keep all four columns together on narrow screens.
    const metrics = columns.slice(1).map((name,i)=>[name,...rows.map(row=>row[i+1])])
    return table(' class="effort"','Agent effort',['Measure',...rows.map(row=>row[0])],metrics)
  }
  function timings(entries, title, category='Program') {
    const columns = [category,'Median (ms)','Min (ms)','Max (ms)']
    const rows = entries.map(([name,a])=>{
      const [min,median,max] = a.runtimeMs.toSorted((a,b)=>a-b)
      return [name,median.toFixed(1),min.toFixed(1),max.toFixed(1)]
    })
    plainTable(title+' · Program runtime',columns,rows)
    return table('','Program runtime',columns,rows)
  }
  const html = [`<p>${guideSetup.replace(/ai\.txt|SKILL\.md/g, file=>'<code>'+file+'</code>')}</p>`,
    `<p id="agent-method">The trials used qq v${versions.qq}. ${qqBuild.replace('qq build --release','<code>qq build --release</code>')} ${limits}</p>`,
    `<details id="totals"><summary>${buildTotals}</summary>
    <p>Blood’s total includes a reported 760-second stall.</p>
    ${builds(totals,buildTotals)}</details>`]

  trials.forEach((t,i)=>{
    const deps = t.rustCrates.length ? 'Rust used '+t.rustCrates.join(', ')+'.' : 'All programs used the standard library only.'
    text.push('### '+t.name,'',t.task+' qq '+versions.qq+' at '+t.qqCommit+'. '+deps,'')
    const effort = builds(comparisons[i],t.name)
    text.push(t.workload,'')
    html.push(`<details id="trial-${t.id}"><summary>${t.name}</summary><p>${descriptions[t.id]}</p>
      ${effort}
      ${timings(comparisons[i],t.name)}
    </details>`)
  })
  text.push('### '+secondSetup,'')
  html.push(`<details id="skill-runs"><summary><span>${secondSetup.replace('SKILL.md','<code>SKILL.md</code>')}</span></summary>
    ${builds([...skill,['Total',sum(skill)]],secondSetup,'Task')}
    ${timings(skill,secondSetup,'Task')}
  </details>`)
  html.push(`<p>${tokenCounts.replace('o200k_base','<code>o200k_base</code>')}</p>`)
  text.push(method.build,'',method.provenance,'')
  return {html:html.join('\n'),text:text.join('\n'),programCount:trials.reduce((n,t)=>n+t.arms.length,0)}
}

module.exports = {scoreboard}
