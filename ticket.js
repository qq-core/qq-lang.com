if(typeof module!=='undefined')module.exports=sourceLines

// Keep newlines for copying. A final newline doesn't start another row.
function sourceLines(markup) {
  const lines = markup.split('\n')
  return lines.map((line,i) => line || i < lines.length - 1 ? '<span>'+line+'</span>' : '').join('\n')
}
(()=>{
 const printer=el('printer'),action=el('ticket-action'),label=action.querySelector('span')
 const panel=printer.closest('.pad'),finding=el('finding'),diagnostic=el('diagnostic')
 const early=el('early'),note=el('route-note'),log=el('ferry-log')
 const programs=JSON.parse(el('booking-source').textContent)
 const steps={
  keep:{next:'rejected',action:label.textContent,verdict:finding.innerHTML,why:note.innerHTML},
  rejected:{next:'moved',action:'Borrow after the change',line:6,
   verdict:'Line 5 can change <code>seat</code> before line 6 reads it through <code>name</code>.',
   why:'Both branches reach <code>*name</code>. Only one changes <code>seat</code>, but the read has to be valid on both.'},
  moved:{
   verdict:'Line 5 borrows the name after the booking changes. The printer gets Pip’s name.',
   why:'The branches now meet before <code>&amp;seat</code>. Whichever passenger gets the seat, the printer reads the final booking.'},
  early:{alternate:'continued',toggle:'Remove return',
   verdict:'Line 6 prints Pip’s ticket and returns. Only Cocoa’s booking can reach line 7.',
   why:'Pip can take the seat because <code>return</code> ends that path before the printer reads <code>*name</code>.'},
  continued:{toggle:'Restore return',line:7,
   verdict:'Line 7 can now read the old borrow after line 5 changes the booking.',
   why:'Without <code>return</code>, both paths reach <code>*name</code>. Pip’s path has already changed <code>seat</code>.'}
 }
 let state=steps.keep
 async function show(next){
  if(panel.hasAttribute('aria-busy'))return
  const v=steps[next],source=programs[next]
  panel.setAttribute('aria-busy','true')
  for(const b of [action,early])b.setAttribute('aria-disabled','true')
  const result=await runProgram(source,{arg:next==='keep'?'keep':'swap'}).catch(()=>null)
  panel.removeAttribute('aria-busy')
  for(const b of [action,early])b.removeAttribute('aria-disabled')
  const checked=v.line ? result?.stderr?.includes('main.qq:'+v.line+':9: error[E130]') : result?.ok
  if(!checked){
   finding.textContent='Couldn’t check the change. Try again.'
   return
  }
  state=v
  printer.innerHTML=sourceLines(highlight(source))
  const path=v.line?'rejected':next
  panel.dataset.result=path
  for(const flow of document.querySelectorAll('.flow[data-path]'))flow.hidden=flow.dataset.path!==path
  el('passenger').textContent=v.line?'—':result.stdout.trim()
  log.textContent=v.line?result.stderr.trim():''
  diagnostic.hidden=!v.line
  log.hidden=true
  diagnostic.setAttribute('aria-expanded','false')
  finding.innerHTML=(v.line?'<b>E130</b> · ':'')+v.verdict
  note.innerHTML=v.why
  label.textContent=v.action||'Start over'
  action.classList.toggle('restart',!v.next)
  early.textContent=v.toggle||'Try an early return'
 }
 diagnostic.onclick=()=>{
  log.hidden=!log.hidden
  diagnostic.setAttribute('aria-expanded',!log.hidden)
 }
 action.onclick=()=>show(state.next||'keep')
 early.onclick=()=>show(state.alternate||'early')
 action.hidden=early.hidden=false
})()
