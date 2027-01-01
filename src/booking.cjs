const sourceLines=require('./listing.js')
const book='main() uses io:\n  seat = "Cocoa"'
const view='  name = &seat'
const swap='  if arg(1) == "swap":\n    seat = "Pip"'
const ticket=(...steps)=>[book,...steps,'  puts(*name)'].join('\n')
const programs={
 keep:ticket(view),
 rejected:ticket(view,swap),
 moved:ticket(swap,view),
 early:ticket(view,swap,'    return puts(seat)'),
 continued:ticket(view,swap,'    puts(seat)')
}

const borrow='<code>&amp;seat</code>'
const fork='<svg viewBox="0 0 52 52"><path d="M0 26H9C30 26 21 8 42 8H52M9 26C30 26 21 44 42 44H52"/></svg>'
const step='<i></i>'
const read='<code class="use">*name</code>'
const paths=fork+'<span>Cocoa stays<span>Pip takes 1A</span></span>'
const merge=paths+fork+step
const diagrams={
 keep:'<code>"Cocoa"</code>'+step+borrow+step+read,
 rejected:borrow+merge+read,
 moved:merge+borrow+step+read,
 early:borrow+paths+`<div class="branches">${step}${read}${step}<code>return</code></div>`
}

function render({run,compiler,template,highlight}) {
  const assert = require('node:assert/strict')
  for (const [name,source] of Object.entries(programs)) {
    const line = {rejected:6,continued:7}[name]
    for (const arg of ['swap','keep']) {
      const result = run({compiler,source,arg})
      if (line) {
        assert(!result.ok && !result.stdout)
        assert(result.stderr.includes('main.qq:'+line+':9: error[E130]'),result.stderr)
      } else {
        assert(result.ok,result.stderr)
        assert.equal(result.stdout,name!=='keep' && arg==='swap'?'Pip\n':'Cocoa\n')
      }
    }
  }
  const paths = Object.entries(diagrams).map(([id,path])=>
    `<div class="flow" data-path="${id}" aria-hidden="true"${id==='keep'?'':' hidden'}>${path}</div>`).join('')
  return home => template('safety.html',{
    ...require('./icons.cjs'),diagrams:paths,guest:'Cocoa',
    source:sourceLines(highlight(programs.keep)),
    programs:JSON.stringify(programs).replaceAll('<','\\u003c'),
    tradeoffs:home?'':'<p>qq cleans up values you still own when you leave a scope. You can <a href="guide.html#views-and-borrowing">return a view</a> when qq can see that its storage will stay alive. <a href="guide.html#concurrency-and-send-sync">Scoped workers</a> still need <code>Send</code> inputs. For async I/O, you write the task’s <code>poll</code> method.</p>\n',
    heading:home?'h2':'h1',subheading:home?'h3':'h2',
    panel:home?'hidden role="tabpanel" aria-labelledby="tab-safe"':'aria-labelledby="memory"'
  })
}
module.exports = {render}
