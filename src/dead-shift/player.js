let timer, task, pending, player, current, buildInfo
let seen=true
const startupPhases=['graphics','loading','drawing']

$('focus').onclick=()=>expand(!expanded())
host.focusMode=on=>{
  const button=$('focus')
  button.innerHTML=on?closeIcon:expandIcon
  button.setAttribute('aria-label',button.title=on?'Exit expanded view':'Expand playground')
  host.toggleAttribute('zoom',on)
}
function clearStartupTimer(){
  clearTimeout(timer)
  timer=undefined
}
function watchStartup(progress=false){
  if(progress)clearStartupTimer()
  if(pending&&!document.hidden&&!host.hidden&&timer===undefined){
    timer=setTimeout(()=>failBuild('The player did not start. Check WebGL 2 support and the game loop.'),10000)
  }
}
function visibility(){
  const hidden=document.hidden||host.hidden
  const pauseDemo=hidden||!seen||$('workbench').classList.contains('wide')
  player?.contentWindow?.postMessage({pauseDemo},'*')
  if(hidden){clearStartupTimer();return}
  if(pending&&!pending.isConnected)$('player').append(pending)
  watchStartup()
}
host.visibility=visibility
document.addEventListener('visibilitychange',visibility)
// Rotation can put the stick and trigger below the fold. Leave the editor alone.
matchMedia('(orientation:landscape)').addEventListener('change',()=>{
  if(player&&root.activeElement===player&&seen&&!host.hidden)
    player.scrollIntoView({block:'center',behavior:'instant'})
})
if(window.IntersectionObserver){
  new IntersectionObserver(([entry])=>{
    seen=entry.isIntersecting
    visibility()
  }).observe($('player'))
}

function finish(){
  clearStartupTimer()
  building=false
  $('rebuild').disabled=false
  $('workbench').setAttribute('aria-busy',false)
  refresh()
}
function cancelBuild(){
  task?.abort()
  pending?.remove()
  pending=null
}
function showError(message,byteColumns){
  cancelBuild()
  const m=/^(\w+\.qq):(\d+):(\d+)/m.exec(message)
  $('locate').hidden=!m||!files.includes(m[1])
  if(!$('locate').hidden) {
    const [,name,line,col]=m
    $('locate').textContent='Go to '+name+' · line '+line
    $('locate').onclick=()=>{
      show(name,line-1,true)
      const offset=sourceOffset(active.input.value,line,col,byteColumns)
      active.input.setSelectionRange(offset,offset)
      $('files').scrollIntoView({block:'nearest'})
      active.input.focus({preventScroll:true})
    }
    if(matches(current))show(name,line-1,true)
  }
  $('diagnostic').textContent=message
  $('error').hidden=false
  issue=player?'Build failed · Previous game kept':'Build failed'
  if(!player){$('boot').hidden=false;$('boot').textContent='Check the error below and rebuild.'}
  finish()
}

function failBuild(message,byteColumns){
  if(matches(current))return showError(message,byteColumns)
  cancelBuild()
  if(!player){$('boot').hidden=false;$('boot').textContent='Rebuild to play your edits.'}
  finish()
}

// Keep the last working game until its replacement draws a frame.
window.addEventListener('message',e=>{
  if(!e.source||!e.data)return
  if(e.source===player?.contentWindow&&e.data.game==='error'){
    player.remove();player=null;lastBuild=null
    if(!building)showError(e.data.error)
    return
  }
  if(e.source!==pending?.contentWindow)return
  if(e.data.game==='waiting'&&pending.code){
    const code=pending.code
    pending.code=null
    e.source.postMessage({code,gpu},'*',[code.buffer])
    watchStartup(true)
    return
  }
  const stage=startupPhases.indexOf(e.data.game)+1
  if(!pending.code&&stage>pending.stage){
    // Allow each startup stage time to finish. Repeated messages do not extend it.
    pending.stage=stage
    watchStartup(true)
    return
  }
  if(e.data.game==='error'){failBuild(e.data.error);return}
  if(e.data.game!=='ready')return
  player?.remove()
  player=pending
  player.className=''
  player.tabIndex=0
  pending=null
  $('boot').hidden=true
  lastBuild=current
  statusText=buildInfo
  visibility()
  finish()
})

const frameSource=playerHTML(project['player.html'],bindings)
async function build(){
  cancelBuild()
  clearStartupTimer()
  host.collapseSource()
  $('error').hidden=true
  $('workbench').setAttribute('aria-busy',true)
  $('rebuild').disabled=true
  issue=null
  if(active.bad){active.bad=false;active.marker=undefined;paint(active)}
  building=true
  current=snapshot()
  refresh()
  markStatus('','Compiling in your browser…')
  task=new AbortController()
  const {signal}=task
  try{
    const {ok,stderr,bytes,ms,byteColumns}=await runProgram(current,{signal,timeoutMs:6000})
    if(signal.aborted)return
    if(!ok)return failBuild(stderr,byteColumns)
    buildInfo='Built in '+ms+' ms · '+(bytes.length/1024).toFixed(1)+' KiB Wasm'
    pending=document.createElement('iframe')
    pending.title='Dead Shift game'
    pending.className='pending'
    pending.setAttribute('sandbox','allow-scripts allow-pointer-lock')
    pending.allowFullscreen=true
    pending.tabIndex=-1
    pending.code=bytes
    pending.stage=0
    pending.srcdoc=frameSource
    markStatus('','Starting game…')
    visibility()
  }catch(e){
    if(!signal.aborted)failBuild('Could not start the qq compiler. Press Rebuild to retry.')
  }
}
host.rebuild=$('rebuild').onclick=build
if(!/Mac|iPhone|iPad/.test(navigator.platform))$('shortcut').textContent='Ctrl ↵'
build()
// Start the original game. The recovered source stays pending until Rebuild.
restoreDraft()
