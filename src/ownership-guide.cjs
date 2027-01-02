const highlight = require('./highlight.js')
const {table,exampleFile,listingCode} = require('./language-guide.cjs')

const samples = {
  borrowing: `main() uses alloc io:
 buf=str.buf_from("Cocoa")
 view str=buf
 puts(view)
 buf.push("!")
 puts(buf)`,
  move: `show(s str.Buf) uses alloc io:
 puts(s)

main() uses alloc io:
 name=str.buf_from("Cocoa")
 show(name)`,
  disjoint: `paint(left,right []uint):
 left[0]=6
 right[0]=7
main() uses io:
 cells uint[2]=[0,0]
 i uint=1
 paint(cells[..i],cells[i..])
 print_u(cells[0]+cells[1])`,
  effects: `log(n uint) uses io:
 print_u(n)

main() uses io:
 log(42)`,
  label: `iface Label: show() uses io
struct Seat: number uint
Seat.show() uses io:
 print_u(number)
log(x Label) uses io: x.show()
main() uses io:
 seat=Seat{42}
 log(&seat)`,
  concurrency: `pkg length(name str.Buf) uint:
 name.len

main() uses alloc io sync:
 name=str.buf_from("Cocoa")
 worker=par.go(length,name)?
 print_u(worker.join())`,
  sharing: `_len(n par.Shared<Buf>) uint:
 n.as_ref().len
main() uses alloc io sync:
 buf=str.buf_from("Cocoa")
 name=par.shared(buf)
 job=par.go(_len,name.clone())?
 puts(name.as_ref().as_str())
 print_u(job.join())`,
  boarding: `pkg inc(c par.SharedLock<int>):
 c.mutate(|n| { *n+=1 })
main() uses alloc io sync:
 c=par.shared_lock<int>(0)
 g=par.scope()
 for _..2: g.go(inc,c.clone())?
 g.wait()
 print_i(c.get())`,
  wake: `pkg wake(w net.PollWaker) bool:
 w.wake()
main() uses alloc io net sync:
 p,w=net.poller_with_waker()?
 job=par.go(wake,w)?
 ok=job.join()
 print_u(p.wait(1000)?)
 if ok&&p.woken(): puts("wake")`
}

const topics = [
  ['views-and-borrowing','Views and borrowing'],
  ['move-and-cleanup','Move and cleanup'],
  ['disjoint-writes','Disjoint writes'],
  ['effects-and-trust','Effects and trust'],
  ['interfaces','Interfaces'],
  ['concurrency-and-send-sync','Concurrency and Send/Sync'],
  ['share-a-name','Share a name with a worker'],
  ['count-passengers','Count passengers with two workers'],
  ['wake-a-poller','Wake a poller'],
]

const lastPassenger = ` g.go(inc,c.clone())?
 g.wait()
 print_i(c.get())`

const borrowedField = `main() uses alloc io:
 line=str.buf_from("db=17")
 s=parse(line)?
 puts(s.key)
 line.push("0")
 print_u(s.ms)
 puts(line)`
const returningView = `passenger() str uses alloc:
 name=str.buf_from("Cocoa")
 name.as_str()

main() uses alloc io:
 puts(passenger())`
const returningBuffer = `passenger() str.Buf uses alloc:
 str.buf_from("Cocoa")

main() uses alloc io:
 name=passenger()
 puts(name.as_str())`
