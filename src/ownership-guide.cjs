const highlight = require('./highlight.js')
const {chapterLink,listing,table} = require('./language-guide.cjs')

const samples = {
  borrowing: `import std/str

main() uses alloc io:
 buf=str.buf_from("Cocoa")
 view str=buf
 puts(view)
 buf.push("!")
 puts(buf)`,
  move: `import std/str

show(name str.Buf) uses alloc io:
 puts(name)

main() uses alloc io:
 name=str.buf_from("Cocoa")
 show(name)`,
  disjoint: `paint(left,right []uint):
 left[0]=6
 right[0]=7

main() uses io:
 cells uint[2]=[0,0]
 split uint=1
 paint(cells[..split],cells[split..])
 print_u(cells[0]+cells[1])`,
  effects: `print_first(values const []uint) uses io:
 if values.len>0: print_u(values[0])

main() uses io:
 values uint[1]=[42]
 print_first(values)`,
  concurrency: `import std/par
import std/str

length(name str.Buf) uint uses alloc: name.as_str().len

main()!thread uses alloc io sync:
 name=str.buf_from("Cocoa")
 worker=par.go(length,name)?
 print_u(worker.join())`
}

const topics = [
  ['views-and-borrowing','Views and borrowing'],
  ['move-and-cleanup','Move and cleanup'],
  ['disjoint-writes','Disjoint writes'],
  ['effects-and-trust','Effects and trust'],
  ['concurrency-and-send-sync','Concurrency and Send/Sync'],
]

const changes = {
  'live-view': {
    question:'What if you change the buffer first?',
    source:samples.borrowing.replace(' puts(view)\n buf.push("!")',' buf.push("!")\n puts(view)'),
    error:"error[E130]: use of 'view' invalidated by mutation of 'buf'",
    fix:'Appending can move the bytes that <code>view</code> refers to. Put <code>puts(view)</code> before <code>buf.push("!")</code> so you finish reading the view first.'
  },
  'moved-buffer': {
    question:'Can you still print the name in main?',
    source:samples.move+'\n puts(name)',
    error:"error[E123]: use of moved owning value 'name'",
    fix:'The call handed the buffer to <code>show</code>. To keep it in <code>main</code>, change the first line of the function to <code>show(name str) uses io:</code>. Now the function borrows the bytes and you see <code>Cocoa</code> twice.'
  },
  'overlapping-slices': {
    question:'What if both arguments start at the first cell?',
    source:samples.disjoint.replace('cells[split..]','cells[..split]'),
    error:"error[E132]: cannot borrow 'cells' as mutable while also borrowed in the same call",
    fix:'Both arguments let <code>paint</code> change the same cell. Pass <code>cells[split..]</code> as the second argument. It starts where the first slice ends.'
  },
  'missing-effect': {
    question:'Can you leave uses io off main?',
    source:samples.effects.replace('main() uses io:','main():'),
    error:"error[E105]: function 'main' performs undeclared effect(s): io",
    fix:'Even though <code>main</code> never prints a number itself, it calls a function that does. Restore <code>main() uses io:</code> and run it again.'
  },
  'sent-view': {
    question:'Can you send a view and join immediately?',
    source:samples.concurrency.replace('length(name str.Buf) uint uses alloc: name.as_str().len','length(name str) uint: name.len')
      .replace('par.go(length,name)','par.go(length,name.as_str())'),
    error:"error[E134]: 'par.go' requires a Send type argument, got 'str'",
    fix:'The view still refers to the buffer in <code>main</code>, even if you join the worker straight away. Restore the <code>length</code> function from Listing 9 and pass <code>name</code> to <code>par.go</code>. The worker then owns the buffer.'
  }
}

function tryChange(id) {
  const {question,source,error,fix} = changes[id]
  return `<div class="folds"><details id="${id}"><summary>${question}</summary>
<p>Try this version with <code>qq check example.qq</code>.</p>
<pre><code>${highlight(source)}</code></pre>
<p>The compiler stops here.<br><code>${error}</code></p>
<p>${fix}</p></details></div>`
}

