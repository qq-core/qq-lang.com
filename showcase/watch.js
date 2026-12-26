// Feed browser state to the qq frame loop. No animation clock runs off screen.
const canvas = document.getElementById('screen')
const zoom = qq.zoom
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const motion = () => qq.motion(+reduced.matches)
reduced.addEventListener('change', motion)
motion()

let inView = false
const visibility = () => qq.visible(+(inView && !document.hidden))
document.addEventListener('visibilitychange', visibility)
new IntersectionObserver(([entry]) => {
  inView = entry.isIntersecting
  visibility()
}).observe(canvas)

new ResizeObserver(([entry]) => {
  const scale = Math.min(2, devicePixelRatio)
  const {width, height} = entry.contentRect
  qq.resize(Math.round(width * scale), Math.round(height * scale), +matchMedia('(pointer:coarse)').matches)
}).observe(canvas)

canvas.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) event.stopImmediatePropagation()
  else if (event.key.startsWith('Arrow') || event.key === ' ') event.preventDefault()
},true)