const movedBuffer = samples.move+'\n puts(name)'
const keptBuffer = samples.move.replace(' name=', ' use name=')
const borrowName = source => source.replace('show(s str.Buf) uses alloc io:', 'show(s str) uses io:')
const invalidatedView = "error[E130]: use of 'view' invalidated by mutation of 'buf'"
const deferred = samples.borrowing.replace(' puts(view)',' defer puts(view)').replace(' puts(buf)',' puts("ready")')
const packagePrinter = 'pkg '+samples.effects.replace(' uses io:',':')
const changes = {
  'live-view': {
    question:'What if you change the buffer first?',
    source:samples.borrowing.replace(' puts(view)\n buf.push("!")',' buf.push("!")\n puts(view)'),
    error:invalidatedView,
    why:'Appending can move the bytes that <code>view</code> refers to. Put <code>puts(view)</code> before <code>buf.push("!")</code> so you finish reading the view first.',
    repair:samples.borrowing
  },
  'deferred-view': {
    question:'When does defer read the name?',
    source:deferred,
    error:invalidatedView,
    why:'You wrote <code>defer puts(view)</code> before <code>push</code>. The call runs when you leave the scope. By then <code>push</code> has invalidated the view. To print the final name, take the view inside the deferred call. You’ll see <code>ready</code> and then <code>Cocoa!</code>.',
    repair:deferred.replace(' view str=buf\n','').replace('puts(view)','puts(buf.as_str())')
  },
  'returned-view': {
    question:'Can you return a view of a buffer you just made?',
    source:returningView,
    error:"error[E122]: returned value refers to local or temporary storage (return str.Buf and take the view in the caller)",
    why:'The buffer is local to <code>passenger</code>. When the function returns, its storage is freed. Return the <code>str.Buf</code> to pass ownership to <code>main</code>. Now <code>main</code> can print the name before it frees the buffer.',
    repair:returningBuffer
  },
  'moved-buffer': {
    question:'Can you still print the name in main?',
    source:movedBuffer,
    error:"error[E123]: use of moved owning value 'name'",
    why:'Change the parameter to <code>str</code> so <code>show</code> borrows the bytes. Now <code>main</code> prints the name a second time and frees the buffer. You can drop <code>alloc</code> from <code>show</code>.',
    repair:borrowName(movedBuffer)
  },
  'keep-the-buffer': {
    question:'What does use change?',
    source:keptBuffer,
    error:"error[E123]: cannot move 'name' from a 'use' binding (bind without 'use' to transfer ownership)",
    why:'With <code>use</code>, you ask qq to close the buffer when <code>main</code> ends. You can’t move it into <code>show</code> or close it yourself. Let <code>show</code> borrow the name as a <code>str</code>. It prints <code>Cocoa</code> and leaves cleanup to <code>main</code>.',
    repair:borrowName(keptBuffer)
  },
  'overlapping-slices': {
    question:'What if both arguments start at the first cell?',
    source:samples.disjoint.replace('cells[i..]','cells[..i]'),
    error:"error[E132]: cannot borrow 'cells' as mutable while also borrowed in the same call",
    why:'Both arguments let <code>paint</code> change the same cell. Pass <code>cells[i..]</code> as the second argument. It starts where the first slice ends.',
    repair:samples.disjoint
  },
  'missing-effect': {
    question:'Can you leave uses io off main?',
    source:packagePrinter.replace('main() uses io:','main():'),
    error:"error[E105]: function 'main' performs undeclared effect(s): io",
    why:'The call to <code>print_u</code> still needs <code>io</code>. qq infers this effect for <code>log</code>. As a public function, <code>main</code> must declare it. Put <code>uses io</code> back on <code>main</code>.',
    repair:packagePrinter
  },
  'interface-effect': {
    question:'Can you leave uses io off the interface?',
    source:samples.label.replace('show() uses io','show()'),
    error:"error[E116]: method 'Seat.show' performs effect(s) 'io' not declared on 'Label'",
    why:'The call to <code>print_u</code> needs <code>io</code>. Without <code>uses io</code> on the first line, <code>Label</code> promises that <code>show</code> won’t do I/O. qq checks that promise when you pass <code>&amp;seat</code>. Put <code>uses io</code> back on the interface method.',
    repair:samples.label
  },
  'sent-view': {
    question:'Can you send a view and join immediately?',
    source:samples.concurrency.replace('name str.Buf','name str')
      .replace(' worker=par.go(length,name)', ' view str=name\n worker=par.go(length,view)'),
    error:"error[E134]: 'par.go' requires a Send type argument, got 'str'",
    why:'Even if you join right away, <code>view</code> borrows the bytes from <code>main</code>. Move the buffer to the worker. Change the parameter to <code>str.Buf</code>, remove <code>view str=name</code> and pass <code>name</code> to <code>par.go</code>.',
    repair:samples.concurrency
  },
  'worker-result': {
    question:'Can a worker send a name back as a view?',
    source:`pkg name(id uint) str:
 if id==7: "Cocoa" else: "Jo"

main() uses alloc io sync:
 worker=par.go(name,7)?
 puts(worker.join())`,
    error:"error[E134]: 'Future<str>' requires a Send result type",
    why:'This time the argument is a <code>uint</code>. The compiler checks the result too. Even when both names are literals, the result type is <code>str</code>. A view isn’t <code>Send</code>. Return a <code>str.Buf</code> so <code>main</code> takes ownership when it calls <code>join</code>. You’ll see <code>Cocoa</code>.',
    repair:`pkg name(id uint) str.Buf:
 if id==7:
  return str.buf_from("Cocoa")
 str.buf_from("Jo")

main() uses alloc io sync:
 worker=par.go(name,7)?
 puts(worker.join())`
  }
}

