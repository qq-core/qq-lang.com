// The build prints the first ticket. Only fetch the compiler when someone tries a change.
;(() => {
  const printer=el('printer'), original=printer.textContent
  const edit=el('change-return'), copyFerry=el('copy-ferry')
  const booking=el('booking'), choices=booking.querySelectorAll('button')
  const passenger=el('passenger'), finding=el('finding'), booked=finding.textContent
  const panel=printer.closest('.pad'), log=el('ferry-log')
  let text=original, arg='keep', check

  function paint() {
    printer.innerHTML=highlight(text).split('\n').map(line=>'<span>'+line+'</span>').join('\n')
  }
  async function issue() {
    check?.abort()
    check=new AbortController()
    const {signal}=check
    panel.setAttribute('aria-busy','true')
    const result=await runProgram(text,{arg,scfg:true,signal}).catch(()=>null)
    if(signal.aborted)return
    panel.removeAttribute('aria-busy')
    const invalid=result?.stderr.includes('error[E130]')
    panel.dataset.result=result?.ok ? arg : invalid ? 'rejected' : 'failed'
    passenger.textContent=result?.ok ? result.stdout.trim() : '—'
    log.hidden=!invalid
    log.textContent=invalid ? result.stderr.trim() : ''
    if(invalid) {
      finding.innerHTML='<b>E130</b> · '+(arg==='cancel'
        ? 'Line 5 invalidates <code>guest</code>. Line 7 would print Pip’s ticket again.'
        : 'qq checks both paths. Pip would get two tickets if Cocoa cancelled.')
    } else {
      finding.textContent=!result?.ok ? 'Couldn’t run the compiler. Choose a booking to retry.'
        : arg==='cancel' ? 'Line 6 prints Pip’s ticket and returns before line 7.' : booked
    }
  }
  edit.onclick=()=>{
    text=text===original ? original.replace('return ','') : original
    edit.textContent=text===original ? 'Remove return' : 'Restore return'
    paint()
    issue()
  }
  for(const button of choices)button.onclick=()=>{
    arg=button.value
    for(const choice of choices)choice.setAttribute('aria-pressed',choice===button)
    issue()
  }
  copyFerry.onclick=()=>copy(text,'Code copied')
  edit.hidden=copyFerry.hidden=booking.hidden=false
  paint()
})()
