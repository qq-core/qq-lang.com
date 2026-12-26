{
  const area = document.getElementById('source')
  const files = document.getElementById('files')
  const output = area.querySelector('code')
  let sources
  function select(){
    sources ??= JSON.parse(document.getElementById('project').textContent)
    const file = files.value
    if (file.endsWith('.qq')) output.innerHTML = highlight(sources[file])
    else output.textContent = sources[file]
    output.parentElement.scrollTo(0,0)
  }
  files.onchange = select
  document.getElementById('copy-file').onclick = () => copy(sources[files.value],'Copied '+files.selectedOptions[0].textContent)
  area.ontoggle = () => {if (area.open && !sources) select()}
  if (location.hash === '#source') area.open = true
}
