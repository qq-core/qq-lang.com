// The static table and the interactive one use the same medians and rounding.
// Round in nanoseconds so exact half steps like 6.135 ms round to 6.14.
const ms = ns => (Math.round(ns/10000)/100).toFixed(2)
const benchLanguages = ['qq','Rust','Go','Python']
const rivals = benchLanguages.slice(1)
const selectJobs = (tasks,job='group') => tasks.filter(t=>job==='group' ? t.id!=='links' : t.id===job)
const count = n => n.toLocaleString('en-US')
const row = (name,cells) => `<tr><th scope="row">${name}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`
const total = (tasks,lang,metric) => tasks.reduce((sum,t)=>sum+t[lang][metric],0)

function tokenDelta(qq,other) {
  if (qq===other) return 'Same source token count'
  const diff = Math.abs(100*(1-qq/other))
  const percent = diff<.1 ? '&lt;0.1' : diff.toFixed(diff<10 ? 1 : 0)
  return `<b>${percent}%</b> ${qq<other?'fewer':'more'} source tokens`
}

function comparison(tasks) {
  const tokens = total(tasks,'qq','o200k')
  const figures = rivals.map(lang=>{
    const logRatio = tasks.reduce((sum,t)=>sum+Math.log(t[lang].time/t.qq.time),0)
    const speed = Math.exp(logRatio/tasks.length).toFixed(2)
    return `<div><strong>${speed}<span>×</span></strong> <span>as fast as <b>${lang}</b></span>
      <small>${tokenDelta(tokens,total(tasks,lang,'o200k'))}</small></div>`
  }).join('')
  const overlap = tasks.filter(t=>rivals.some(lang=>t.qq.max>=t[lang].min && t[lang].max>=t.qq.min))
  const note = []
  if (tasks.length>1) note.push('Speed is the geometric mean of the median time ratios for requests, stacks and terrain. Tokens are totals for those three jobs. Select HTML to see it separately.')
  if (overlap.length) note.push('Timing ranges overlap for '+new Intl.ListFormat('en-GB').format(overlap.map(t=>t.name.toLowerCase()))+'.')
  if (tasks.some(t=>t.id==='links')) note.push('For HTML, qq and Python use parsers. Rust and Go scan tags.')
  return {figures, note:note.join(' '), label:tasks.length>1?'Geometric mean':`${ms(tasks[0].qq.time)} ms in qq`}
}

function measurementRows(tasks,metric,url) {
  function measure(title,values,id) {
    const low = Math.min(...values)
    const cells = values.map((value,i)=>{
      const n = metric==='time' ? ms(value) : count(value)
      const text = id && i ? `<a href="${url}&amp;versus=${benchLanguages[i]}#${id}">${n}</a>` : n
      return value===low ? `<b>${text}</b>` : text
    })
    return row(title,cells)
  }
  const rows = tasks.map(t=>measure(`<a href="${url}#${t.id}">${t.name}</a>`,benchLanguages.map(lang=>t[lang][metric]),t.id))
  if (metric!=='time' && tasks.length>1) rows.push(measure('Total',benchLanguages.map(lang=>total(tasks,lang,metric))))
  return rows
}

if (typeof module !== 'undefined') module.exports={languages:benchLanguages,ms,count,total,row,comparison,measurementRows,selectJobs}
else {
  const region=document.getElementById('benchmarks')
  const data=JSON.parse(document.getElementById('measurements').textContent)
  const backend=document.getElementById('backend')
  const table=region.querySelector('table')
  const link=document.getElementById('all-results')
  const selected=group=>region.querySelector(group+' [aria-pressed=true]').dataset.show
  function update(figuresChanged=true) {
    const job=selected('.samples'), metric=selected('.styles')
    const tasks=selectJobs(data[backend.value],job)
    if (figuresChanged) {
      const {figures,note,label}=comparison(tasks)
      region.querySelector('.speeds').innerHTML=figures
      document.getElementById('measure-note').textContent=note
      document.getElementById('measure-label').textContent=label
      document.getElementById('target').textContent=backend.value==='native'?'Clang':'ARM64'
      link.search='?backend='+backend.value
    }
    table.rows[0].cells[0].textContent=metric==='time'?'Median (ms)':'Program'
    table.tBodies[0].innerHTML=measurementRows(tasks,metric,link.getAttribute('href')).join('')
  }
  for (const button of region.querySelectorAll('button')) button.onclick=()=>{
    if (button.getAttribute('aria-pressed')==='true') return
    for (const peer of button.parentElement.children) peer.setAttribute('aria-pressed',peer===button)
    update(button.parentElement.classList.contains('samples'))
  }
  backend.onchange=()=>update()
  if (backend.selectedIndex) update()
}
