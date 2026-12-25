const assert = require('node:assert/strict')

const labels = {qq:'qq (ai.txt)', qq_skill:'qq (SKILL.md)', rust:'Rust', go:'Go', blood:'Blood'}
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
    assert.deepEqual(t.arms.map(a => a.id), Object.keys(labels))
    for (const a of t.arms) {
      const timing = a.id.startsWith('qq') ? ['runtimeMs','directMs'] : ['runtimeMs']
      fields(a, ['id','accepted',...counts,...timing])
      const context = t.id+' '+a.id
      assert.equal(a.accepted, true, context+' acceptance')
      for (const k of counts) assert(Number.isSafeInteger(a[k]) && a[k] >= 0, context+' '+k)
      assert(a.sourceTokens && a.turns && a.wallSeconds && a.binaryBytes && a.inputTokens && a.outputTokens, context)
      assert(a.discoveryTurns <= a.turns && a.failedCommands <= a.commands && a.uncachedInputTokens <= a.inputTokens, context)
      for (const k of timing) {
        const ms = a[k]
        assert(Array.isArray(ms) && ms.length === 3 && ms.every(n => Number.isFinite(n) && n >= 0.1 && Number.isSafeInteger(n*10)), context+' '+k)
      }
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
  function builds(caption, arms) {
    table(caption, ['Setup','Source tokens','Wall (s)','Failed / total commands','Turns','Turns before coding','Input tokens','Output tokens'],
      arms.map(a => [labels[a.id],a.sourceTokens,a.wallSeconds,a.failedCommands+' / '+a.commands,a.turns,a.discoveryTurns,a.inputTokens,a.outputTokens]))
  }
  const totals = Object.keys(labels).map((id,i) => {
    const row = {id,label:labels[id]}
    for (const k of counts) {
      row[k] = trials.reduce((sum,t) => sum+t.arms[i][k],0)
      assert(Number.isSafeInteger(row[k]), 'Invalid total for '+id+' '+k)
    }
    return row
  })
  const heading = 'Coding agent trials'
  html.push('<h2>'+heading+'</h2>')
  text.push('## '+heading,'')
  paragraph('We asked coding agents to build a release verifier, an HTTP job queue and a tool that checks CSV rows against TOML rules. Each task had two qq runs with different guides and one run each in Rust, Go and Blood. All 15 submissions passed the reported acceptance and stress tests. With one run per setup, we can’t tell how much the results vary.')
  paragraph(method.scope)
  html.push('<p class="more-columns">Scroll the tables sideways for turns and agent token counts.</p>')
  builds('Build totals across three tasks',totals)
  paragraph(method.sourceTokens+' Input and output come from the agent service. Turns before code are part of the total. The reports omit model and effort settings.')
  html.push('<p><a href="trials.json" download>Download the trial data (JSON)</a></p>')

  for (const t of trials) {
    details(t.name,'trial-'+t.id)
    const deps = t.rustCrates.length ? 'Rust used '+t.rustCrates.join(', ')+'.' : 'All programs used the standard library only.'
    paragraph(t.task+' qq '+versions.qq+' at '+t.qqCommit+'. '+deps)
    builds(t.name+' · Agent effort',t.arms)
    paragraph(t.workload+' Times cover the whole workload. Each range spans three interleaved runs. Hardware and build flags were only partially recorded.')
    const rows = []
    for (const a of t.arms) {
      function timing(name, values) {
        const [min,median,max] = [...values].sort((a,b) => a-b)
        rows.push([name,median.toFixed(1),min.toFixed(1),max.toFixed(1)])
      }
      if (a.directMs) {
        const guide = a.id==='qq' ? 'ai.txt' : 'SKILL.md'
        timing('qq (direct) · '+guide,a.directMs)
        timing('qq (C11+Clang) · '+guide,a.runtimeMs)
      } else timing(labels[a.id],a.runtimeMs)
    }
    table(t.name+' · Program runtime', ['Program','Median (ms)','Min (ms)','Max (ms)'],rows)
    html.push('</details>')
  }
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
