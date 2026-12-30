document.addEventListener('DOMContentLoaded', () => {
  if (typeof copy !== 'function') return
  const button = document.getElementById('agent')
  const link = document.getElementById('agent-link')
  function showCopy() {
    button.onclick = () => copy(agentPrompt,'Agent prompt copied')
    link?.remove()
    button.hidden = false
  }
  // Keep Enter on the link if the reader reached it before the script loaded.
  if (link === document.activeElement) link.addEventListener('blur',showCopy,{once:true})
  else showCopy()
})
