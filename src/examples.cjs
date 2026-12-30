const {arrow,external}=require('./icons.cjs')
const {tiles}=require('../showcase/render.cjs')
const demos=require('../showcase/catalog.cjs')

function examples(page,{repo,revision,version,gameRepo,html}) {
 const sections = Object.fromEntries(page.sections.slice(1).map(s=>[s.id,{title:html(s.title),body:s.body}]))
 const git = repo+'/blob/'+revision+'/'
 const setup=page.preview
  ? `Run these commands from the root of the <a href="${repo}/tree/${revision}">qq repository</a> with the <a href="contributing.html#build-and-test">self-hosted compiler</a>.`
  : `<a href="install.html">Install qq</a>, then download <strong>Source code (zip)</strong> from the <a href="${repo}/releases/tag/${version}">${version} release</a>. Unzip it and open a terminal in the folder that contains <code>examples/</code> and <code>bench/</code>.`
 const samples=[
  ['Flame graph','flame.html','flamegraph/main.qq'],
  ['Orbit lab','orbit.html','particle_field.qq'],
  ['Controls from types','ui.html','web_ui.qq'],
  ['Sound wave','wave.html','web_wave.qq']
 ]
 const web=['draw-a-flame-graph-in-the-browser','move-96-bodies-under-gravity','edit-controls-generated-from-types','plot-a-sound-wave']
 const {body:small}=sections['pick-a-smaller-problem']
 const order=Object.keys(sections).filter(k=>!web.includes(k)&&k!=='counter'&&k!=='pick-a-smaller-problem')
 sections['where-did-the-time-go'].title='Measure request latency'
 const http=sections['serve-json-over-loopback']
 if (!page.preview && http) {
   http.body += '<p>The source archive has no <code>bin/qq</code>. For the smoke run on Linux x86-64, use <code>--qq "$(command -v qq)"</code> in the <code>build.py</code> command.</p>'
 }
 if (sections.counter) {
   sections.counter.title = 'Call qq from JavaScript'
   sections[web[0]].body += `<p><a href="#counter">${sections.counter.title}</a></p>`
   sections.counter.body = sections.counter.body.replace('as above.', 'with <code>python3 -m http.server 8000 --bind 127.0.0.1 --directory target/counter</code>. Open <a href="http://127.0.0.1:8000/">localhost:8000</a>.')
 }
 function group(ids){
  return '<div class="folds">'+ids.map(id=>{
    const {title,body}=sections[id]
    const i=web.indexOf(id)
    const [label,href,src]=samples[i]||[title]
    const links=href?`<p><a href="${href}">Open demo</a> · <a href="${git}examples/${src}">Source ${external}</a></p>`:''
    return `<details id="${id}"><summary>${label}</summary>${links}${body}</details>`
  }).join('\n')+'</div>'
 }
 return `<div class="doc-top"><h1 id="examples">Examples</h1><a href="play.html" class="text-link">Playground ${arrow}</a></div>
<h2 id="browser">In your browser</h2>
<div class="demos">
${tiles(Object.keys(demos))}
<a href="play.html?example=dead-shift"><img src="court.jpg" width="810" height="405" loading="lazy" alt=""><span>Dead Shift ${arrow}</span><small>Rebuild the game with your own rules.</small></a>
</div>
<h2 id="local">Run locally</h2>
<p>${setup}</p>
<p>Pass five request times in milliseconds to the <a href="${git}examples/multi/main.qq">percentile example</a>. Put <code>-t interp</code> after <code>qq run</code> or <code>qq test</code> to run it without Clang.</p>
<pre>qq run -t interp examples/multi/main.qq -- 9 14 9 30 12</pre>
<p>Change <code>30</code> to <code>300</code> and run it again. Why does <code>p50</code> stay at <code>12</code>? Sort the five times. Only the last one changed, so the median is still 12 ms.</p>
${group(order)}
<h2 id="web">Build the web demos</h2>
<p>Use Python 3 to serve the demos locally. For the game, see <a href="${gameRepo}">Dead Shift’s build instructions</a>.</p>
${group(sections.counter?[...web,'counter']:web)}
<h2 id="pick-a-smaller-problem">More examples</h2>${small}`
}
module.exports=examples
