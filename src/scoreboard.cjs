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

const htmlText = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const number = n => n.toLocaleString('en-GB')

function scoreboard(data) {
  check(data)
  const {date,versions,method,trials} = data
  const html = [], text = []
  function paragraph(s) {
    html.push('<p>'+htmlText(s)+'</p>')
    text.push(s,'')
  }
  function table(caption, columns, rows) {
    const cells = rows.map(([name,...values]) => '<tr><th scope="row">'+htmlText(name)+'</th>'+
      values.map(v => '<td>'+htmlText(typeof v === 'number' ? number(v) : v)+'</td>').join('')+'</tr>')
    html.push('<div class="table-scroll" tabindex="0"><table><caption>'+htmlText(caption)+'</caption><thead><tr>'+
      columns.map(c => '<th scope="col">'+htmlText(c)+'</th>').join('')+'</tr></thead><tbody>'+cells.join('')+'</tbody></table></div>')
    text.push(caption,columns.join('\t'),...rows.map(row => row.join('\t')),'')
  }
  function details(title, id) {
    html.push('<details'+(id ? ' id="'+id+'"' : '')+'><summary>'+htmlText(title)+'</summary>')
    text.push('### '+title,'')
  }
  function builds(caption, arms, column='Language') {
    table(caption, [column,'Source tokens','Wall (s)','Failed / total commands','Turns','Turns before coding','Input tokens','Output tokens'],
      arms.map(a => [a.label || labels[a.id],a.sourceTokens,a.wallSeconds,a.failedCommands+' / '+a.commands,a.turns,a.discoveryTurns,a.inputTokens,a.outputTokens]))
  }
  function timings(caption, arms, column='Program') {
    table(caption,[column,'Median (ms)','Min (ms)','Max (ms)'],arms.map(a=>{
      const [min,median,max] = a.runtimeMs.toSorted((a,b)=>a-b)
      return [a.label || labels[a.id],median.toFixed(1),min.toFixed(1),max.toFixed(1)]
    }))
  }
  const main = arms => arms.filter(a=>a.id!=='qq_skill')
  const all = setups.map((id,i) => {
    const row = {id,label:labels[id]}
    for (const k of counts) {
      row[k] = trials.reduce((sum,t) => sum+t.arms[i][k],0)
      assert(Number.isSafeInteger(row[k]), 'Invalid total for '+id+' '+k)
    }
    return row
  })
  const totals = main(all)
  const heading = 'Coding agent trials'
  html.push('<h2>'+heading+'</h2>')
  text.push('## '+heading,'')
  paragraph('We asked coding agents to build a release verifier, an HTTP job queue and a tool that checks CSV rows against TOML rules. We used ai.txt for qq. We also tried the same tasks with SKILL.md and show those runs separately. All 15 submissions passed the reported acceptance and stress tests. There’s only one run per setup.')
  paragraph(method.scope)
  html.push('<p class="more-columns">Scroll the tables sideways for turns and agent token counts.</p>')
  builds('Build totals across three tasks',totals)
  paragraph(method.sourceTokens+' Input and output come from the agent service. Turns before code are part of the total. The reports omit model and effort settings.')
  html.push('<p><a href="trials.json" download>Download the trial data (JSON)</a></p>')

  for (const t of trials) {
    details(t.name,'trial-'+t.id)
    const deps = t.rustCrates.length ? 'Rust used '+t.rustCrates.join(', ')+'.' : 'All programs used the standard library only.'
    paragraph(t.task+' qq '+versions.qq+' at '+t.qqCommit+'. '+deps)
    const programs = main(t.arms)
    builds(t.name+' · Agent effort',programs)
    paragraph(t.workload+' Each range covers three runs.')
    timings(t.name+' · Program runtime',programs)
    html.push('</details>')
  }
  details('A second run with SKILL.md','skill-runs')
  const extra = trials.map(t=>({...t.arms.find(a=>a.id==='qq_skill'),label:t.name}))
  const total = all.find(a=>a.id==='qq_skill')
  paragraph('We changed the starting guide for qq. With one run per task, we can’t tell how much difference the guide made.')
  builds('Agent effort with SKILL.md',[...extra,{...total,label:'Total'}],'Task')
  timings('Program runtime with SKILL.md',extra,'Task')
  paragraph('We counted '+number(total.errors)+' diagnostic matches in these three runs.')
  html.push('</details>')
  details('How to read these trials')
  paragraph('The '+date+' trials used qq '+versions.qq+' and Blood '+versions.blood+' at '+versions.bloodCommit+'. The reports omit Rust and Go versions.')
  for (const k of ['setup','build','agentTokens']) paragraph(method[k])
  paragraph(method.errors+' A single failed command can produce several matches. This table cannot tell you how many distinct bugs each program had.')
  table('Diagnostic matches across three tasks', ['Setup','Matches'],totals.map(a => [labels[a.id],a.errors]))
  paragraph(method.runtime)
  paragraph(method.provenance)
  html.push('</details>')
  return {html:html.join('\n'), text:text.join('\n'), totals, scope:method.scope}
}

module.exports = {scoreboard}
