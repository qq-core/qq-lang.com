// The static table and the interactive one use the same medians and rounding.
// Round in nanoseconds so exact half steps like 6.135 ms round to 6.14.
const ms = ns => (Math.round(ns/10000)/100).toFixed(2)
function scores(tasks, other) {
  const wins = {time:0, lines:0, both:0, o200k:0}
  for (const task of tasks) {
    const a=task.qq, b=task[other]
    wins.time += a.time < b.time
    wins.lines += a.lines < b.lines
    wins.both += a.time < b.time && a.lines < b.lines
    wins.o200k += a.o200k < b.o200k
  }
  return wins
}

function comparison(tasks, other, metric) {
  const time = metric === 'time'
  const format = time ? ms : n => n.toLocaleString('en-US')
  const rows = tasks.map(task => {
    const a=task.qq[metric], b=task[other][metric]
    const scale=100/Math.max(a,b)
    const diff=Math.abs(100*(1-a/b))
    const percent=diff<.1 ? '&lt;0.1' : diff.toFixed(diff<10 ? 1 : 0)
    const change=percent+'% '+(a>b ? 'more' : time ? 'less' : 'fewer')
    return [`<div class="duet"><b>${format(a)}</b><div class="pair" aria-hidden="true"><i style="width:${a*scale}%"></i><i style="width:${b*scale}%"></i></div></div>`,
      format(b), a===b ? 'Same' : `<strong class="${a>b?'over':'under'}">${change}</strong>`]
  })
  let note
  if (time) {
    note='Median of 12 fresh processes after warmup, including startup and file I/O.'
    const overlap=tasks.filter(t=>t.qq.max>=t[other].min && t[other].max>=t.qq.min)
    if (overlap.length) note+=' Timing ranges overlap for '+new Intl.ListFormat('en-GB').format(overlap.map(t=>t.name))+'.'
  } else {
    note=metric==='lines' ? 'Whole files, including blank lines, comments and tests. Library code is excluded.'
      : 'Source tokens use o200k_base. Counts exclude libraries, prompts, retries and tool output.'
  }
  return {rows, note, wins:scores(tasks,other)}
}

if (typeof module !== 'undefined') module.exports={ms,scores,comparison}
else {
  const region=document.getElementById('benchmarks')
  const data=JSON.parse(document.getElementById('measurements').textContent)
  const backend=document.getElementById('backend')
  const table=region.querySelector('table')
  const buttons=region.querySelectorAll('button')
  function update() {
    const other=region.querySelector('[data-other][aria-pressed=true]').dataset.other
    const selected=region.querySelector('[data-metric][aria-pressed=true]')
    const metric=selected.dataset.metric
    const {rows,note,wins}=comparison(data[backend.value],other,metric)
    for (const button of region.querySelectorAll('[data-metric]')) {
      button.querySelector('b').textContent=wins[button.dataset.metric]
    }
    const units=metric==='time' ? ' ms' : ''
    table.rows[0].cells[1].textContent='qq'+units
    table.rows[0].cells[2].textContent=other+units
    rows.forEach((row,i)=>row.forEach((cell,j)=>{ table.rows[i+1].cells[j+1].innerHTML=cell }))
    backend.parentElement.hidden=metric!=='time'
    document.getElementById('measure-note').textContent=note
    document.getElementById('score').textContent='qq vs. '+other+'. '+selected.lastElementChild.textContent+' in '+wins[metric]+' of '+rows.length+' programs.'
    for (const link of region.querySelectorAll('a')) {
      const url=new URL(link.href)
      url.search=new URLSearchParams({backend:backend.value,versus:other})
      link.href=url
    }
  }
  for (const button of buttons) button.onclick=()=>{
    for (const peer of button.parentElement.children) peer.setAttribute('aria-pressed',peer===button)
    update()
  }
  backend.onchange=update
  if (backend.selectedIndex) update()
}
