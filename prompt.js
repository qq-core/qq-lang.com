const agentPrompt = "Read https://qq-lang.com/llms.txt. Use the linked ai.txt as needed. Try one small, representative task from this project in qq. Use a separate directory and the same acceptance tests. Report elapsed time, retries, blockers and token counts if measured. Would you use qq here? Why?"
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
