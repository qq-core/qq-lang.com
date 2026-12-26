const root=host.attachShadow({mode:'open'})
root.innerHTML=markup
const $=id=>root.getElementById(id)
const sheets = new Map()
const source = name => sheets.get(name).input.value
const snapshot = () => files.map(source)
const matches = build => build && files.every((name,i)=>build[i]===source(name))
let active, lastBuild, building=false, issue=null, statusText=''
const draftKey = 'qq.dead-shift:'+new URL('./',document.baseURI).href
const sourceLimit = 65536
let draftStorage, draftTimer
function restoreDraft() {
  let saved
  try {
    draftStorage=window.sessionStorage
    saved=JSON.parse(draftStorage?.getItem(draftKey) ?? 'null')
  } catch { return }
  if (!saved || typeof saved!=='object') return
  for (const name of files) {
    const text=saved[name]
    if (typeof text==='string' && text.length<=sourceLimit) sheets.get(name).input.value=text
  }
  paint(active)
  refresh()
}
function saveDraft() {
  clearTimeout(draftTimer)
  draftTimer=null
  const edits=Object.fromEntries(files.map(name=>[name,source(name)]).filter(([name,text])=>text!==project[name]))
  try {
    if (Object.keys(edits).length) draftStorage.setItem(draftKey,JSON.stringify(edits))
    else draftStorage.removeItem(draftKey)
  } catch { /* Edits stay open when storage is unavailable or full. */ }
}
function rememberDraft() {
  if (draftStorage && !draftTimer) draftTimer=setTimeout(saveDraft,200)
}
function flushDraft() {
  if (draftTimer) saveDraft()
}
window.addEventListener('pagehide',flushDraft)
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushDraft()})
const mods = [
  ['skin','art.qq','SKIN','0xb4aa86','0x44ffb6'],
  ['gravity','game.qq','GRAVITY','800.0/UNITS','300.0/UNITS'],
  ['fire','game.qq','DELAY','0.53','0.17']
]