const splitFigure = `<figure class="slice-split">
<svg viewBox="0 0 264 100" role="img" aria-labelledby="slice-title slice-desc">
  <title id="slice-title">Split an array of two cells</title>
  <desc id="slice-desc">The left slice contains cell zero. The right slice starts at index i and contains cell one.</desc>
  <g stroke="currentColor">
    <path d="M8 34h248v40H8z" fill="var(--tint)"/>
    <path d="M132 26v48" fill="none"/>
  </g>
  <g fill="currentColor" text-anchor="middle" font-family="monospace" font-size="14">
    <text x="132" y="20">i = 1</text>
    <text x="70" y="59">cells[0]</text>
    <text x="194" y="59">cells[1]</text>
    <text x="70" y="94">cells[..i]</text>
    <text x="194" y="94">cells[i..]</text>
  </g>
</svg>
<figcaption>The left slice stops before cell 1. The right slice starts at cell 1.</figcaption>
</figure>`

const delayTest = `import std/mock
import std/time

test "after 20 ms":
 use c=mock.clock_guard(980)
 time.sleep_ms(20)
 now=time.unix_ms()?
 assert(now==1000)`

function testDelay() {
  return `
<div class="folds"><details><summary id="test-a-delay">Can a test sleep without waiting?</summary>
<p>Save this as <code>delay.qq</code>. <a href="library.html#mock.clock_guard"><code>mock.clock_guard</code></a> starts this test thread’s clock at 980 ms after the Unix epoch.</p>
${listingCode(delayTest)}
<p>Run <code>qq test -t interp delay.qq</code>. The test passes. <code>sleep_ms(20)</code> advances the clock to 1000 without making the thread wait.</p>
<p>Because you wrote <code>use</code>, qq calls <code>c.close()</code> when the test returns. That restores the previous clock.</p>
<p>Change <code>sleep_ms(20)</code> to <code>sleep_ms(19)</code> and run the test again. The clock reads 999, so the assertion on line 8 fails.</p>
</details></div>`
}

