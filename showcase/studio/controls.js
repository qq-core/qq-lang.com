const el = id => document.getElementById(id)
const grid = el('matrix'), chooser = el('pattern'), play = el('play')
const score = new Uint8Array(qq.memory.buffer, qq.preset(0), 118)
const knobs = ['tempo', 'swing', 'filter', 'echo', 'volume'].map(el)
const tuning = el('tuning')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const pages = [...document.querySelectorAll('.pages button')]
const tracks = [
  ['Kick','M19 10a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM6 10h8'],
  ['Snare','M2 6q8-5 16 0v9q-8 5-16 0ZM2 6q8 5 16 0M5 8l3 9 4-9 3 8'],
  ['Hat','M1 8h18M3 12h14M10 2v6m0 4v6'],
  ['Rim','M2 15 15 2M5 17 18 4M2 6V3h3m10 14h3v-3'],
  ['Bass','M1 10q4-14 9 0t9 0'],
  ['Keys','M2 3h16v14H2ZM7 3v14m6-14v14M6 3v7m6-7v7'],
  ['Bell','M3 14c4-3 0-11 7-11s3 8 7 11ZM8 17q2 2 4 0M10 1v2']
]
const chord = ['FΔ','G7','Am7','Bø','CΔ','Dm7','Em7','FΔ','G7']
const note = ['F','G','A','B','C','D','E','F','G']
const pads = [], rows = [], marks = [], saved = [score.slice()]
let pattern = saved[0], selected = 0, current = -1, drag
let context, node, analyser, spectrum, gain, ready, playing = false, suspendTimer, redrawTimer, frame
let peaks, screenVisible = false
const screen = el('screen'), pen = screen.getContext('2d')

function showStep(step) {
  for (const i of [current, step]) if (i >= 0) {
    marks[i].classList.toggle('current', i === step)
    pages[i >> 3].classList.toggle('current', i === step)
    for (let j=i; j<112; j+=16) pads[j].classList.toggle('current', i === step)
  }
  current = step
}

function selectPad(i) {
  if (drag) return
  const page = (i >> 3) & 1
  grid.dataset.page = page
  pages.forEach((p,j) => p.setAttribute('aria-pressed', j === page))
  pads[selected].tabIndex = -1
  selected = i
  pads[i].tabIndex = 0
}

function display(i) {
  const pad = pads[i], row = i >> 4, n = pattern[i]
  let text = ''
  if (row < 4) {
    if (n) pad.dataset.hit = n
    else delete pad.dataset.hit
    text = ['','Soft','Regular',row === 2 ? 'Open' : 'Accent'][n]
  } else {
    text = !n ? '' : row === 5 ? chord[n-1] : note[n-1] + ((row === 4 ? 1 : 4) + (n > 4 ? 1 : 0))
    pad.textContent = text
  }
  if (row === 5 && n) text = text.replace('Δ','maj7').replace('ø','m7♭5')
  pad.title = tracks[row][0] + ' · ' + (1 + i%16) + (n ? ' · ' + text : '')
  pad.setAttribute('aria-label', pad.title)
  pad.setAttribute('aria-pressed', !!n)
}

function displayKnob(input, i) {
  const value = input.value = pattern[112+i]
  const label = value + (i ? '%' : ' BPM')
  input.previousElementSibling.textContent = label
  input.setAttribute('aria-valuetext', label)
  input.style.setProperty('--value', (value-input.min)*100/(input.max-input.min) + '%')
}

function update() {
  // Sending a Wasm view would clone its entire memory.
  score.set(pattern)
  node?.port.postMessage(pattern)
  el('wav').disabled = !qq.audible()
  peaks = null
  if (!playing || reduced.matches) {
    clearTimeout(redrawTimer)
    redrawTimer = setTimeout(overview, 40)
  }
}

