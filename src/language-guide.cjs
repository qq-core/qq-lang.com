const highlight = require('./highlight.js')

const exampleFile = 'app.qq'
const shell = command=>`<code class="language-sh">${command}</code>`

// Keep the final newline when readers paste successive listings into one file.
const listingCode = source=>`<pre><code>${highlight(source)}</code>
</pre>`

function listings(html) {
  let number = 0
  const listing = (source,caption)=>`<figure class="listing">${listingCode(source)}
<figcaption>Listing ${++number}. ${caption}</figcaption></figure>`
  function exercise(id,{question,source,error,why,repair,file=exampleFile,target='interp'}) {
    const command = target==='native' ? shell : text=>`<code>${text}</code>`
    return `<div class="folds"><details class="exercise"><summary id="${id}">${question}</summary>
<p>Save this version as <code>${file}</code> and run ${command(`qq check ${file}`)}.</p>
<pre><code>${highlight(source)}</code></pre>
<p>The compiler reports this error.</p>
<p><code>${html(error)}</code></p>
<p>${why}</p>
<pre><code>${highlight(repair)}</code></pre>
<p>Save the fix and run ${command(`qq run -t ${target} ${file}`)}.</p></details></div>`
  }
  return {listing,exercise}
}

function table(caption,left,right,rows) {
  return `<table><caption>${caption}</caption>
<thead><tr><th scope="col">${left}</th><th scope="col">${right}</th></tr></thead>
<tbody>${rows.map(([a,b])=>`<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</tbody></table>`
}

const examples = {
  limit: `slow(ms uint) bool: ms>=20

test "at the limit":
 assert(slow(20))
 assert(!slow(19))

main() uses io:
 if slow(25): puts("slow")`,
  types: `struct Sample: key str,ms uint

main() uses io:
 s Sample=.{key="db" ms=17}
 puts(s.key)
 print_u(s.ms)`,
  pace: `enum Pace: fast slow
pace(ms uint) Pace:
 if ms>=20: .slow else: .fast

main() uses io:
 match pace(17):
  .fast: puts("fast")
  .slow: puts("slow")`,
  times: `const LIMIT uint=20

main() uses io:
 times uint[3]=[17,20,25]
 slow uint=0
 for ms in times:
  if ms>=LIMIT: slow+=1
 print_u(slow)`,
  index: `main() uses io:
 times uint[3]=[17,20,25]
 for i in 0..times.len:
  if times[i]>=20:
   print_u(i)
   break`,
  count: `count(slow Fn(uint) bool) uint:
 n=0
 for ms in [17,20,25]:
  if slow(ms): n+=1
 n
main() uses io:
 limit uint=20
 print_u(count(|ms| ms>=limit))`,
  fallback: `main() uses io:
 limit ?uint=none
 print_u(limit ?? 20)`,
  first: `const times uint[2]=[17,20]
first<T>(xs const []T) ?T:
 if xs.len>0: xs[0] else: none

main() uses io:
 names str[2]=["db","api"]
 print_u(first(times) ?? 0)
 puts(first(names) ?? "n/a")`,
  parser: `struct Sample: key str,ms uint
type Reason=badline|badint

parse(line str) Sample!Reason:
 pair=str.split_once(line,"=")
 key,raw=pair else badline
 ms=str.parse_u64(raw)?
 .{key=key ms=ms}`,
  read: `main() uses io:
 s=parse("db=17") catch:
  badline:
   return puts("missing =")
  badint:
   return puts("invalid time")
 print_u(s.ms)`,
  tests: `test "parse a sample":
 s=parse("db=17")?
 assert(s.key=="db"&&s.ms==17)

test "missing separator":
 _=parse("bad") !badline:
  return
 assert(false)`
}

const packageExample = {
  library: `kib(n uint) uint: n*1024

test "two kibibytes":
 assert(kib(2)==2048)`,
  app: `import units/lib

main() uses io: print_u(lib.kib(2))`,
  workspace: `[workspace]
members = ["demo", "units"]`,
  header: '#define PORT 8080',
  bridge: `#include "config.h"
int port(void) {
    return PORT;
}`,
  caller: `extern port() i32 uses mem

main() uses io:
 n=trust { port() }
 print_i(n)`,
  link: `[link]
c_sources = ["src/bridge.c"]
include_dirs = ["include"]`
}

const moduleFiles = {timing:'modules/timing.qq',main:'modules/main.qq',distance:'distance.qq',lines:'lines.qq'}
const lineSource = {text:'r=bufio.reader_str("a\\n\\nbc")',stdin:'r=bufio.reader_stdin()'}
const lineView = {setup:'scratch=str.buf_new()',read:'r.read_line_view(&scratch)'}
const absDeclaration = 'extern abs(n i32) i32 uses mem'
const modules = {
  timing: `struct Sample: key str,ms uint

slow(s Sample) bool: s.ms>=20`,
  main: `main() uses io:
 s=timing.Sample{
  key="db" ms=25
 }
 if timing.slow(s): puts(s.key)`,
  distance: `${absDeclaration}

main() uses io:
 delta=trust { abs(-17) }
 print_i(delta)`,
  lines: `import std/bufio
type ReadErr=read|toolong

main()!ReadErr uses alloc io:
 ${lineSource.text}
 while true:
  s=r.read_line()? else break
  print_u(s.len)`
}

const showTime = `show(raw str) uses io:
 ms=str.parse_u64(raw) catch:
  badint: return
 print_u(ms)

main() uses io:
 show("slow")
 show("17")`

const cCall = {file:moduleFiles.distance,target:'native',repair:modules.distance}
const challenges = {
  'size-without-type': {
    file:'types.qq',
    question:'Can you leave Sample out of the assignment?',
    source:examples.types.replace('s Sample=', 's='),
    error:'error[E116]: struct literal requires a struct type',
    why:'Several structs could have fields named <code>key</code> and <code>ms</code>. The literal <code>.{…}</code> needs an expected type. Put <code>Sample</code> after <code>s</code> to tell qq which struct to build.',
    repair:examples.types
  },
  'missing-arm': {
    file:'pace.qq',
    question:'Do we need the slow arm when we pass 17?',
    source:examples.pace.replace('\n  .slow: puts("slow")',''),
    error:"error[E116]: non-exhaustive match on enum 'Pace' (cover all variants or add '_')",
    why:'The compiler checks the type of <code>pace(17)</code>. It’s <code>Pace</code>, so the <code>match</code> has to cover both variants. Put the <code>.slow</code> arm back.',
    repair:examples.pace
  },
  'parse-a-number': {
    file:'parse-time.qq',
    question:'Can we use else with parse_u64?',
    source:showTime.replace('catch:\n  badint: return','else:\n  return'),
    error:"error[E116]: cannot use 'else' on a fallible expression (use '!_: ...' or 'catch { _: ... }' for errors, 'else' is for '?T' optionals)",
    why:'Look at the return types. <code>split_once</code> returns an optional, so <code>else</code> handles <code>none</code>. <code>parse_u64</code> returns <code>uint!badint</code>. Use <code>catch</code> to return from <code>show</code> on <code>badint</code>. The first call prints nothing. The second prints <code>17</code>.',
    repair:showTime
  },
  'external-call': {
    ...cCall,
    question:'What happens if you call abs without trust?',
    source:modules.distance.replace('trust { abs(-17) }','abs(-17)'),
    error:"error[E105]: function 'main' performs undeclared effect(s): mem",
    why:'The call to <code>abs</code> requires <code>mem</code>. We’ve checked the declaration and the argument, so we can put <code>trust</code> around just that call.'
  },
  'trusted-print': {
    ...cCall,
    question:'Do we still need io if we print inside trust?',
    source:`${absDeclaration}

main():
 trust { print_i(abs(-17)) }`,
    error:"error[E105]: function 'main' performs undeclared effect(s): io",
    why:'<code>trust</code> covers only <code>mem</code>. Even inside the block, <code>print_i</code> writes to standard output. Put <code>uses io</code> back on <code>main</code>. Keep just the call to <code>abs</code> inside <code>trust</code>. Run the <a href="#calling-c">C example</a> on x86-64 Linux with Clang installed and you’ll see <code>17</code>.'
  }
}

// Older compilers offer coverage only through the native driver.
function testCommands(help) {
  const doc = /(?:^|\s|\[)--doc(?=[\s\]]|$)/.test(help)
  if (!help.includes('--coverage')) return {doc}
  const interp = /^(?:--)?coverage\b.*\binterp\b/im.test(help)
  const target = interp ? ['-t','interp'] : []
  return {doc,coverage:{interp,args:['test',...target,'--coverage','--json']}}
}

function syntaxGuide({listing,exercise},coverage) {
  const cExample = '<a href="#calling-c">C example</a>'
  const clang = coverage && !coverage.interp
    ? `The ${cExample} and the <a href="#test-coverage">coverage exercise</a> use Clang on x86-64 Linux.`
    : `The ${cExample} needs Clang.`
  return `<h2 id="write-and-test-a-program">Write and test a program</h2>
<p>To follow along, <a href="install.html">install qq</a> and open an empty folder. The commands use <code>-t interp</code> to run your code with the interpreter that comes with qq. ${clang}</p>
<p>When is a request slow? Let’s count anything that takes 20 milliseconds or more. Save this as <code>limit.qq</code>.</p>
${listing(examples.limit,'Test the exact point where a request becomes slow')}
<p>Read the first line from left to right. The function <code>slow</code> takes a time <code>ms</code> of type <code>uint</code>, an unsigned integer. It returns a <code>bool</code>, either <code>true</code> or <code>false</code>.</p>
<p><code>slow</code> just compares two numbers. <code>main</code> calls <code>puts</code> to write to standard output, so it declares <a href="#effects-and-trust"><code>uses io</code></a>.</p>
<p>Run these commands in the folder where you saved the file.</p>
<pre>qq check limit.qq
qq run -t interp limit.qq
qq test -t interp limit.qq</pre>
<p>The first command checks the file. The second starts at <code>main</code> and prints <code>slow</code> because 25 is above the limit. The last runs the test.</p>
<p>Each <code>assert</code> expects <code>true</code>. The first checks that 20 counts as slow. The <code>!</code> in the second means “not”, so it checks that 19 doesn’t.</p>
<p>Change <code>&gt;=</code> to <code>&gt;</code> and run all three again. The file still checks and the program still prints <code>slow</code>. Only the test fails.</p>
<p><code>assert failed at limit.qq:4</code></p>
<p>Now <code>slow(20)</code> returns <code>false</code>. Try <code>ms&gt;=19</code> and run the test again. This time line 5 fails because <code>slow(19)</code> returns <code>true</code>.</p>
<p>Put <code>ms&gt;=20</code> back and run the test. It passes. We’ve checked both the first value that counts and the one just below it.</p>
<h2 id="names-and-types">Structs and enums</h2>
<p>A log entry gives us a name and a time. A <code>struct</code> keeps them together. Save this as <code>types.qq</code>.</p>
${listing(examples.types,'Read both fields of a sample')}
<p>Run <code>qq run -t interp types.qq</code>. You see <code>db</code> and <code>17</code> on separate lines. The name is a string (<code>str</code>) and the time is an unsigned integer (<code>uint</code>).</p>
${exercise('size-without-type',challenges['size-without-type'])}
<p>Is 17 milliseconds fast or slow? An <code>enum</code> gives us a choice. Each value of <code>Pace</code> is one of two variants, <code>fast</code> or <code>slow</code>. Save this as <code>pace.qq</code>.</p>
${listing(examples.pace,'Choose a variant and match it')}
<p>Run <code>qq run -t interp pace.qq</code>. The <code>if</code> in <code>pace</code> gives us <code>.fast</code>, short for <code>Pace.fast</code>. The first arm of <code>match</code> prints <code>fast</code>.</p>
<p>Change <code>pace(17)</code> to <code>pace(20)</code> and run it again. Now the second arm prints <code>slow</code>.</p>
${exercise('missing-arm',challenges['missing-arm'])}
<h2 id="expressions-and-control-flow">Expressions and control flow</h2>
<p>How many requests took at least 20 milliseconds? Let’s use <code>if</code> in a loop to count them. Save this as <code>times.qq</code>.</p>
${listing(examples.times,'Visit each time once')}
<p>The <code>const</code> outside <code>main</code> fixes <code>LIMIT</code> at 20. The local counter can change. Write <code>slow uint=0</code> with a space before the type, or <code>slow=0</code> to let qq infer it.</p>
<p>Run <code>qq run -t interp times.qq</code>. The loop visits each time in the array. It skips 17 and runs <code>slow+=1</code> for 20 and 25. You get <code>2</code>.</p>
<p>Look at the indentation. One space puts the loop inside <code>main</code>. A second space puts the <code>if</code> inside the loop. Move <code>print_u(slow)</code> one space to the right and run it again to see the count after each request. You’ll get <code>0</code>, <code>1</code> and <code>2</code>.</p>
<h3 id="first-slow-request">Find the first slow request</h3>
<p>Two requests took at least 20 milliseconds. Let’s print the index of the first one. Save this as <code>index.qq</code>.</p>
${listing(examples.index,'Stop the loop at the first match')}
<p>Run <code>qq run -t interp index.qq</code>. You see <code>1</code>. Indices start at zero. We skip 17, print the index of 20 and leave the loop with <code>break</code>.</p>
<p>Change <code>0..times.len</code> to <code>0..=times.len</code> and run it again. You still see <code>1</code>. Now change <code>&gt;=20</code> to <code>&gt;=30</code> and run it once more. Why do you get <code>trap 5 (bounds)</code>?</p>
<p>This time the loop never reaches <code>break</code>. The range with <code>..=</code> includes <code>times.len</code>, so we try to read <code>times[3]</code>. The last index is <code>2</code>.</p>
<p>Put <code>0..times.len</code> back and keep the limit at 30. Now the range stops before <code>3</code>. Run it again. No request took that long, so the program prints nothing.</p>
<h2 id="scoped-closures">Scoped closures</h2>
<p>Let’s put the loop in <code>count</code> and let <code>main</code> decide which requests count as slow. Save this as <code>count.qq</code>.</p>
${listing(examples.count,'Count requests with a limit from main')}
<p>Run <code>qq run -t interp count.qq</code>. You see <code>2</code>. Raise <code>limit</code> to <code>21</code> and run it again. Only the request that took 25 milliseconds counts, so you see <code>1</code>.</p>
<p>Read <code>Fn(uint) bool</code> as “takes a <code>uint</code> and returns a <code>bool</code>”. In <code>|ms| ms&gt;=limit</code>, <code>|ms|</code> names the time that the loop passes to <code>slow</code>. The comparison also reads <code>limit</code> from <code>main</code>. We say the closure <em>captures</em> <code>limit</code>.</p>
<p>Change <code>Fn</code> to <code>fn</code> and run <code>qq check count.qq</code>. You get <code>E108</code> at <code>limit</code>. A function pointer can’t capture a local variable. Put <code>Fn</code> back. <code>count</code> can use the <a href="reference.html#function-pointers-and-closures">scoped closure</a> until it returns.</p>
<h2 id="optionals-and-errors">Optionals and typed errors</h2>
<p>A missing setting can have a default. A missing time in a <a href="#read-a-log">log line</a> is an error.</p>
<p>Let’s use 20 as the default limit. What if you set the limit to zero? Save this as <code>limit-setting.qq</code>.</p>
${listing(examples.fallback,'Use a default only when the setting is absent')}
<p>Run <code>qq run -t interp limit-setting.qq</code>. The <code>?</code> in <code>?uint</code> means the limit can be a number or <code>none</code>. With <code>none</code>, <code>??</code> supplies the default and you see <code>20</code>. Replace <code>none</code> with <code>0</code>. This time you see <code>0</code>.</p>
<h3 id="generic-functions">Write a generic function</h3>
<p>Let’s use one function to read the first time and the first name. It takes a <a href="reference.html#arrays-views-and-pointers">slice</a>, a view of part or all of an array. A slice can be empty, so the function returns an optional. Save this as <code>first.qq</code>.</p>
${listing(examples.first,'Read the first item from a slice')}
<p>Run <code>qq run -t interp first.qq</code>. You see <code>17</code> and <code>db</code>. The call <code>first(times)</code> borrows both numbers in the array. The function checks the length before it reads <code>xs[0]</code>.</p>
<p>In <code>first&lt;T&gt;</code>, <code>T</code> is a <a href="reference.html#generics-and-compile-time-reflection">type parameter</a>. Read <code>const []T</code> as “a read-only slice of <code>T</code>”. qq infers <code>T</code> from each call. With <code>times</code> the result is <code>?uint</code>. With <code>names</code> it’s <code>?str</code>.</p>
<p>Try changing <code>xs const []T</code> to <code>xs []T</code>. Run <code>qq check first.qq</code>. You get <code>E114</code> at <code>first(times)</code>. Now the function could change an element, but <code>times</code> is a constant. Put <code>const</code> back.</p>
<p>Change <code>first(names)</code> to <code>first(names[..0])</code> and run <code>qq run -t interp first.qq</code>. You see <code>17</code> and <code>n/a</code>. The slice stops before index zero. It’s empty, so <code>first</code> returns <code>none</code>. The caller supplies <code>"n/a"</code> with <code>??</code>.</p>
<h3 id="read-a-log">Read a line from a log</h3>
<p>Why couldn’t we read the time? Did we miss the <code>=</code>, or did we find something other than a number after it? Save this as <code>sample.qq</code>.</p>
${listing(examples.parser,'Turn a line such as db=17 into a Sample')}
<p><code>Reason</code> names the two errors. Read <code>Sample!Reason</code> as “a sample, or one of those errors”.</p>
${table('Follow a line through parse','Input','What happens',[
  ['<code>db=17</code>','<code>split_once</code> finds <code>=</code>. We unpack the pair into <code>key</code> and <code>raw</code>. The number fits, so we return a <code>Sample</code>.'],
  ['<code>bad</code>','There’s no <code>=</code>. The split returns <code>none</code> and <code>else badline</code> turns it into an error.'],
  ['<code>db=slow</code>','The split succeeds. <code>parse_u64</code> can’t read <code>slow</code> as a number, so <code>?</code> returns <code>badint</code> to the caller. You can also <a href="#parse-a-number">catch the error</a> where you call <code>parse_u64</code>.']
])}
${exercise('parse-a-number',challenges['parse-a-number'])}
<p>Now add <code>main</code> below <a href="#read-a-log"><code>parse</code></a> in <code>sample.qq</code>. Start it on a new line at the left margin.</p>
${listing(examples.read,'Print the time or explain what went wrong')}
<p>Run <code>qq run -t interp sample.qq</code>. You see <code>17</code>. Replace <code>"db=17"</code> with <code>"bad"</code> and run it again. You see <code>missing =</code>. Try <code>"db=slow"</code>. This time you see <code>invalid time</code>.</p>
<p>On success, <code>s</code> holds the sample. On error, <code>catch</code> chooses the matching arm. Each arm prints a message and returns from <code>main</code> before we reach <code>print_u</code>.</p>
<p>What about <code>"db=1_000"</code>? <a href="library.html#str.parse_u64"><code>str.parse_u64</code></a> accepts underscores, so you see <code>1000</code>. If your log requires digits only, switch to <a href="library.html#str.parse_u64_strict"><code>str.parse_u64_strict</code></a>. It returns <code>badint</code> for <code>1_000</code> and you see <code>invalid time</code>. Restore <code>str.parse_u64</code> and <code>"db=17"</code>.</p>
<div class="folds"><details><summary id="pass-an-error"><span>How does <code>badint</code> reach <code>main</code>?</span></summary>
<p>Remove the <code>?</code> from <code>str.parse_u64(raw)?</code> and run <code>qq check sample.qq</code>. You get <code>E112</code> at the call. We’ve named <code>badint</code> in <code>Reason</code>, but we still have to decide what to do if the call fails.</p>
<p>Put the <code>?</code> back. Now remove <code>|badint</code> from <code>type Reason=badline|badint</code> and check again. You get <code>E104</code> at <code>parse</code>. The <code>?</code> passes the error back to the caller, but we’ve only declared <code>badline</code>.</p>
<p>Put <code>|badint</code> back and check again. The <code>?</code> at the call passes the error on. The <code>!Reason</code> in the signature tells <code>main</code> which errors to expect.</p>
</details></div>
<h3 id="test-an-error">Test an error</h3>
<p>The message can change. To check which error you got, call <code>parse</code> directly. Add these tests below <code>main</code> in <code>sample.qq</code>. Line up each <code>test</code> with <code>main</code>.</p>
${listing(examples.tests,'Check both the fields and the reason for a failure')}
<p>Run <code>qq test -t interp sample.qq</code>. Both tests pass. In the second test, <code>!badline</code> handles just that error. A <code>badint</code> fails the test. A successful parse reaches <code>assert(false)</code>.</p>
<p>Replace <code>"bad"</code> with <code>"db=slow"</code> in the second test. Run it again and look for <code>err=badint</code>. Put <code>"bad"</code> back before you continue.</p>
<p><strong>Rule.</strong> Use an optional when a value can be absent. Use an error when the caller needs to know why.</p>`
}

const invalidTime = `test "invalid time":
 _=parse("db=slow") !badint:
  return
 assert(false)`

const docExample = [
  '/// ```qq test',
  '/// import limit',
  '/// test "example":',
  '///  assert(limit.slow(20))',
  '/// ```'
].join('\n')