function position(sheet) {
  const {input,pre,gutter}=sheet
  pre.style.transform=`translate(${-input.scrollLeft}px,${-input.scrollTop}px)`
  gutter.style.transform=`translateY(${-input.scrollTop}px)`
}
function paint(sheet) {
  const {input,pre,gutter}=sheet, lines=input.value.split('\n')
  if (!lines.at(-1)) lines.pop()
  const n=lines.length
  $('lines').textContent=n+' lines'
  if (gutter.childElementCount!==n) gutter.innerHTML=lines.map((_,i)=>'<div>'+(i+1)+'</div>').join('')
  const colored=highlight(input.value).split('\n')
  pre.innerHTML=lines.map((_,i)=>'<span'+(i===sheet.marker?' class="'+(sheet.bad?'problem':'hit')+'"':'')+'>'+colored[i]+'</span>').join('')
  const outline=$('outline')
  outline.length=0
  outline.add(new Option('Jump to…',''))
  if (sheet.name.endsWith('.qq')) {
    const symbol=sheet.name==='shaders.qq'?/^const (\w+)=r"/:/^(?:(?:struct|enum|const)\s+)?([a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)?)\s*([:(=])/
    for (const [i,line] of lines.entries()){
      const match=symbol.exec(line)
      if(match)outline.add(new Option(match[1]+(match[2]==='('?'()':'')+' · '+(i+1),i))
    }
  }
  outline.disabled=input.readOnly&&outline.length===1
  $('section').textContent=outline.disabled?'Read only · Edit locally':input.readOnly?'Read only · Jump to…':'Jump to…'
  outline.parentElement.classList.toggle('read',outline.disabled)
  position(sheet)
}
function show(name, line, bad=false) {
  active=sheets.get(name)
  for (const sheet of sheets.values()){
    const on=sheet===active
    sheet.tab.setAttribute('aria-selected',on)
    sheet.tab.tabIndex=on?0:-1
    sheet.panel.hidden=!on
  }
  const {input}=active
  active.marker=line
  active.bad=bad
  paint(active)
  if (line!=null) {
    const height=parseFloat(getComputedStyle(input).lineHeight)
    input.scrollTop=line<12?0:Math.max(0,(line-3)*height-4)
    input.scrollLeft=0
    position(active)
  }
}
function markStatus(state,text) {
  $('status').dataset.state=state
  $('status').textContent=text
}
function refresh() {
  let dirty=false
  for (const [name,{tab,input}] of sheets) {
    const changed=project[name]!==input.value
    tab.classList.toggle('changed',changed)
    tab.setAttribute('aria-label',name+(changed?', modified':''))
    dirty ||= changed
  }
  $('reset').disabled=!dirty
  for(const [id,name,key,original,next] of mods) {
    const value=constant(name,key)?.[2]
    $(id).setAttribute('aria-pressed',value===next)
    $(id).title=value===original?'Change '+key+' to '+next:value===next?'Restore '+key:'Show your edit to '+key
  }
  if (building) return
  if (issue) markStatus('error',issue)
  else if (matches(lastBuild)) markStatus('ready',statusText)
  else markStatus('edit','Edits pending · Rebuild to play')
}
function changed(sheet) {
  rememberDraft()
  issue=null
  $('error').hidden=true
  sheet.marker=undefined
  paint(sheet)
  refresh()
}
for(const name of Object.keys(project).filter(name=>name.endsWith('.qq')||name==='player.html')) {
  const tab=document.createElement('button'), panel=document.createElement('div')
  const i=sheets.size
  tab.setAttribute('role','tab')
  tab.id='file-'+i
  tab.setAttribute('aria-controls','sheet-'+i)
  tab.textContent=name
  panel.className='sheet'
  panel.id='sheet-'+i
  panel.setAttribute('role','tabpanel')
  panel.setAttribute('aria-labelledby',tab.id)
  panel.innerHTML='<div class="gutter" aria-hidden="true"></div><div class="code"><pre aria-hidden="true"></pre><textarea aria-label="'+name+' source" spellcheck="false" wrap="off" autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="'+sourceLimit+'"></textarea></div>'
  $('files').append(tab)
  $('editors').append(panel)
  const input=panel.querySelector('textarea')
  input.value=project[name]
  input.readOnly=!files.includes(name)
  const sheet={name,tab,panel,input,gutter:panel.firstChild,pre:panel.querySelector('pre')}
  sheets.set(name,sheet)
  tab.onclick=()=>show(name)
  input.onscroll=()=>position(sheet)
  input.onpaste=e=>checkPaste(e,message=>markStatus('error',message))
  input.oninput=()=>changed(sheet)
  input.addEventListener('keydown',e=>{
    if(input.readOnly||e.key!=='Enter'||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.isComposing)return
    const line=input.value.slice(0,input.selectionStart).split('\n').at(-1)
    const indent=line.match(/^[ ]*/)[0]+(line.trimEnd().endsWith(':')?' ':'')
    if(!indent)return
    e.preventDefault()
    const text='\n'+indent
    if(!document.execCommand('insertText',false,text)){
      input.setRangeText(text,input.selectionStart,input.selectionEnd,'end')
      changed(sheet)
    }
  })
}
$('files').onkeydown=e=>{
  const all=[...sheets.values()], i=all.indexOf(active),n=all.length
  const to={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[e.key]
  if(to!=null){e.preventDefault();all[to].tab.focus();show(all[to].name)}
}
$('outline').onchange=e=>{
  if(e.target.value==='')return
  show(active.name,Number(e.target.value))
}
$('copy').onclick=()=>copy(active.input.value,active.name+' copied')
$('stretch').onclick=()=>{
  const wide=$('workbench').classList.toggle('wide')
  const button=$('stretch')
  button.setAttribute('aria-pressed',wide)
  button.setAttribute('aria-label',button.title=wide?'Show game':'Expand source')
  position(active)
  host.visibility()
}
host.collapseSource=()=>{
  if(!$('workbench').classList.contains('wide'))return false
  $('stretch').click()
  return true
}
const stacked=matchMedia('(max-width:870px)')
stacked.addEventListener('change',host.collapseSource)
function constant(name,key) {
  return new RegExp('^(const '+key+'[ \\t]*=[ \\t]*)([^\\n]+?)\\s*(?://.*)?$','m').exec(source(name))
}
for (const [id,name,key,original,next] of mods) $(id).onclick=()=>{
  const m=constant(name,key)
  if(!m){show(name);active.tab.focus();showError('Could not find const '+key+' in '+name+'.');return}
  const i=source(name).slice(0,m.index).split('\n').length-1
  const start=m.index+m[1].length
  const input=sheets.get(name).input
  if(m[2]!==original&&m[2]!==next){
    show(name,i)
    input.focus({preventScroll:true})
    input.setSelectionRange(start,start+m[2].length)
    $('files').scrollIntoView({block:'nearest'})
    return
  }
  input.setRangeText(m[2]===next?original:next,start,start+m[2].length,'end')
  rememberDraft()
  show(name,i)
  build()
  if(stacked.matches)$('player').scrollIntoView({block:'nearest'})
}
$('reset').onclick=()=>{
  if(!confirm('Restore the original game files? This will replace your edits.'))return
  for (const {name,input} of sheets.values()) {
    input.value=project[name]
    input.scrollTop=input.scrollLeft=0
  }
  rememberDraft()
  show('game.qq')
  build()
}
window.addEventListener('resize',()=>position(active))
show('game.qq')
