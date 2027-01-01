const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const demos = require('./catalog.cjs')
const {compile,instrument,read} = require('./build.cjs')
const {arrow,chevron,code,copy,download} = require('../src/icons.cjs')

function tiles(slugs) {
  return slugs.map(slug=>{
    const {title,action} = demos[slug]
    return `<a href="${slug}.html"><img src="${slug}.jpg" width="810" height="405" loading="lazy" alt=""><span>${title} ${arrow}</span><small>${action}</small></a>`
  }).join('\n')
}

function sourceZip(slug,files,{stage,qq,root,revision}) {
  const dir = path.join(stage,slug)
  fs.mkdirSync(dir)
  for (const [file,source] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true})
    fs.writeFileSync(path.join(dir,file),source)
  }
  fs.copyFileSync(path.join(__dirname,'../LICENSE'),path.join(dir,'LICENSE'))
  fs.writeFileSync(path.join(dir,'README.md'),`# ${demos[slug].title}

${demos[slug].about}

Install [qq](https://qq-lang.com/download/) and Node.js 22 or newer. From this directory run \`node build.cjs ${slug}\`, then open \`${slug}.html\` in your browser. The page runs offline.

Start with [${slug}/main.qq](${slug}/main.qq). The script compiles it with \`--release --verify-output\` and exposes the functions in \`exports.txt\`. To run the tests, use \`qq t -t web\`.

This example was built with [qq ${revision.slice(0,8)}](https://github.com/qq-core/qq/tree/${revision}). If you use a compiler built from source, set QQ to its path and QQ_STD to the matching std directory.

Copyright 2026 The qq contributors. Licensed under Apache 2.0.
`)
  const dest = path.join(dir,'project.zip')
  execFileSync(qq,['run','-t','interp',path.join(__dirname,'../src/archive.qq'),'--','pack',dest,'README.md','LICENSE',...Object.keys(files)],
    {cwd:dir,env:{...process.env,QQ_STD:path.join(root,'std')}})
  return fs.readFileSync(dest)
}

function render(options) {
  const {page,save,qq,root,html} = options
  save('demo-source.js',read('../src/listing.js')+read('source.js'))
  for (const [slug,{title,about}] of Object.entries(demos)) {
    const app = compile(slug,qq,root)
    const main = slug+'/main.qq'
    const files = [main,...app.files.filter(f=>f!==main)]
    const sources = Object.fromEntries(files.map(f=>[f,read(f)]))
    sources['qq.toml'] += `entry = "${main}"\n`
    save(slug+'.jpg',fs.readFileSync(path.join(__dirname,'../brand/examples/'+slug+'.jpg')))
    save(slug+'.zip',sourceZip(slug,sources,options))
    save(slug+'.css',[read('base.css'),app.css,read('../src/listing.css'),read('source.css')].join('\n'))
    const picker = files.map(f=>`<option value="${f}">${path.basename(f)}</option>`).join('')
    const data = JSON.stringify(sources).replaceAll('<','\\u003c')
    const body = `<div class="wrap"><div class="intro"><h1>${title}</h1><a href="examples.html">All examples ${arrow}</a></div>
${instrument(app)}
<div class="under"><p>${html(about)}</p><a href="${slug}.zip" download>${download} Source ZIP</a></div>
<details id="source"><summary>${code} View source ${chevron}</summary>
<div class="filebar"><select id="files" aria-label="Source file">${picker}</select>
<output id="line-count" for="files"></output><button id="copy-file">${copy} Copy</button></div>
<pre tabindex="0" aria-label="Source code"><code></code></pre></details>
<script type="application/json" id="project">${data}</script></div>`
    page(slug,title+' · qq','showcase-app',body,['highlight','demo-source'],slug)
  }
}
module.exports = {tiles, render}