function testComment() {
  return `
<details><summary id="test-a-comment">Does the example in a comment still work?</summary>
<p>Open <a href="#write-and-test-a-program"><code>limit.qq</code></a> from the first lesson. Put these five lines just above <code>slow</code>.</p>
${listingCode(docExample)}
<p>The <code>///</code> lines form a documentation comment. Write <code>qq test</code> after the opening backticks to mark a block as a test. The block runs as a separate module, so it imports <code>limit</code> to call <code>slow</code>.</p>
<pre>qq test --doc limit.qq
qq test -t interp limit.qq</pre>
<p>The first command runs <code>example</code>. The second runs <code>at the limit</code>. Both pass.</p>
<p>Change only the 20 in the comment to 19. Run both commands again. The example fails on line 4 because <code>slow(19)</code> is false. The ordinary test still passes. Put 20 back.</p>
</details>`
}

function coverageExercise({interp,args}) {
  const run = 'qq '+args.join(' ')
  return `
<div class="folds"><details><summary id="test-coverage">Which error did the tests miss?</summary>
<p>${interp ? 'Run' : 'On x86-64 Linux with Clang, run'} this command in the <a href="#projects-and-dependencies"><code>demo</code> project</a>.</p>
<pre>${interp ? run : shell(run)}</pre>
<p>In <code>coverage.uncovered</code>, find the entry with <code>"function":"parse"</code> and <code>"error":"badint"</code>. We tested a line without <code>=</code>. What if the separator is there but the time isn’t a number? Append this test to <code>src/main.qq</code>.</p>
<pre><code>${highlight(invalidTime)}</code></pre>
<p>Run the command again. All three tests pass. The remaining entries in <code>coverage.uncovered</code> are all in <code>main</code>. Our tests call <code>parse</code> directly, so they never run <code>main</code>.</p>
</details></div>`
}

