const assert = require('node:assert/strict')
const {sources,method,versions} = require('../data/results.json')
const {arrow} = require('./icons.cjs')
const highlight = require('./highlight.js')

function difference(qq, other, unit, less, rival='') {
  const change = Math.round(100*(1-qq/other))
  const phrase = change ? `${Math.abs(change)}% ${change>0?less:'more'}` : 'about the same'
  return `<strong>${phrase} ${unit}</strong>` + (rival ? (change?' than ':' as ')+rival : '')
}

function report(scores, html) {
  const {qq,...others} = scores
  const source = sources.reports.qq
  const lines = source.split('\n')
  const start = lines.findIndex(line=>line.includes('for line in str.lines('))
  const end = lines.findIndex(line=>line.includes('r.times.push('))
  assert(start >= 0 && end > start, 'Select the report loop from the measured source')
  const indent = lines[start].length - lines[start].trimStart().length
  const excerpt = lines.slice(start,end+1).map((text,i)=>
    `<span class="loc" data-line="${start+i+1}">${highlight(text.slice(indent))}</span>`).join('\n')
  const rivals = Object.keys(others)
  const panels = render => rivals.map((lang,i)=>render(lang,`data-panel="${lang}"${i?' hidden':''}`)).join('')
  const comparisons = panels((lang,attr)=>{
    const other = others[lang]
    const time = difference(qq.ms,other.ms,'time','less',lang)
    const tokens = difference(qq.tokens,other.tokens,'source tokens','fewer')
    const sort = {Rust:'sort_unstable',Go:'slices.Sort',Python:'list.sort'}[lang]
    assert(sort,'Identify the latency sort for '+lang)
    const limit = Math.max(other.ms,qq.ms)
    const row = (name,{ms,tokens})=>`<div role="row"><b role="rowheader">${name}</b><span role="cell"><i aria-hidden="true" style="--w:${(100*ms/limit).toFixed(2)}%"></i>${ms.toFixed(2)} ms</span><span role="cell">${tokens}</span></div>`
    return `<div ${attr}>
      <p class="result-copy">Both programs reported the same server errors and latency percentiles by route. qq took ${time} with ${tokens}. qq used a radix hybrid to sort latencies. ${lang} used a comparison sort, <code>${sort}</code>.</p>
      <div class="pace" role="table" aria-label="${lang} and qq on one million HTTP log entries">
        <div role="row" class="pace-head"><span role="columnheader" aria-label="Language. Lower is better for both measures">Lower is better</span><span role="columnheader">Run time</span><span role="columnheader">Source tokens</span></div>
        ${row(lang,other)}${row('qq',qq)}
      </div>
    </div>`
  })
  return {
    report:html(source),excerpt,comparisons,runs:method.runs,measured:html(versions.qq),
    rivals:rivals.map((lang,i)=>`<button data-show="${lang}" aria-pressed="${!i}">${lang}</button>`).join(''),
    links:panels((lang,attr)=>`<a ${attr} href="benchmarks.html?versus=${lang}#reports">Compare code ${arrow}</a>`)
  }
}
module.exports = {report}