function load(reset) {
  const volume = pattern[116]
  const scene = chooser.selectedIndex
  if (reset || !saved[scene]) {
    qq.preset(scene)
    saved[scene] = score.slice()
  }
  pattern = saved[scene]
  pattern[116] = volume
  pads.forEach((_,i) => display(i))
  rows.forEach((button,i) => button.setAttribute('aria-pressed', !!(pattern[117] & 1<<i)))
  knobs.forEach(displayKnob)
  update()
}

for (let i=0; i<16; i++) {
  const mark = document.createElement('span')
  mark.textContent = i+1
  grid.firstElementChild.append(mark)
  marks.push(mark)
}
tracks.forEach(([name, path], row) => {
  const line = document.createElement('div')
  line.className = 'track'
  line.style.setProperty('--hue', ['#ff806c','#ffa36e','#ffce6a','#c3df75','#68dfbc','#7abefa','#ba9df6'][row])
  const mute = document.createElement('button')
  mute.className = 'mute'
  mute.innerHTML = '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="'+path+'"/></svg>'+name
  mute.title = 'Mute ' + name
  mute.setAttribute('aria-label', mute.title)
  mute.onclick = () => {
    pattern[117] ^= 1 << row
    mute.setAttribute('aria-pressed', !!(pattern[117] & 1<<row))
    update()
  }
  line.append(mute)
  rows.push(mute)
  for (let col=0; col<16; col++) {
    const i = pads.length
    const pad = document.createElement('button')
    pad.className = 'pad'
    pad.tabIndex = -1
    pad.dataset.index = i
    line.append(pad)
    pads.push(pad)
  }
  grid.append(line)
})

function defaultHit(i) { return i < 64 ? 2 : 3 }
function edit(from, value, to=from) {
  value = Math.max(0, Math.min(from < 64 ? 3 : 9, value))
  let changed = false
  for (let i=Math.min(from,to); i<=Math.max(from,to); i++) {
    if (pattern[i] === value) continue
    pattern[i] = value
    display(i)
    changed = true
  }
  if (changed) update()
}

grid.onclick = e => {
  const i = Number(e.target.dataset.index)
  if (!e.detail && Number.isInteger(i)) edit(i, pattern[i] ? 0 : defaultHit(i))
}
grid.oncontextmenu = e => { if (e.target.matches('.pad')) e.preventDefault() }
grid.onpointerdown = e => {
  const i = Number(e.target.dataset.index)
  if (drag || !Number.isInteger(i) || e.button !== 0) return
  e.preventDefault()
  e.target.setPointerCapture(e.pointerId)
  selectPad(i)
  e.target.focus({preventScroll:true})
  e.target.classList.add('drag')
  drag = {i, last:i, pointer:e.pointerId, x:e.clientX, y:e.clientY, hit:pattern[i] || defaultHit(i), ink:pattern[i] ? 0 : defaultHit(i)}
}
grid.onpointermove = e => {
  if (drag?.pointer !== e.pointerId) return
  const dx = Math.abs(e.clientX-drag.x), dy = drag.y-e.clientY
  if (!drag.mode && Math.max(dx,Math.abs(dy)) >= 8) drag.mode = dx > Math.abs(dy) ? 'paint' : 'tune'
  if (drag.mode === 'tune') {
    edit(drag.i, Math.max(1, drag.hit + Math.round(dy/16)))
    tuning.textContent = pads[drag.i].title
    tuning.hidden = false
  }
  if (drag.mode === 'paint') {
    const target = Number(document.elementFromPoint(e.clientX, drag.y)?.dataset.index)
    if (!Number.isInteger(target) || (target>>4) !== (drag.i>>4)) return
    edit(drag.last, drag.ink, target)
    drag.last = target
  }
}
grid.onlostpointercapture = grid.onpointerup = grid.onpointercancel = e => {
  if (drag?.pointer !== e.pointerId) return
  if (e.type === 'pointerup' && !drag.mode) edit(drag.i, drag.ink)
  tuning.hidden = true
  pads[drag.i].classList.remove('drag')
  drag = null
}
grid.onkeydown = e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const i = Number(e.target.dataset.index)
  const amount = {ArrowUp:-16,ArrowDown:16,ArrowLeft:-1,ArrowRight:1}[e.key]
  if (!Number.isInteger(i) || !amount) return
  e.preventDefault()
  if (drag) return
  if (e.shiftKey && Math.abs(amount) === 16) return edit(i, Math.max(1,(pattern[i] || defaultHit(i)) - amount/16))
  const j = i+amount
  if (!pads[j] || (Math.abs(amount) === 1 && (i >> 4) !== (j >> 4))) return
  selectPad(j)
  pads[j].focus()
}
knobs.forEach((input,i) => {
  input.oninput = () => {
    pattern[112+i] = input.valueAsNumber
    displayKnob(input,i)
    update()
  }
})
pages.forEach((button,i) => button.onclick = () => selectPad((selected & ~8) | i << 3))
chooser.onchange = () => load(false)
el('reset').onclick = () => load(true)
el('rewind').onclick = () => { node?.port.postMessage(null); showStep(-1) }