function borrowLine() {
  return `
<div class="folds"><details><summary id="borrow-a-line">Can you borrow each line?</summary>
<p>In <a href="#read-lines"><code>${moduleFiles.lines}</code></a>, you only need a line long enough to count its bytes. Try <a href="library.html#bufio.Reader.read_line_view"><code>Reader.read_line_view</code></a>. It gives you a <a href="#views-and-borrowing">borrowed <code>str</code></a>.</p>
<p>Put <code>${lineView.setup}</code> on the line above <code>while true:</code>, with the same indentation. Replace <code>r.read_line()</code> with <code>${lineView.read}</code>.</p>
<p>Run <code>qq run -t interp ${moduleFiles.lines}</code> again. You still see <code>1</code>, <code>0</code> and <code>2</code>. The reader uses <code>scratch</code> when a line spans reads or has no final newline, like <code>bc</code>.</p>
<p>Finish using the view before you change the reader or <code>scratch</code>. To keep a line past the next read, use <code>read_line</code>.</p>
</details></div>`
}

function projectBuild(version) {
  const named = version.localeCompare('v0.8.25','en',{numeric:true}) >= 0
  return {args:['build','--release'],named,unix:named ? 'demo' : 'a.out',windows:named ? 'demo.exe' : 'a.exe'}
}

