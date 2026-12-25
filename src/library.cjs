const {reference} = require('./reference.cjs')
function library(root, qq, source, html) {
  const modules = reference(root, qq).filter(m => m.symbols.length)
  const note = str => html(str).replace(/`([^`\n]+)`/g, '<code>$1</code>')
  const sections = modules.map(({name, file, doc, symbols}) => {
    const rows = symbols.map(s => `<div id="${name}.${s.name}"><dt><code>${html(s.sig)}</code> <a href="${source}/${file}#L${s.line}">source</a></dt>${s.doc?'<dd>'+note(s.doc)+'</dd>':''}</div>`)
    return `<details id="${name}"><summary><code>${name}</code> <small>${symbols.length}</small></summary>${doc?'<p>'+note(doc)+'</p>':''}<dl>${rows.join('')}</dl></details>`
  })
  const body = `<h1>Standard library</h1><p>Signatures and notes from the qq source. Use <code>qq api std/bytes std/json</code> for short public API cards or <code>qq std bytes json</code> for full module docs.</p>
<label class="lookup">Find a module or function<input id="filter" type="search" placeholder="html, split_once, Reader.take…" autocapitalize="off" autocomplete="off" spellcheck="false"></label>
<div id="matches" role="status"></div><div id="modules">${sections.join('')}</div><script src="library.js"></script>`
  return {slug:'library', title:'Standard library', body, toc:[]}
}
module.exports = {library}
