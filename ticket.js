(()=>{
 const printer=el('printer'),action=el('ticket-action'),label=action.querySelector('span')
 const panel=printer.closest('.pad'),finding=el('finding'),diagnostic=el('diagnostic')
 const early=el('early'),note=el('route-note')
 const programs=JSON.parse(el('booking-source').textContent)
 const steps={
  keep:{next:'rejected',action:label.textContent,verdict:finding.innerHTML,why:note.innerHTML},
  rejected:{next:'moved',action:'Borrow after the change',line:6,
   verdict:'Line 6 can’t use the name borrowed on line 3 because line 5 may have changed it.',
   why:'When the paths rejoin, the borrow must still be valid on both. Only Pip’s branch changes the seat, but that’s enough to stop compilation.'},
  moved:{
   verdict:'Line 5 borrows the name after the seat change, so the printer reads “Pip”.',
   why:'Both paths reach the borrow after the booking is final. Nothing can change the name before the print call.'},
  early:{alternate:'continued',toggle:'Remove return',
   verdict:'Line 6 prints Pip’s ticket and returns. Only Cocoa’s booking can reach line 7.',
   why:'The write still happens after the borrow. This time the branch that writes to <code>seat</code> exits before <code>*name</code>, so the read is valid.'},
  continued:{toggle:'Restore return',line:7,
   verdict:'Without return, the printer can reach line 7 with an invalid reference.',
   why:'Printing Pip’s ticket doesn’t end the function. The branch now rejoins the path to <code>*name</code> after changing <code>seat</code>.'}
 }
 let state=steps.keep
 async function show(next){
  if(panel.hasAttribute('aria-busy'))return
  const v=steps[next],source=programs[next]
  panel.setAttribute('aria-busy','true')
  for(const b of [action,early])b.setAttribute('aria-disabled','true')
  const result=await runProgram(source,{arg:next==='keep'?'keep':'swap',scfg:true}).catch(()=>null)
  panel.removeAttribute('aria-busy')
  for(const b of [action,early])b.removeAttribute('aria-disabled')
  const checked=v.line ? result?.stderr?.includes('main.qq:'+v.line+':9: error[E130]') : result?.ok
  if(!checked){
   finding.textContent='Couldn’t check the change. Try again.'
   return
  }
  state=v
  printer.innerHTML=highlight(source).split('\n').map(l=>'<span>'+l+'</span>').join('\n')
  const path=v.line?'rejected':next
  panel.dataset.result=path
  for(const flow of document.querySelectorAll('.flow[data-path]'))flow.hidden=flow.dataset.path!==path
  el('passenger').textContent=v.line?'—':result.stdout.trim()
  el('ferry-log').textContent=v.line?result.stderr.trim():''
  diagnostic.hidden=!v.line
  diagnostic.open=false
  finding.innerHTML=(v.line?'<b>E130</b> · ':'')+v.verdict
  note.innerHTML=v.why
  label.textContent=v.action||'Start over'
  action.classList.toggle('restart',!v.next)
  early.textContent=v.toggle||'Try an early return'
 }
 action.onclick=()=>show(state.next||'keep')
 early.onclick=()=>show(state.alternate||'early')
 el('copy-ferry').onclick=()=>copy(printer.textContent,'Code copied')
 el('copy-ferry').hidden=action.hidden=early.hidden=false
})()
