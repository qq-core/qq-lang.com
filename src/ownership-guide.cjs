const highlight = require('./highlight.js')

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

function ownershipGuide(heading,book) {
  const links = topics.map(([id,title])=>`<a href="#${id}">${title}</a>`).join('')
  const title = i => `<h3 id="${topics[i][0]}">${topics[i][1]}</h3>`
  const listing = key => '<pre><code>'+highlight(samples[key])+'</code></pre>'
  const readMore = book ? '<p>Continue with <a href="book.html">The qq Book</a>.</p>' : ''
  return `<section aria-labelledby="ownership-and-effects">${heading}
<p>Save each example as <code>example.qq</code> in turn. Run it with <code>qq run -t interp example.qq</code>.</p>
<nav class="actions" aria-label="Ownership and effects topics">${links}</nav>
${title(0)}
<p>A <code>str</code> view borrows the buffer's bytes. Finish reading it before appending to the buffer.</p>
${listing('borrowing')}
<p>This prints <code>Cocoa</code> and then <code>Cocoa!</code>. Move the append above <code>puts(view)</code> and <code>qq check</code> reports <code>E130</code>. Try the <a href="safety.html">ferry booking example</a> to see the same rule in the browser.</p>
${title(1)}
<p><code>show</code> takes a <code>str.Buf</code> by value. The call moves the buffer into <code>show</code>, which prints <code>Cocoa</code>.</p>
${listing('move')}
<p>You can’t use <code>name</code> again in <code>main</code>. The buffer closes when <code>show</code> returns, which requires <code>alloc</code>. To lend the bytes to a function, take a <code>str</code> parameter.</p>
${title(2)}
<p>Split a local array of integers at one unchanged <code>uint</code> bound. Pass the adjacent slices in one direct call. Here <code>paint</code> writes through both slices and keeps neither.</p>
${listing('disjoint')}
<p>The program prints <code>13</code>. Pass <code>cells[..split]</code> twice and <code>qq check</code> reports <code>E132</code> because the writes overlap.</p>
${title(3)}
<p><code>print_first</code> declares <code>io</code> because it writes to the terminal. <code>main</code> declares <code>io</code> to call it.</p>
${listing('effects')}
<p>This prints <code>42</code>. Remove <code>uses io</code> from <code>main</code> and <code>qq check</code> reports <code>E105</code>.</p>
<p>The slice access is bounds-checked. Indexing a raw pointer or doing pointer arithmetic needs <code>mem</code> or a <code>trust</code> block. Inside the block, you take responsibility for those memory operations. The compiler still checks other effects. See the <a href="reference.html#trusted-base--threat-model">trust boundaries</a> in the language reference.</p>
${title(4)}
<p><a href="library.html#par.go"><code>par.go</code></a> takes ownership of the buffer even if the thread fails to start. <code>?</code> passes back that error. On success, <code>join()</code> waits for the result and the program prints <code>5</code>.</p>
${listing('concurrency')}
<p>A <code>Send</code> value can move to another thread. A <code>Sync</code> value can be shared across threads through a read-only reference. Use <a href="library.html#par.shared"><code>par.shared</code></a> for shared reads of a value that is both <code>Send</code> and <code>Sync</code>. Use <a href="library.html#par.shared_lock"><code>par.shared_lock</code></a> to share a value under a lock. The browser playground is single-threaded.</p>
${readMore}</section>`
}

module.exports = {ownershipGuide,samples}
