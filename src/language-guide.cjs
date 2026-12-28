const highlight = require('./highlight.js')

function chapterLink(book,name,label,section) {
  const chapter = book?.byFile.get('docs/book/'+name+'.md')
  if (!chapter) return label
  const fragment = section && chapter.toc?.some(({id})=>id===section) ? '#'+section : ''
  return `<a href="${chapter.slug}.html${fragment}">${label}</a>`
}

function listing(number,source,caption) {
  return `<figure><pre><code>${highlight(source)}</code></pre>
<figcaption>Listing ${number}. ${caption}</figcaption></figure>`
}

function table(caption,left,right,rows) {
  return `<table><caption>${caption}</caption>
<thead><tr><th scope="col">${left}</th><th scope="col">${right}</th></tr></thead>
<tbody>${rows.map(([a,b])=>`<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody></table>`
}

function exercise(id,{question,source,error,why,repair},file='example.qq') {
  return `<div class="folds"><details id="${id}"><summary>${question}</summary>
<p>Try this version with <code>qq check ${file}</code>.</p>
<pre><code>${highlight(source)}</code></pre>
<p>The compiler stops here.<br><code>${error}</code></p>
<p>${why}</p>
<p>Save the repaired program as <code>${file}</code> and run <code>qq run -t interp ${file}</code>.</p>
<pre><code>${highlight(repair)}</code></pre></details></div>`
}

const examples = {
  parser: `struct Sample: key str,ms uint

parse(line str) Sample!badline|badint:
 pair=str.split_once(line,"=") else badline
 key,raw=pair
 ms=str.parse_u64(raw)?
 .{=key ms}

test "parse a sample":
 s=parse("db=17")?
 assert(s.key=="db"&&s.ms==17)

main() uses io alloc:
 s=parse("db=17") !_: return
 puts(f"{s.key} took {s.ms}ms")`,
  missing: `test "missing separator":
 _=parse("bad") catch { badline: return }?
 assert(false)`,
  size: `struct Size: w,h uint

area(s Size) uint: s.w*s.h

main() uses io:
 width ?uint=none
 w=width ?? 4
 print_u(area(.{w=w h=3}))`,
  slow: `main() uses io:
 times uint[3]=[17,20,25]
 slow=0
 for ms in times:
  if ms>=20: slow+=1
 print_u(slow)`
}

const sizeBroken = examples.size.replace(' print_u(area(.{w=w h=3}))',' rect=.{w=w h=3}\n print_u(area(rect))')
const sizeChange = {
  id:'size-without-type',
  question:'What if you give the rectangle a name before calling area?',
  source:sizeBroken,
  error:'error[E116]: struct literal requires a struct type',
  why:'The literal is now in its own assignment. The type of the <code>area</code> parameter applies only at the call. Add <code>Size</code> to the declaration of <code>rect</code> and you’ll see <code>12</code> again.',
  repair:sizeBroken.replace(' rect=.',' rect Size=.')
}

function syntaxGuide(book) {
  return `<h2 id="write-and-test-a-program">Write and test a program</h2>
<p>Suppose your log says <code>db=17</code>. Let’s split that line into a name and a time in milliseconds. Save this program as <code>sample.qq</code>.</p>
${listing(1,examples.parser,'Read one timing from a log')}
<p>First, check the program. Then run its test and the program itself.</p>
<pre><code>qq check sample.qq
qq test -t interp sample.qq
qq run -t interp sample.qq</code></pre>
<p>The test passes and the program prints <code>db took 17ms</code>. Look at the two places where <code>parse</code> can stop early.</p>
${table('What happens inside parse','Input','Result',[
  ['<code>db=17</code>','<code>split_once</code> finds <code>=</code>. <code>parse_u64</code> reads <code>17</code>. You get a <code>Sample</code>.'],
  ['<code>bad</code>','There’s no <code>=</code>. The <code>else badline</code> branch reports <code>badline</code>.'],
  ['<code>db=slow</code>','The split succeeds. <code>?</code> passes the <code>badint</code> error back to the caller.']
])}
<h3 id="test-an-error">Test an error</h3>
<p>How do you know the parser rejects a line for the right reason? Add this test to <code>sample.qq</code>.</p>
${listing(2,examples.missing,'Check that a missing separator gives you badline')}
<p>Run <code>qq test -t interp sample.qq</code> again. Both tests pass. The second test returns as soon as it catches <code>badline</code>. Any other error fails the test. A successful parse reaches <code>assert(false)</code>.</p>
<p>Try <code>"db=slow"</code> in the second test. You’ll see <code>badint</code> in the failure. Put <code>"bad"</code> back before you carry on. See how <a href="reference.html#statements--expressions">control flow</a> works with ${chapterLink(book,'optionals-and-errors','optionals and errors')}.</p>
<h2 id="names-and-types">Names and types</h2>
<p>In Listing 1, <code>Sample</code> has two fields of different types. The name <code>key</code> is a <code>str</code> and the time <code>ms</code> is a <code>uint</code>. Let’s group two fields of the same type in a <code>Size</code>. Save this example as <code>size.qq</code>.</p>
${listing(3,examples.size,'Use a default width when you have no measurement')}
<p>Run <code>qq run -t interp size.qq</code>. You get <code>12</code>. Since <code>width</code> holds <code>none</code>, <code>??</code> gives <code>w</code> the value <code>4</code>. The literal <code>.{w=w h=3}</code> sets the width field to that value and the height field to <code>3</code>. qq knows the literal’s type because <code>area</code> takes a <code>Size</code>.</p>
${table('Read a declaration','Spelling','Meaning',[
  ['<code>w,h uint</code>','Write <code>uint</code> once for both unsigned 64-bit fields.'],
  ['<code>width ?uint</code>','The width can hold an unsigned number or <code>none</code>.'],
  ['<code>area(s Size) uint</code>','The function takes a <code>Size</code> by value and returns a <code>uint</code>.']
])}
<p>Try replacing <code>none</code> with <code>0</code> and run the program again. It prints <code>0</code>. The default applies only to <code>none</code>. Restore <code>none</code> before you try the next change.</p>
${exercise(sizeChange.id,sizeChange,'size.qq')}
<p>Use <code>pkg</code> to keep a declaration within its package. A name starting with <code>_</code> stays in its file. See the reference for <a href="reference.html#declarations">declarations</a> and <a href="reference.html#types">types</a>.</p>
<h2 id="expressions-and-control-flow">Expressions and control flow</h2>
<p>Now let’s count the times that took at least 20 milliseconds. Does a time of exactly 20 count? Save this as <code>times.qq</code>.</p>
${listing(4,examples.slow,'Count readings at or above the limit')}
<p>Run <code>qq run -t interp times.qq</code>. The loop visits all three elements of the fixed array. It adds one for <code>20</code> and one for <code>25</code>, so you see <code>2</code>. Change <code>&gt;=</code> to <code>&gt;</code> and run it again. Only <code>25</code> counts.</p>
<p>Indent a block by one space after <code>:</code>. You can also put a single statement on the same line, as we did with <code>if</code>. For a range, <code>for i..n</code> stops before <code>n</code> and <code>for i..=n</code> includes it.</p>`
}

function toolsGuide() {
  return `<h2 id="standard-library">Standard library</h2>
<p>Go back to the log parser. Where does <code>key</code> get its bytes? Open <a href="library.html#str.split_once"><code>str.split_once</code></a> or run <code>qq doc std/str.split_once</code>. Both halves of the pair borrow from the line you passed in.</p>
${table('Read data without losing your place','Task','Function',[
  ['Read one line','<a href="library.html#bufio.Reader.read_line"><code>Reader.read_line</code></a> gives you an owned buffer or <code>none</code> at the end of the input.'],
  ['Read a fixed number of bytes','<a href="library.html#bytes.Reader.take_str"><code>Reader.take_str</code></a> returns a view. Try the <a href="docs.html#changes">packet reader</a>.'],
  ['Read a number','<a href="library.html#str.parse_u64"><code>str.parse_u64</code></a> reports <code>badint</code> if the text isn’t an unsigned integer.']
])}
<p>When you don’t know the name of a function, <a href="docs.html#lookup">start with a search by task</a>.</p>
<h2 id="projects-and-dependencies">Projects and dependencies</h2>
<p>When you’re ready for a second file, run <code>qq init demo</code>. Open <code>demo/qq.toml</code> to see which file starts the program. Run <code>qq test</code> from the <code>demo</code> directory.</p>
<p>To reuse the parser, <a href="packages.html#library">make a library</a> and <a href="packages.html#import">import it from your app</a>. Before you add a dependency, <a href="packages.html#permissions">review its permissions</a>. Commit <code>qq.toml</code> and <code>qq.lock</code> together so you can <a href="packages.html#sync">reproduce the build</a>.</p>
<h2 id="find-code-and-check-changes">Find code and check changes</h2>
<p>Return to the folder with <code>sample.qq</code>. Suppose you want to change <code>parse</code>. Start by finding its callers.</p>
${table('Check a change to the parser','What you want to know','Command',[
  ['Where is the function used?','<code>qq refs parse sample.qq</code>'],
  ['Which input does the result borrow from?','<code>qq ownership parse --json sample.qq</code>'],
  ['Does the missing separator test still pass?','<code>qq test -t interp -k "missing separator" sample.qq</code>'],
  ['What does a borrow error mean?','<code>qq explain E130</code>']
])}
<p>Run all the tests again with <code>qq test -t interp sample.qq</code>. Use <code>qq help test</code> for the other options.</p>`
}

module.exports = {chapterLink,listing,table,exercise,examples,sizeChange,syntaxGuide,toolsGuide}
