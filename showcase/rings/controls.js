canvas.addEventListener('wheel', e => {
  e.preventDefault()
  const speed = e.ctrlKey ? 0.008 : e.deltaMode ? 0.035 : 0.0011
  qq.zoom(Math.min(0.26,Math.max(-0.26,e.deltaY*speed)))
}, {passive:false})
