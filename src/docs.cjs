const labels={docs:'Overview',install:'Install',learn:'First program',guide:'Cheatsheet',packages:'Packages',examples:'Examples',editor:'VS Code',contributing:'Build and test',reference:'Language reference',library:'Standard library',stability:'Stability',benchmarks:'Benchmarks',links:'HTML extraction',agents:'For agents'}
function render(pages, {header,footer,version,revision,repo,html,save,icons,vsix,checksums,gameRepo}){
  const nav=Object.entries(labels)
  for(const {file,slug,title,body,toc} of pages){
    const name=slug==='agents'?'For agents':title||labels[slug]
    const docs=nav.map(([s,t])=>`<a href="${s}.html"${slug===s?' aria-current="page"':''}>${t}</a>`).join('')
    const contents=toc.map(h=>`<a href="#${html(h.id)}">${html(h.title)}</a>`).join('')
    const raw={guide:'ai.txt'}[slug]
    const agents=slug==='agents' ? `<a class="file-link" href="ai.txt">ai.txt ${icons.external}</a><a class="file-link" href="llms.txt">llms.txt ${icons.external}</a><a class="file-link" href="skills/qq/SKILL.md">skills/qq/SKILL.md ${icons.external}</a><a class="file-link" href="guide.html">qq guide std</a>` : ''
    const aside=`<aside><div class="kicker">qq ${version}</div>${docs}${raw?`<a class="file-link" href="${raw}">${raw} ${icons.external}</a>`:''}${agents}</aside>`
    let clean=body.replaceAll('<table>','<div tabindex="0" class="scroll-table"><table>').replaceAll('</table>','</table></div>').replaceAll('<pre>','<pre tabindex="0">')
    // The checkout can be ahead of the downloadable SDK.
    if (revision !== version && (file || slug === 'library')) {
      const source = ref => file ? `${repo}/blob/${ref}/${file}` : `${repo}/tree/${ref}/std`
      const note = `<p class="edition">From <a href="${source(revision)}">qq ${revision.slice(0,7)}</a> · <a href="${source(version)}">${version} release source</a></p>`
      clean = clean.replace('</h1>', '$&' + note)
    }
    if(slug==='editor') clean=clean.replace('</h1>', `$&<p>${vsix} · ${checksums}</p>`)
    if(slug==='examples') {
      clean=clean.replace('</h1>', `$&<p><a href="play.html?example=dead-shift">Play Dead Shift</a>. Edit a weapon, rebuild the game in your browser or read the WebGL renderer in qq. <a href="${gameRepo}">Source and build instructions</a></p>`)
      const build='To build it locally, use the compiler and standard library <a href="contributing.html#build-and-test">built from source</a>.'
      clean=clean.replace('id="draw-a-flame-graph-in-the-browser">Draw a flame graph in the browser</h2>', '$&<p><a href="flame.html">Try the live flame graph</a></p>')
      clean=clean.replace('id="move-96-bodies-under-gravity">Move 96 bodies under gravity</h2>', `$&<p><a href="orbit.html">Try Orbit lab</a>. ${build}</p>`)
      clean=clean.replace('id="edit-controls-generated-from-types">Edit controls generated from types</h2>', `$&<p><a href="ui.html">Try the reflected UI</a>. ${build}</p>`)
    }
    save(slug+'.html',`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#fff">
<title>${html(name)}${/\bqq\b/.test(name)?'':' · qq'}</title>
<link rel="icon" href="qq.svg" type="image/svg+xml"><script src="site.js"></script><link rel="stylesheet" href="site.css"><link rel="stylesheet" href="docs.css"></head>
<body><a class="skip" href="#main">Skip to content</a>${header}
<main class="wrap docs">
<details><summary>Documentation ${icons.chevron}</summary>${aside}</details>
${aside}<article id="main" tabindex="-1">${clean}</article>
<aside class="contents">${toc.length?'<div class="kicker">On this page</div>'+contents:''}</aside>
</main>${footer}</body></html>`)
  }
  save('docs.css',require('node:fs').readFileSync(__dirname+'/docs.css'))
}
module.exports={render}
