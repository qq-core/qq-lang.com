{
  const expand = document.getElementById('expand')
  if (expand) {
    const panel = document.querySelector('.instrument')
    const open = () => document.fullscreenElement === panel || panel.classList.contains('wide')
    function reflect(){
      const text = open() ? 'Exit full screen' : 'Full screen'
      expand.title = text
      expand.setAttribute('aria-label',text)
      expand.setAttribute('aria-pressed',open())
    }
    function toggle() {
      if (document.fullscreenElement === panel) return document.exitFullscreen()
      if (panel.requestFullscreen && !open()) return panel.requestFullscreen().catch(() => {
        panel.classList.add('wide')
        reflect()
      })
      panel.classList.toggle('wide')
      reflect()
    }
    document.addEventListener('keydown',e => {
      if (e.key === 'Escape' && panel.classList.contains('wide')) toggle()
    })
    document.addEventListener('fullscreenchange',reflect)
    expand.addEventListener('click',toggle)
    reflect()
  }
}