// A second instance runs on the browser's audio rendering thread.
function register() {
  registerProcessor('studio', class extends AudioWorkletProcessor {
    constructor({processorOptions:{module, pattern}}) {
      super()
      const q = new WebAssembly.Instance(module, {env:{trap(){throw Error('Studio engine stopped')}}}).exports
      q.__qq_init?.()
      q.main()
      this.qq = q
      this.step = -1
      this.offset = q.prepare(sampleRate)
      const score = new Uint8Array(q.memory.buffer, q.preset(3), pattern.length)
      score.set(pattern)
      this.port.onmessage = ({data}) => {
        if (data) score.set(data)
        else { q.prepare(sampleRate); this.step = -1 }
      }
    }
    process(inputs, outputs) {
      const out = outputs[0], frames = out[0].length
      if (this.left?.length !== frames) {
        this.left = new Float32Array(this.qq.memory.buffer, this.offset, frames)
        this.right = new Float32Array(this.qq.memory.buffer, this.offset+8192, frames)
      }
      const step = this.qq.render(frames)
      out[0].set(this.left)
      out[1].set(this.right)
      if (step !== this.step) { this.port.postMessage(step); this.step = step }
      return true
    }
  })
}

async function connect(ctx) {
  await ctx.audioWorklet.addModule('data:text/javascript,'+encodeURIComponent('('+register.toString()+')()'))
  analyser = ctx.createAnalyser()
  spectrum = new Uint8Array(analyser.frequencyBinCount)
  analyser.maxDecibels = -12
  analyser.smoothingTimeConstant = .67
  gain = ctx.createGain()
  gain.gain.value = 0
  node = new AudioWorkletNode(ctx, 'studio', {
    numberOfInputs:0, outputChannelCount:[2], processorOptions:{module, pattern}
  })
  node.port.onmessage = e => { if (playing) showStep(e.data) }
  node.onprocessorerror = soundError
  node.connect(analyser).connect(gain).connect(ctx.destination)
}

function soundError() {
  pause()
  context?.close()
  context = node = gain = null
  const error = el('sound-error')
  error.hidden = false
  error.textContent = 'Audio could not start. Try a browser with AudioWorklet support or save a WAV to hear your loop.'
}

function transport(active) {
  clearTimeout(redrawTimer)
  playing = active
  play.lastElementChild.textContent = active ? 'Pause' : 'Play'
  play.querySelector('path').setAttribute('d', active ? 'M4 3h4v14H4ZM12 3h4v14h-4Z' : 'M4 2.5 17 10 4 17.5Z')
  screen.setAttribute('aria-label', active && !reduced.matches ? 'Live spectrum, from bass to treble' : 'Waveform of the current loop')
}

function pause() {
  if (!playing) return
  transport(false)
  cancelAnimationFrame(frame)
  showStep(-1)
  gain?.gain.setTargetAtTime(0, context.currentTime, .003)
  suspendTimer = setTimeout(() => context?.suspend(), 24)
  overview()
}

