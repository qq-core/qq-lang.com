const expand = document.getElementById('expand')
const panel = document.querySelector('.instrument')
const full = () => document.fullscreenElement === panel || panel.classList.contains('wide')
expand.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path/></svg>'
function reflect() {
  const on = full()
  expand.title = on ? 'Exit full screen' : 'Full screen'
  expand.setAttribute('aria-label',expand.title)
  expand.setAttribute('aria-pressed',on)
  expand.querySelector('path').setAttribute('d',on ?
    'M2 7h5V2m6 0v5h5m0 6h-5v5m-6 0v-5H2' : 'M2 7V2h5m6 0h5v5m0 6v5h-5m-6 0H2v-5')
}
function toggleFull() {
  if (document.fullscreenElement === panel) return document.exitFullscreen()
  if (panel.requestFullscreen && !full()) return panel.requestFullscreen().catch(() => {
    panel.classList.add('wide')
    reflect()
  })
  panel.classList.toggle('wide')
  reflect()
}
document.addEventListener('keydown',e => {
  if (e.key === 'Escape' && panel.classList.contains('wide')) toggleFull()
})
document.addEventListener('fullscreenchange',reflect)
expand.addEventListener('click',toggleFull)
reflect()

if (zoom) canvas.addEventListener('wheel',e => {
  if (!e.ctrlKey && document.activeElement !== canvas && !full()) return
  e.preventDefault()
  const speed = e.ctrlKey ? .008 : e.deltaMode ? .035 : .0016
  zoom(Math.exp(Math.min(.27,Math.max(-.27,-e.deltaY*speed))))
},{passive:false})