function ownershipGuide(book) {
  const links = topics.map(([id,title])=>`<a href="#${id}">${title}</a>`).join('')
  const title = i => `<h3 id="${topics[i][0]}">${topics[i][1]}</h3>`
  const readMore = book ? ' Follow a ticket through <a href="book.html">The qq Book</a>.' : ''
  return `<section aria-labelledby="ownership-and-effects"><h2 id="ownership-and-effects">Ownership and effects</h2>
<p>Let’s print a passenger’s name and then change it. Who owns the bytes? Save each example in turn as <code>example.qq</code> and run <code>qq run -t interp example.qq</code>.</p>
<nav class="actions" aria-label="Ownership and effects topics">${links}</nav>
${title(0)}
<p>Start with one buffer. The line <code>view str=buf</code> ${chapterLink(book,'borrowing-and-views','borrows its bytes')}. You can read the name without making a copy.</p>
${listing(5,samples.borrowing,'Read a name before you change it')}
<p>You see <code>Cocoa</code> and then <code>Cocoa!</code>. Notice where you last use <code>view</code>. After that line you can change the buffer. Try the <a href="safety.html">ferry booking example</a> in your browser.</p>
${tryChange('live-view')}
${title(1)}
<p>Now let’s give the buffer to a function. The parameter type is <code>str.Buf</code>, so calling <code>show</code> moves the buffer into the function.</p>
${listing(6,samples.move,'Hand the buffer to the printer')}
<p>You see <code>Cocoa</code>. The buffer ${chapterLink(book,'ownership-and-cleanup','closes when <code>show</code> returns')}. That cleanup is why <code>show</code> declares <code>alloc</code>.</p>
${tryChange('moved-buffer')}
${title(2)}
<p>Suppose you want to update two cells in one call. Split the array at the same <code>uint</code> index for both arguments. The function can write through each slice and keeps neither.</p>
${listing(7,samples.disjoint,'Write to adjacent slices of one array')}
<p>The two slices each have a first element. <code>left[0]</code> is the first cell and <code>right[0]</code> is the second. You get <code>6 + 7</code>, so the program prints <code>13</code>.</p>
${tryChange('overlapping-slices')}
${title(3)}
<p>An effect tells you what a function can do. In the next example, <code>print_first</code> declares <code>io</code> because it writes to the terminal.</p>
${listing(8,samples.effects,'Follow an effect through a call')}
<p>You see <code>42</code>. Notice that <code>main</code> declares <code>io</code> too.</p>
${tryChange('missing-effect')}
<p>The slice carries its length, so qq can check the index. Indexing a raw pointer needs <code>mem</code> or a <code>trust</code> block. Inside that block, you ${chapterLink(book,'trust-and-auditing','take responsibility for the memory access')}. Other effects still count. See the <a href="reference.html#trusted-base--threat-model">trust boundaries</a> in the reference.</p>
${title(4)}
<p>Let’s give the name to a worker and get its length back. Use the installed compiler for this example. The browser playground is single-threaded.</p>
${listing(9,samples.concurrency,'Move a name to a worker and wait for its length')}
<p><a href="library.html#par.go"><code>par.go</code></a> takes the buffer even if the worker fails to start. In that case, <code>?</code> returns the error. Otherwise <code>join()</code> waits for the worker and you see <code>5</code>, the number of bytes in the name.</p>
${tryChange('sent-view')}
${table('Rules for sharing work','What you want to do','What the worker needs',[
  ['Move a value','A <code>Send</code> value '+chapterLink(book,'concurrency-and-send-sync','can move to another thread')+'.'],
  ['Share read-only access','Use <a href="library.html#par.shared"><code>par.shared</code></a> for a value that is both <code>Send</code> and <code>Sync</code>. <code>Sync</code> means threads can share a read-only reference.'],
  ['Take turns making changes','Use <a href="library.html#par.shared_lock"><code>par.shared_lock</code></a> to update a shared value under a lock.']
])}
<p>When a function needs only the bytes, lend it a view. When it should take over cleanup, give it the buffer.${readMore}</p></section>`
}

module.exports = {ownershipGuide,samples,changes}
