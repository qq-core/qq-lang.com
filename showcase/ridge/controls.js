const el = id => document.getElementById(id)
const canvas = el('screen'), menu = el('destination'), fly = el('fly'), scrub = el('scrub')
const pins = [...el('landmarks').children], compass = document.querySelector('.compass')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const layers = {lines:false,night:false}
let selected = 1, visible = true, available = true
let frame = 0, last = 0, width, height, metricsAt, notice, buttonLabel
const numbers = new Intl.NumberFormat('en-GB',{maximumFractionDigits:0})
const metres = n => numbers.format(n) + ' m'
const guide = el('guide'), hint = guide.textContent, altitude = el('altitude')
function message(text) {
  clearTimeout(notice)
  guide.textContent = text
  if (text !== hint) notice = setTimeout(() => guide.textContent = hint, 2200)
}
function transport() {
  const playing = qq.playing(), following = qq.following()
  const label = playing ? 'Pause' : following && qq.progress() < 1 ? 'Resume' : 'Fly route'
  if (buttonLabel === label && guide.hidden === !!following) return
  buttonLabel = label
  fly.querySelector('span').textContent = label
  fly.querySelector('path').setAttribute('d', playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 3 17 10 5 17Z')
  guide.hidden = compass.hidden = following
  altitude.title = following ? 'Current elevation' : 'Destination elevation'
  metricsAt = -1
}
function toggle() {
  qq.toggle()
  transport()
  request()
}
function profile() {
  el('km').textContent = (qq.distance()/1000).toFixed(1) + ' km'
  el('gain').textContent = metres(qq.ascent())
  metricsAt = -1
  menu.value = selected
  for (let i=0; i<3; i++) pins[i].setAttribute('aria-pressed', i === selected)
}
function choose(id, x = 0, y = 0) {
  if (qq.destination(id, x, y)) {
    selected = id
    message(hint)
    profile()
  } else message('Pick reachable land above the lake')
  transport()
  request()
}
function reset() {
  setLayer('lines', false)
  syncLight()
  choose(1)
}
let positions
function markers() {
  const flight = !!qq.following(), progress = qq.progress()
  const address = qq.markers(selected,width,height)
  if (!positions?.length) positions = new Float32Array(qq.memory.buffer,address,2*pins.length)
  for (let i=0; i<pins.length; i++) {
    const pin = pins[i], x = positions[2*i], y = positions[2*i+1]
    const hidden = !x
    if (pin.hidden !== hidden) pin.hidden = hidden
    if (hidden) continue
    pin.classList.toggle('low', y<49)
    pin.style.transform = 'translate('+x+'px,'+y+'px)'
  }
  if (!flight) compass.style.transform = 'rotate('+qq.heading()+'rad)'
  const at = Math.round(progress*1000)
  if (metricsAt !== at) {
    metricsAt = at
    scrub.value = at
    const elevation = metres(qq.elevation())
    altitude.lastElementChild.textContent = elevation
    altitude.setAttribute('aria-label', altitude.title+' '+elevation)
    scrub.setAttribute('aria-valuetext', Math.round(progress*100)+'%, '+(flight ? elevation : metres(qq.camp())))
  }
}
function draw(now) {
  frame = 0
  if (!visible || !available || document.hidden || !width) return
  const again = qq.render(last ? (now-last)/1000 : 0, reduced.matches, layers.lines, layers.night)
  if (!again) transport()
  markers()
  last = again ? now : 0
  if (again) request()
}
function request() {
  if (!frame && visible && available && !document.hidden) frame = requestAnimationFrame(draw)
}
function resize() {
  width = canvas.clientWidth
  height = canvas.clientHeight
  const scale = Math.min(2, devicePixelRatio, Math.sqrt(3200000/(width*height)))
  if (available) qq.resize(Math.round(width*scale), Math.round(height*scale), scale)
  request()
}
function orbit(dx,dy,zoom=1) {
  qq.orbit(dx,dy,zoom)
  transport()
  request()
}
const contacts = new Map()
let drag = false, firstX, firstY
function separation() {
  const [a,b] = contacts.values()
  return Math.max(2,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))
}
canvas.onpointerdown = e => {
  if (e.button!==0) return
  canvas.setPointerCapture(e.pointerId)
  contacts.set(e.pointerId,e)
  drag = contacts.size>1
  firstX = e.clientX
  firstY = e.clientY
}
canvas.onpointermove = e => {
  const old = contacts.get(e.pointerId)
  if (!old) return
  if (contacts.size>=2) {
    const before = separation()
    contacts.set(e.pointerId,e)
    orbit(0,0,before/separation())
  } else if (drag || Math.hypot(firstX-e.clientX,firstY-e.clientY)>5) {
    drag = true
    contacts.set(e.pointerId,e)
    orbit((e.clientX-old.clientX)*4/width,(e.clientY-old.clientY)*2/height)
  }
}
canvas.onpointerup = e => {
  if (contacts.delete(e.pointerId) && !drag && !contacts.size) {
    const box = canvas.getBoundingClientRect()
    choose(4,(e.clientX-box.left)/width,(e.clientY-box.top)/height)
  }
}
canvas.onpointercancel = canvas.onlostpointercapture = e => contacts.delete(e.pointerId)
const zoom = factor => orbit(0,0,1/factor)
canvas.onkeydown = e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  switch (e.key) {
    case 'ArrowLeft': orbit(.17,0); break
    case 'ArrowRight': orbit(-.17,0); break
    case 'ArrowUp': orbit(0,.1); break
    case 'ArrowDown': orbit(0,-.1); break
    case '-': orbit(0,0,1.25); break
    case '+': case '=': orbit(0,0,.8); break
    case 'Home': reset(); break
    case ' ': toggle(); break
    default: return
  }
  e.preventDefault()
}
pins.slice(0,3).forEach((pin,i) => pin.onclick = () => choose(i))
menu.onchange = () => choose(+menu.value)
el('near').onclick = () => orbit(0,0,.8)
el('far').onclick = () => orbit(0,0,1.25)
function setLayer(id, on) {
  layers[id] = on
  el(id).setAttribute('aria-pressed', on)
}
function syncLight() {
  setLayer('night', document.documentElement.dataset.theme === 'dark')
  request()
}
syncLight()
new MutationObserver(syncLight).observe(document.documentElement, {attributeFilter:['data-theme']})
for (const id of Object.keys(layers)) el(id).onclick = () => {
  setLayer(id, !layers[id])
  request()
}
el('reset').onclick = reset
fly.onclick = toggle
scrub.oninput = () => {
  qq.seek(+scrub.value/1000)
  transport()
  request()
}
canvas.addEventListener('webglcontextlost', e => {e.preventDefault(); available=false})
canvas.addEventListener('webglcontextrestored', () => {
  available = !!qq.init()
  if (available) resize()
  else message('Unable to restore the map')
})
if (!qq.init()) throw Error('The mountain view could not start. Check that WebGL 2 is available.')
document.addEventListener('visibilitychange', () => {last=0; request()})
new IntersectionObserver(([entry]) => {visible=entry.isIntersecting; last=0; request()}).observe(canvas)
observeCanvasSize(canvas, resize)
profile()
resize()