function toolsGuide({listing,exercise},{tests={},hasSymbol=()=>false,version}) {
  const {coverage,doc} = tests
  const build = projectBuild(version)
  const hasLineView = hasSymbol('bufio','Reader.read_line_view')
  const hasTcp = ['reader','Reader.read_line','Reader.write_str'].every(name=>hasSymbol('bufio_tcp',name))
  return `<h2 id="modules-and-c">Modules and C calls</h2>
<h3 id="modules">Split a program into two files</h3>
<p>Let’s use our rule for slow requests in another file. Create a <code>modules</code> folder in your practice folder, outside any qq project. Keep your terminal in the practice folder. Save the type and the rule as <code>${moduleFiles.timing}</code>.</p>
${listing(modules.timing,'Define Sample and slow in timing.qq')}
<p>Save the caller as <code>${moduleFiles.main}</code>.</p>
${listing(modules.main,'Use the timing module from main.qq')}
<p>Run <code>qq run -t interp ${moduleFiles.main}</code>. You see <code>db</code>. Change 25 to 17 and run it again. This time the program prints nothing.</p>
<p>Each file is a module. When you write <code>timing.slow</code>, qq looks for <code>timing.qq</code> beside <code>main.qq</code>. You don’t need an import.</p>
<div class="folds"><details><summary id="package-scope">Which files can call slow?</summary>
<p>Rename <code>slow</code> to <code>_slow</code> in both files. Run <code>qq check ${moduleFiles.main}</code>. You get <code>E113</code> because only <code>timing.qq</code> can call <code>_slow</code>.</p>
<p>Undo the rename and put 25 back. Write <code>pkg slow</code> in <code>timing.qq</code>. Run <code>qq run -t interp ${moduleFiles.main}</code>. You see <code>db</code>. Both files belong to the same package.</p>
<p>Copy <code>${moduleFiles.main}</code> to <code>caller.qq</code> one folder up. Add <code>import modules/timing</code> at the top of the copy. Run <code>qq check caller.qq</code>. The import finds the file, but the call fails. Outside a project, each folder is a separate package.</p>
<p>Remove <code>pkg</code> from <code>timing.qq</code> and run <code>qq run -t interp caller.qq</code>. You see <code>db</code>.</p>
</details>${doc ? testComment() : ''}</div>
<p>Functions are public by default. Start a name with <code>_</code> to keep it in one file. Use <code>pkg</code> to share a function within a package. In a new <code>qq init</code> project, that includes subfolders of <code>src</code>.</p>
<h3 id="calling-c">Call a C function</h3>
<p>How far is −17 from zero? Let’s ask the C library. On x86-64 Linux with Clang installed, save this as <code>${moduleFiles.distance}</code> in your practice folder.</p>
${listing(modules.distance,'Call the C library’s abs function')}
<p>Run this command in the same folder.</p>
<pre>${shell(`qq run -t native ${moduleFiles.distance}`)}</pre>
<p>The program prints <code>17</code>. We use <code>-t native</code> because the interpreter can’t run this C call.</p>
<p>The <code>extern</code> declaration tells qq how to call <code>abs</code>. C’s <code>int</code> is 32 bits on this target, so we use <code>i32</code> for the argument and result. The absolute value of −17 fits in <code>i32</code>. The absolute value of the smallest <code>i32</code> doesn’t.</p>
${exercise('external-call',challenges['external-call'])}
${exercise('trusted-print',challenges['trusted-print'])}
<p><strong>Rule.</strong> Before you use <code>trust</code>, check that the declaration matches the C function and that the argument meets its requirements. Keep the block as small as you can.</p>
<p>To try this with your own code, <a href="packages.html#bundle-c">bundle a C file and a header</a> with your project.</p>
<h2 id="standard-library">Standard library</h2>
<p>Where did the <a href="#read-a-log">log parser</a> get the bytes for <code>key</code>? <code>str</code> is part of the standard library and is available here without an import. Open <a href="library.html#str.split_once"><code>str.split_once</code></a> or run <code>qq doc std/str.split_once</code> to see that both halves of the pair borrow from the original line.</p>
${table('Choose a reader','Task','Function',[
  ['Read one line','<a href="library.html#bufio.Reader.read_line"><code>Reader.read_line</code></a> gives you an owned buffer or <code>none</code> at the end of the input.'],
  ...(hasTcp ? [['Reply over TCP','Import <code>std/bufio_tcp</code>. <a href="library.html#bufio_tcp.reader"><code>bufio_tcp.reader</code></a> takes ownership of the stream. If two lines arrive together, use <a href="library.html#bufio_tcp.Reader.read_line"><code>read_line</code></a> for the first and <a href="library.html#bufio_tcp.Reader.write_str"><code>write_str</code></a> to reply. The next read still gets the second line.']] : []),
  ['Read a fixed number of bytes','<a href="library.html#bytes.Reader.take_str"><code>Reader.take_str</code></a> returns a view. Try the <a href="docs.html#changes">packet reader</a>.'],
  ['Read a number','<a href="library.html#str.parse_u64"><code>str.parse_u64</code></a> reports <code>badint</code> if the text isn’t an unsigned integer.']
])}
<p>When you don’t know the name of a function, <a href="docs.html#lookup">search by task</a>.</p>
<h3 id="read-lines">Read past a blank line</h3>
<p>Let’s read three lines from a string. The middle one is blank. Will the loop reach <code>bc</code>? Save this as <code>${moduleFiles.lines}</code>.</p>
${listing(modules.lines,'Count the bytes in each line')}
<p>Run <code>qq run -t interp ${moduleFiles.lines}</code>. You see <code>1</code>, <code>0</code> and <code>2</code>. <a href="library.html#bufio.Reader.read_line"><code>read_line</code></a> leaves out the newline, so the blank line gives you an empty buffer.</p>
<p>If the read fails, <code>?</code> returns the error from <code>main</code>. Otherwise, <code>read_line</code> gives you a buffer or <code>none</code>. The buffer goes into <code>s</code>. Only <code>none</code> at the end of the input makes <code>else break</code> stop the loop.</p>
<p>Try removing <code>import std/bufio</code> and run the program again. You get the same three numbers. Without the import, qq looks for <code>bufio.qq</code> beside <code>lines.qq</code> before it checks the standard library. Put the <a href="reference.html#modules-and-visibility">import</a> back to use the standard library even if you add your own <code>bufio.qq</code> later.</p>
<p>Change <code>r.read_line()</code> to <code>r.read_line(1)</code> and run it again. You see <code>1</code> and <code>0</code>, then <code>toolong</code>. The last line needs two bytes. Put <code>r.read_line()</code> back to read all three lines.</p>${hasLineView ? borrowLine() : ''}
<p>Try the same loop on a file. Save three lines in <code>names.txt</code> next to <code>${moduleFiles.lines}</code>. Put <code>Ada</code> on the first line, leave the second blank and put <code>Jo</code> on the third.</p>
<p>Change <code>${lineSource.text}</code> to <code>${lineSource.stdin}</code>. In Bash, run ${shell(`qq run -t interp ${moduleFiles.lines} &lt; names.txt`)}. The shell sends the file to the program’s standard input. You see <code>3</code>, <code>0</code> and <code>2</code>.</p>
<h2 id="find-code-and-check-changes">Find code and check changes</h2>
<p>If you’re starting here, save the code below as <code>sample.qq</code>. Before you change <code>parse</code>, find its callers.</p>
<div class="folds"><details><summary id="sample-file"><span>Complete <code>sample.qq</code></span></summary>
${listingCode([examples.parser,examples.read,examples.tests].join('\n'))}
<p>See how the <a href="#read-a-log">log reader</a> works and <a href="#test-an-error">what the tests check</a>.</p>
</details></div>
${table('Check a change to the parser','What you want to know','Command',[
  ['Where is the function used?','<code>qq refs parse sample.qq</code>'],
  ['Which input does the result borrow from?','<code>qq ownership parse --json sample.qq</code>'],
  ['Does the missing separator test still pass?','<code>qq test -t interp -k "missing separator" sample.qq</code>'],
  ['What does a borrow error mean?','<code>qq explain E130</code>']
])}
<p>Look for <code>"return_from":["line"]</code> in the ownership report. That’s the connection between the input line and the name in the returned sample.</p>
<h2 id="projects-and-dependencies">Projects and dependencies</h2>
<p>In your practice folder, run <code>qq init demo</code>. The <code>entry</code> in <code>demo/qq.toml</code> points to <code>src/main.qq</code>.</p>
<p>Replace the contents of <code>demo/src/main.qq</code> with the code from <a href="#sample-file"><code>sample.qq</code></a>. Run <code>qq test -t interp</code> in <code>demo</code>. Both tests should pass.</p>${coverage ? coverageExercise(coverage) : ''}
<div class="folds"><details><summary id="build-an-executable">Build an executable</summary>
<p>Run this in the <a href="#projects-and-dependencies"><code>demo</code> project</a>. On Linux and Windows you’ll need Clang.</p>
<pre>qq ${build.args.join(' ')}</pre>
<p>When you leave out the file name, qq reads <code>entry</code> from <code>qq.toml</code>.${build.named ? ' The executable gets its name from <code>name = "demo"</code>.' : ''}</p>
<p>Run <code>./${build.unix}</code> on Linux or macOS, or <code>.\\${build.windows}</code> in PowerShell. The program prints <code>17</code>.</p>
<p>To choose a different name, add <code>-o reader</code> on Linux or macOS, or <code>-o reader.exe</code> on Windows.</p>
</details></div>
<p>The next example creates another <code>demo</code>. Start in a separate empty directory to <a href="packages.html#library">make a library</a> and <a href="packages.html#import">use it from an app</a>. Before you add a dependency, <a href="packages.html#permissions">review its permissions</a>.</p>
<p>Commit <code>qq.toml</code> and <code>qq.lock</code> together. To <a href="packages.html#sync">reproduce the build</a> on another machine, copy <code>demo</code> and <code>units</code> side by side.</p>`
}

module.exports = {listingCode,listings,table,exampleFile,examples,modules,moduleFiles,lineSource,lineView,packageExample,challenges,invalidTime,docExample,testCommands,projectBuild,syntaxGuide,toolsGuide}
