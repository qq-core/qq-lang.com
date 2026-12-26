function tabDraft(name, edits, recover) {
  const key = 'qq.'+name+':'+new URL('./',document.baseURI).href
  let storage, previous, timer, failed
  function decode(value) {
    try { return JSON.parse(value ?? 'null') }
    catch { return undefined }
  }
  try {
    storage = window.sessionStorage
    previous = storage?.getItem(key)
  } catch { /* Editing still works with storage disabled. */ }
  function flush() {
    if (!timer) return
    clearTimeout(timer)
    timer = null
    try {
      const draft = edits()
      const value = Object.keys(draft).length ? JSON.stringify(draft) : null
      if (value !== null) storage.setItem(key,value)
      else storage.removeItem(key)
      previous = value
      failed = false
    } catch { failed = true }
  }
  if (storage) {
    window.addEventListener('pagehide',flush)
    document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
    // Another document in this tab may have changed the draft while this one was cached.
    window.addEventListener('pageshow',event=>{
      if (!event.persisted || failed) return
      let value
      try { value = storage.getItem(key) } catch { return }
      if (value === previous) return
      const saved = decode(value)
      if (saved === undefined) return
      previous = value
      recover(saved)
    })
  }
  return {saved:decode(previous),remember() {
    if (storage && !timer) timer = setTimeout(flush,200)
  }}
}
function draftText(value, limit, fallback) {
  return typeof value === 'string' && value.length <= limit ? value.replace(/\r\n?/g,'\n') : fallback
}
