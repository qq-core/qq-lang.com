if(typeof module!=='undefined')module.exports=sourceLines

// Keep newlines for copying. A final newline doesn't start another row.
function sourceLines(markup) {
  const lines = markup.split('\n')
  return lines.map((line,i) => line || i < lines.length - 1 ? '<span>'+line+'</span>' : '').join('\n')
}
{
  const area = document.getElementById('source')
  const files = document.getElementById('files')
  const output = area.querySelector('code')
  const count = document.getElementById('line-count')
  output.classList.add('listing')
  let sources
  function select(){
    sources ??= JSON.parse(document.getElementById('project').textContent)
    const file = files.value, text = sources[file]
    output.innerHTML = sourceLines(file.endsWith('.qq') ? highlight(text) : escapeText(text))
    const n = output.childElementCount
    if (count) count.textContent = n+' line'+(n===1?'':'s')
    output.parentElement.scrollTo(0,0)
  }
  files.onchange = select
  document.getElementById('copy-file').onclick = () => copy(sources[files.value],'Copied '+files.selectedOptions[0].textContent)
  area.ontoggle = () => {if (area.open && !sources) select()}
  if (location.hash === '#source') area.open = true
}