function ownershipGuide({listing,exercise},hasClock) {
  const program = (source,caption) => listing(source,`${caption}<br><code>qq run -t interp ${exampleFile}</code>`)
  const tryChange = id => exercise(id,changes[id])
  const links = topics.map(([id,title])=>`<a href="#${id}">${title}</a>`).join('')
  const title = i => `<h3 id="${topics[i][0]}">${topics[i][1]}</h3>`
  return `<section aria-labelledby="ownership-and-effects"><h2 id="ownership-and-effects">Ownership and effects</h2>
<aside class="ownership" aria-label="Who owns the name?">
<p>Suppose you want to print a passenger’s name. Borrow a view of the bytes. You don’t need to copy them or write lifetime annotations. You can return the view only if qq can tell the bytes will stay alive. If you made the buffer inside the function, <a href="#returned-view">return the buffer</a> instead.</p>
<p>qq frees the buffers you still own when you leave a scope. To <a href="#concurrency-and-send-sync">hand the name to a worker</a>, move the buffer. The argument and the result both need to be <code>Send</code>. A <a href="#sent-view">view of the name</a> isn’t. For <a href="library.html#async">async I/O</a>, you write the task’s <code>poll</code> method.</p>
</aside>
<p>Save each example in turn as <code>${exampleFile}</code>.</p>
<nav class="actions" aria-label="Ownership and effects topics">${links}</nav>
${title(0)}
<p><code>buf</code> owns the bytes in <code>Cocoa</code>. In <code>view str=buf</code>, the type <code>str</code> tells qq to borrow those bytes without copying them.</p>
${program(samples.borrowing,'Read a name before you change it')}
<p>You see <code>Cocoa</code> and then <code>Cocoa!</code>. Once you finish reading <code>view</code>, you can change the buffer. With <code>defer puts(view)</code>, the last read happens when you leave the scope. Try the <a href="safety.html">ferry booking example</a> in your browser.</p>
<p>Leave out the type. Change the line to <code>view=buf</code> and run <code>qq check ${exampleFile}</code>. Now qq infers <code>str.Buf</code> and moves the buffer into <code>view</code>. That’s why you get <code>E123</code> at <code>buf.push("!")</code>. Try <code>view=buf.as_str()</code> to borrow the bytes again.</p>
${tryChange('live-view')}
${tryChange('deferred-view')}
<p>A function can return a view when the caller keeps the bytes alive. The <a href="#read-a-log">log parser</a> does this with the <code>key</code> field of a <code>Sample</code>.</p>
<div class="folds"><details><summary id="borrowed-field">Which field still needs the original line?</summary>
<p>Copy the first listing in <a href="#read-a-log">Read a line from a log</a> into <code>fields.qq</code>. Add this <code>main</code> below <code>parse</code>.</p>
<pre><code>${highlight(borrowedField)}</code></pre>
<p>Run <code>qq run -t interp fields.qq</code>. You see <code>db</code>, <code>17</code> and <code>db=170</code>. Why is the time still <code>17</code>? <code>parse</code> already turned the digits into a number. Reading <code>s.ms</code> doesn’t touch the line.</p>
<p>Move <code>puts(s.key)</code> just below <code>line.push("0")</code>. Run <code>qq check fields.qq</code>. You get <code>E130</code>. The key borrows the first two bytes of the line. Appending even one byte can move the whole buffer.</p>
<p>Put <code>key=str.buf_from(s.key)</code> before the push and change <code>puts(s.key)</code> to <code>puts(key)</code>. Now <code>key</code> owns a copy of <code>db</code>. Run <code>qq run -t interp fields.qq</code> again. You see the same three lines.</p>
<p>Now replace <code>"db=17"</code> with <code>"bad"</code> and run it again. You get <code>badline</code>. Try <code>"db=slow"</code> and you get <code>badint</code>. In both cases, <code>?</code> returns the error from <code>main</code> before you copy the key or print a line.</p>
</details></div>
${tryChange('returned-view')}
${title(1)}
<p>Now let’s give the buffer to a function. The parameter type is <code>str.Buf</code>, so calling <code>show</code> moves the buffer into the function.</p>
${program(samples.move,'Hand the buffer to the printer')}
<p>It prints <code>Cocoa</code>. When <code>show</code> returns, qq frees the buffer. That cleanup is why <code>show</code> declares <code>alloc</code>.</p>
<div class="folds"><details><summary id="cleanup-effect"><span>Which call needs <code>alloc</code>?</span></summary>
<p>In <a href="#move-and-cleanup">the program above</a>, remove <code>alloc</code> from <code>show</code>. Leave <code>main</code> as it is. Save <code>${exampleFile}</code> and preview a fix.</p>
<pre>qq check --fix --dry-run ${exampleFile}</pre>
<p>Inside <code>show</code> you wrote just <code>puts(s)</code>. Read the note under <code>E105</code>. It points to <code>str.Buf.close</code>, the call qq makes to free the buffer.</p>
<p><code>--dry-run</code> leaves your file unchanged. Try the suggested fix. Change <code>uses io</code> to <code>uses io alloc</code> in <code>show</code> and run <code>qq check ${exampleFile}</code>.</p>
</details></div>
${tryChange('moved-buffer')}
${tryChange('keep-the-buffer')}${hasClock ? testDelay() : ''}
<p><strong>Rule.</strong> Lend a view when a function only needs to read the bytes. Move the buffer when the function should take over cleanup.</p>
${title(2)}
<p>Suppose you want to update two cells in one call. Split the array at the same index <code>i</code> for both arguments. The first slice ends just before that index. The second starts there.</p>
${program(samples.disjoint,'Write to adjacent slices of one array')}
${splitFigure}
<p>With <code>i uint=1</code>, each slice has one cell. <code>left[0]</code> is the first cell and <code>right[0]</code> is the second. The program prints <code>13</code>.</p>
<p>Try <code>i uint=0</code>. The slices still don’t overlap, so <code>qq check ${exampleFile}</code> accepts the call. Run it and you get a bounds error at <code>left[0]</code>. The left slice is empty. With <code>i uint=2</code>, it’s the right slice that’s empty.</p>
<p>To call <code>paint</code>, you need a cell on each side. Put <code>if i&gt;0 &amp;&amp; i&lt;cells.len:</code> above the call and indent it one more space. Now you get <code>0</code> at either end and <code>13</code> in the middle.</p>
${tryChange('overlapping-slices')}
${title(3)}
<p>An effect tells you what a function can do. In the next example, <code>log</code> declares <code>io</code> because it writes to the terminal.</p>
${program(samples.effects,'Follow an effect through a call')}
<p>You see <code>42</code>. Calling <code>log</code> brings its <code>io</code> effect into <code>main</code>.</p>
<p>Remove <code>uses io</code> from the first line. Save the file and run <code>qq check ${exampleFile}</code>. You get <code>E105</code> because <code>log</code> is public.</p>
<p>Now put <code>pkg</code> before <code>log</code> on that line. Run <code>qq run -t interp ${exampleFile}</code>. You see <code>42</code> again. qq infers effects for <a href="#modules"><code>pkg</code> and file-private functions</a>.</p>
${tryChange('missing-effect')}
<p>Each <a href="#disjoint-writes">slice</a> carries its length, so qq can check the index. Indexing a raw pointer needs <code>mem</code> or a <code>trust</code> block. Inside that block, you take responsibility for the memory access. Other effects still count. We’ll use a small <code>trust</code> block when we <a href="#calling-c">call C</a>. See the <a href="reference.html#trusted-base--threat-model">trust boundaries</a> in the reference.</p>
${title(4)}
<p>What if <code>log</code> could print a seat number or a passenger’s name? Give each type a <code>show</code> method. An <a href="reference.html#interfaces-and-contracts">interface</a> lists the methods a function needs. Use <code>iface</code> to define one.</p>
${program(samples.label,'Call a method through an interface')}
<p>You see <code>42</code>. When you pass <code>&amp;seat</code>, qq checks that <code>Seat.show</code> matches the method in <code>Label</code>. You don’t need to name <code>Label</code> when you define <code>Seat</code>. Here, <code>x.show()</code> calls <code>Seat.show</code>.</p>
<p>Try <code>log(seat)</code> and run <code>qq check ${exampleFile}</code>. You get <code>E116</code>. Pass a pointer to the seat with <code>&amp;seat</code>.</p>
${tryChange('interface-effect')}
${title(5)}
<p>Let’s give the name to a worker and get its length back. Use the installed compiler for these worker examples. The browser playground is single-threaded.</p>
${program(samples.concurrency,'Move a name to a worker and wait for its length')}
<p>Follow the values in both directions. <a href="library.html#par.go"><code>par.go</code></a> sends a <code>str.Buf</code> to <code>length</code>. The worker sends a <code>uint</code> back. Both types are <code>Send</code>, so both can cross a thread boundary.</p>
<p>Starting and joining the worker both need <code>sync</code>. If the worker fails to start, <code>par.go</code> still takes the buffer and <code>?</code> returns the error.</p>
<p><code>worker.join()</code> waits for <code>length</code> and returns its result. You see <code>5</code>, the number of bytes in <code>Cocoa</code>. Change <code>Cocoa</code> to <code>Zoë Green</code> and run it again. You get <code>10</code> because <code>ë</code> takes two bytes in UTF-8.</p>
<p>Does <code>main</code> get the name back? Add <code>puts(name)</code> after <code>print_u(worker.join())</code> and run <code>qq check ${exampleFile}</code>. You get <code>E123</code>. The buffer moved at <code>par.go</code>. Only the byte count came back. Remove the extra line.</p>
${tryChange('sent-view')}
${tryChange('worker-result')}
${title(6)}
<p>What if <code>main</code> needs to print the name while a worker counts its bytes? Give each thread a handle to the same buffer.</p>
${program(samples.sharing,'Read one name from two threads')}
<p>You see <code>Cocoa</code> and then <code>5</code>. Here, <code>Buf</code> is short for <code>str.Buf</code>. The leading <code>_</code> keeps <code>_len</code> private to this file.</p>
<p><a href="library.html#par.shared"><code>par.shared</code></a> takes the buffer. <a href="library.html#par.Shared.clone"><code>name.clone()</code></a> gives the worker a second handle. Both calls to <a href="library.html#par.Shared.as_ref"><code>as_ref()</code></a> borrow the same bytes. The last handle to close frees the buffer.</p>
<p>Replace <code>name.clone()</code> with <code>name</code> and run <code>qq check ${exampleFile}</code>. You get <code>E123</code> at <code>puts</code>. You moved the only handle to the worker. Put <code>.clone()</code> back so <code>main</code> keeps its handle.</p>
${table('Rules for sharing work','What you want to do','What the worker needs',[
  ['Move a value','A <code>Send</code> value can move to another thread.'],
  ['Share read-only access','The value needs both <code>Send</code> and <code>Sync</code>. <code>Sync</code> means threads can share a read-only reference.'],
  ['Take turns making changes','Use <a href="library.html#par.shared_lock"><code>par.shared_lock</code></a> to update a shared value under a lock.']
])}
${title(7)}
<p>Two passengers board a ferry, one at each door. Each worker adds one to the count in <code>c</code>. When can you print the total?</p>
${program(samples.boarding,'Wait for both doors to report')}
<p>You see <code>2</code>. The loop runs twice. Each call to <a href="library.html#par.Scope.go"><code>g.go</code></a> moves a handle to a worker. Both handles point to the same counter.</p>
<p>Why use <a href="library.html#par.SharedLock.mutate"><code>mutate</code></a>? It holds the lock while the worker reads and updates the count. With separate calls to <code>c.get()</code> and <code>c.set()</code>, both workers could read <code>0</code> and write <code>1</code>.</p>
<p><a href="library.html#par.Scope.wait"><code>g.wait()</code></a> waits for both workers. A <a href="library.html#par.Scope"><code>par.Scope</code></a> also joins its workers when you leave the scope. Here that’s after <code>print_i</code>, too late to be sure of the total.</p>
<div class="folds"><details><summary id="borrow-a-counter">Can a worker borrow the counter if you wait?</summary>
<p>Change the parameter type to <code>const *par.SharedLock&lt;int&gt;</code> and pass <code>&amp;c</code> in place of <code>c.clone()</code>. Run <code>qq check ${exampleFile}</code>. You get <code>E134</code>.</p>
<p>Even when you wait, the argument must be <code>Send</code>. Put the original type and <a href="library.html#par.SharedLock.clone"><code>c.clone()</code></a> back. Each worker now owns a handle again.</p>
</details>
<details><summary id="another-passenger">What if one more passenger arrives?</summary>
<p>Add these lines at the end of <code>main</code>.</p>
${listingCode(lastPassenger)}
<p>Run <code>qq run -t interp ${exampleFile}</code> again. You see <code>2</code> and then <code>3</code>. You can reuse the group after <code>wait()</code>.</p>
</details></div>
${title(8)}
<p>For tasks that wait on I/O, <a href="library.html#async"><code>std/async</code></a> calls a <code>poll</code> method you write. The method returns an <code>async.Step</code> to ask for another poll, wait for I/O or finish.</p>
<p>A worker wants to wake your server. What if the request arrives before the server starts waiting?</p>
<p><a href="library.html#net.poller_with_waker"><code>net.poller_with_waker()</code></a> gives you a poller and a wake handle. Keep the poller on the thread that created it. The handle is <code>Send</code>, so you can move it to the worker.</p>
${program(samples.wake,'Send a wake request before the wait')}
<p><code>join()</code> waits for the worker to finish. Then <a href="library.html#net.Poller.wait"><code>wait(1000)</code></a> gives the poller up to a second to pick up the <a href="library.html#net.PollWaker.wake">wake request</a>.</p>
<p>You registered no sockets, so the ready count is <code>0</code>. If the poller picked up the request, you also see <code>wake</code>. A single <code>wait(0)</code> can miss the request if it arrives late or the check is interrupted.</p>
<p>Try adding <code>print_u(p.wait(0)?)</code> just before <code>job=par.go(wake,w)?</code>. This check returns immediately, before the worker starts. You get an extra <code>0</code>.</p>
<p>Now remove <code>print_u(p.wait(1000)?)</code>. You see only <code>0</code>. Even after <code>join()</code>, <a href="library.html#net.Poller.woken"><code>woken()</code></a> still describes the check you made before the worker started.</p>
<p><strong>Rule.</strong> A wake request can end a wait early without adding to the ready count. Check <code>woken()</code> after each wait, even if a socket is ready.</p></section>`
}

module.exports = {ownershipGuide,samples,changes,borrowedField,delayTest,lastPassenger}
