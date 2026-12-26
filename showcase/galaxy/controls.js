const speed = document.getElementById('speed')
speed.oninput = () => {
  speed.nextElementSibling.value = speed.value+'×'
  qq.rate(speed.valueAsNumber)
}
canvas.addEventListener('wheel',e => {
  if (!e.ctrlKey && document.activeElement!==canvas) return
  e.preventDefault()
  qq.zoom(Math.exp(-Math.max(-90,Math.min(90,e.deltaY))*.003))
},{passive:false})