play.onclick = async () => {
  if (playing) return pause()
  clearTimeout(suspendTimer)
  el('sound-error').hidden = true
  transport(true)
  try {
    if (!context) {
      context = new AudioContext()
      ready = connect(context)
    }
    await Promise.all([context.resume(), ready])
    if (!playing) return
    gain.gain.setTargetAtTime(1, context.currentTime, .003)
    refreshScope()
  } catch { soundError() }
}
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && !e.repeat && e.target === document.body) {
    e.preventDefault()
    play.click()
  }
})
document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
const visibility = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.target === screen) {
      screenVisible = entry.isIntersecting
      refreshScope()
    } else if (!entry.isIntersecting) pause()
  }
})
visibility.observe(grid.closest('.studio'))
visibility.observe(screen)

function overview() {
  clearTimeout(redrawTimer)
  peaks ??= new Float32Array(qq.memory.buffer, qq.preview(), 2048)
  const w = screen.width, h = screen.height, mid = h/2
  pen.clearRect(0,0,w,h)
  pen.strokeStyle = '#9ce9d0'
  pen.lineWidth = Math.max(1, devicePixelRatio)
  pen.beginPath()
  const stride = Math.max(2,Math.round(2.6*devicePixelRatio))
  for (let x=0; x<w; x+=stride) {
    let peak = 0
    const end = Math.min(peaks.length,Math.floor((x+stride)*peaks.length/w))
    for (let i=Math.floor(x*peaks.length/w); i<end; i++) peak = Math.max(peak,peaks[i])
    const y = Math.max(.5,Math.min(mid, peak*h*.92))
    pen.moveTo(x,mid-y)
    pen.lineTo(x,mid+y)
  }
  pen.stroke()
}

function scope() {
  analyser.getByteFrequencyData(spectrum)
  const w = screen.width, h = screen.height
  const bands = Math.min(96, Math.round(w/(5*devicePixelRatio)))
  pen.clearRect(0,0,w,h)
  for (let i=0, bin=0; i<bands; i++) {
    // At least one FFT bin per bar, with more room for bass.
    const end = i+1+Math.round((spectrum.length-bands)*((i+1)/bands)**2.5)
    let peak = 0
    while (bin<end) peak = Math.max(peak, spectrum[bin++])
    const x = Math.round(i*w/bands)
    pen.fillRect(x,h,Math.round((i+1)*w/bands)-x-devicePixelRatio,-Math.round(peak*h/255))
  }
  frame = requestAnimationFrame(scope)
}
function refreshScope() {
  cancelAnimationFrame(frame)
  if (!playing || !node || !screenVisible) return
  if (reduced.matches) overview()
  else scope()
}
reduced.onchange = () => {
  if (!playing) return
  transport(true)
  refreshScope()
}
observeCanvasSize(screen, (width, height, ratio) => {
  screen.width = Math.round(width*ratio)
  screen.height = Math.round(height*ratio)
  const gradient = pen.createLinearGradient(0,0,screen.width,0)
  gradient.addColorStop(0,'#ff9877')
  gradient.addColorStop(.28,'#ffcf6a')
  gradient.addColorStop(.57,'#9ce9d0')
  gradient.addColorStop(1,'#b3a5fc')
  pen.fillStyle = gradient
  if (!playing || reduced.matches) overview()
})

el('wav').onclick = () => {
  const offset = qq.wave()
  if (!offset) return
  const size = new DataView(qq.memory.buffer).getUint32(offset+4, true) + 8
  const wav = new Uint8Array(qq.memory.buffer, offset, size)
  const save = document.createElement('a')
  save.href = URL.createObjectURL(new Blob([wav], {type:'audio/wav'}))
  save.download = 'qq-'+chooser.selectedOptions[0].text.toLowerCase().replace(' ','-')+'-'+pattern[112]+'bpm.wav'
  save.click()
  setTimeout(() => URL.revokeObjectURL(save.href), 30000)
}

selectPad(0)
load(false)
