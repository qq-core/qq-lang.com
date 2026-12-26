const {gamepad,arrow,external}=require('./icons.cjs')
const icon=body=>`<svg viewBox="0 0 42 36" width="42" height="36" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true">${body}</svg>`
const orbit=icon('<ellipse cx="21" cy="18" rx="20" ry="8" transform="rotate(-32 21 18)"/><circle cx="21" cy="18" r="6" fill="var(--gold)"/><circle cx="33" cy="6" r="3" fill="var(--fill)" stroke="var(--paper)"/>')
const flame=icon('<path d="M3 29h36v-5H3zM3 20h20v-5H3zM27 20h12v-5H27z" fill="var(--fill)" stroke="none"/><path d="M3 11h13V6H3zm17 0h8V6h-8z" fill="var(--gold)" stroke="none"/>')
const wave=icon('<path d="M2 18h38" stroke="var(--rule)"/><path d="M2 18Q6 0 11.5 18t9.5 0 9.5 0 9.5 0"/><circle cx="26" cy="9" r="3" fill="var(--gold)" stroke="none"/>')
const sliders=icon('<path d="M6 8h30M6 18h30M6 28h30"/><g fill="var(--paper)"><circle cx="15" cy="8" r="3.5"/><circle cx="29" cy="18" r="3.5" fill="var(--gold)"/><circle cx="20" cy="28" r="3.5"/></g>')

function examples(page,{repo,revision,gameRepo,html}) {
 const sections = Object.fromEntries(page.sections.slice(1).map(s=>[s.id,{title:html(s.title),body:s.body}]))
 const git = repo+'/blob/'+revision+'/'
 const demos=[
  ['Dead Shift','Change a weapon and rebuild the game in your browser.','play.html?example=dead-shift',gameRepo,gamepad],
  ['Flame graph','Paste a stack profile to see where your program spends its time.','flame.html',git+'examples/flamegraph/main.qq',flame],
  ['Orbit lab','Pull 96 bodies off course and watch their orbits change.','orbit.html',git+'examples/particle_field.qq',orbit],
  ['Controls from types','Edit a settings panel generated from the fields of a qq struct.','ui.html',git+'examples/web_ui.qq',sliders],
  ['Sound wave','Play a 440 Hz tone and inspect the samples that make it up.','wave.html',git+'examples/web_wave.qq',wave]
 ]
 const rows=demos.map(([name,desc,href,src,icon])=>`<div class="demo"><a href="${href}">${icon}<span><b>${name}</b><small>${desc}</small></span></a><a href="${src}" class="text-link" aria-label="${name} source"><span>Source</span>${external}</a></div>`)
 const web=['draw-a-flame-graph-in-the-browser','move-96-bodies-under-gravity','edit-controls-generated-from-types','plot-a-sound-wave']
 const {body:small}=sections['pick-a-smaller-problem']
 const order=Object.keys(sections).filter(k=>!web.includes(k)&&k!=='counter'&&k!=='pick-a-smaller-problem')
 sections['where-did-the-time-go'].title='Measure request latency'
 if (sections.counter) {
   sections[web[0]].body += '<p><a href="#counter">Call qq from JavaScript</a></p>'
   sections.counter.body = sections.counter.body.replace('as above.', 'with <code>python3 -m http.server 8000 --bind 127.0.0.1 --directory target/counter</code>. Open <a href="http://127.0.0.1:8000/">localhost:8000</a>.')
 }
 function group(ids){
  return '<div class="folds">'+ids.map(id=>{
    const {title,body}=sections[id]
    const i=web.indexOf(id)
    return `<details id="${id}"><summary>${i<0?title:demos[i+1][0]}</summary>${body}</details>`
  }).join('\n')+'</div>'
 }
 return `<div class="doc-top"><h1 id="examples">Examples</h1><a href="play.html" class="text-link">Playground ${arrow}</a></div>
<h2 id="browser">In your browser</h2><div class="demos">${rows.join('\n')}</div>
<h2 id="local">Run locally</h2>
<p>Run these commands from the root of the <a href="${repo}/tree/${revision}">qq repository</a> with the <a href="contributing.html#build-and-test">self-hosted compiler</a>.</p>
<p>Try <code>qq doc --compact std/json std/bytes</code> to browse two modules or <code>qq std json bytes</code> for signatures and notes.</p>
${group(order)}
<h2 id="web">Build the web demos</h2>
<p>The demos compile to WebAssembly. For the game, see <a href="${gameRepo}">Dead Shift’s build instructions</a>.</p>
${group(sections.counter?[...web,'counter']:web)}
<h2 id="pick-a-smaller-problem">More examples</h2>${small}`
}
module.exports=examples
