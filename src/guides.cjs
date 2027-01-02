const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const highlight = require('./highlight.js')
const {download} = require('./icons.cjs')
const {ownershipGuide} = require('./ownership-guide.cjs')
const {listingCode,listings,syntaxGuide,toolsGuide} = require('./language-guide.cjs')
const {packageSections,debugLink,debugPackageLinks} = require('./editor-integrations.cjs')

function standaloneVendor(number) {
  return number.localeCompare('0.8.25','en',{numeric:true}) >= 0
}

function sample(sections,id,language) {
  const section = sections.find(s => s.id === id)
  const block = section?.tokens.find(t => t.type === 'code' && t.lang === language)
  assert(block, 'Missing ' + language + ' sample in ' + id)
  return {text:block.text,body:section.body}
}
const cmd=text=>`<pre>${text}</pre>`
const program=text=>`<pre><code>${highlight(text)}</code></pre>`
const fold=(id,label,body)=>`<details><summary id="${id}">${label}</summary>${body}</details>`
const previewNotice=(notice,html)=>notice ? `<p>${html(notice)}</p>\n` : ''
// Keep old title links without adding a new one when a Markdown title changes version.
function oldTitles(prefix,last,suffix='') {
  const ids = []
  for (let patch=9; patch<=last; patch++) ids.push(`${prefix}-v08${patch}${suffix}`)
  return ids
}
const heading=(id,label,aliases=[])=>`<h1 id="${id}">${aliases
  .map(alias=>`<span id="${alias}"></span>`).join('')}${label}</h1>`

const agentFiles = `<div class="link-list agent-files">
  <a href="llms.txt"><span>First steps</span><code>llms.txt</code></a>
  <a href="ai.txt"><span>Syntax and commands</span><code>ai.txt</code></a>
  <a href="skills/qq/SKILL.md"><span>Editing and testing</span><code>SKILL.md</code></a>
  <a href="benchmarks.txt"><span>Benchmark results</span><code>benchmarks.txt</code></a>
</div>`

const shortMessage = String.raw`test "short message":
 _=payload("\x00\x03ok") catch short: return
 assert(false)`

function agents({sections,notice},{agent,prompt,version,html}) {
 const packet=listingCode(sample(sections,'first-task','qq').text)
 return `${heading(sections[0].id,'Using qq with an agent',oldTitles('qq',24))}
${previewNotice(notice,html)}<p>Try qq on a small part of your project. Give your agent the same tests you already use.</p>
<div class="prompt" id="agent-prompt"><p>${html(prompt)}</p>${agent.replace('class="button"','class="button primary"')}</div>
<h2 id="more">Files for your agent</h2>
${agentFiles}
<h2 id="install">Install for agents and CI</h2>
<p>Use the <a href="install.html?mode=ci">noninteractive installer</a>. It pins qq to ${version}, prints JSON and leaves <code>PATH</code> alone. Check for exit code <code>0</code> and <code>"ok":true</code>, then use the installed binary directly.</p>
<h2 id="first-task">Try a packet reader</h2>
<p>Save this as <code>frame.qq</code>. The first two bytes tell the reader how many bytes to take. If the packet ends early, it returns <code>short</code>.</p>
${packet}
<p>The first packet asks for two bytes. The reader takes <code>ok</code> and leaves <code>!</code> unread. The second packet ends halfway through the length. Ask your agent to test a packet that promises three bytes but contains only two.</p>
<div class="folds">${fold('short-message','Check your test',`<p>Start a new test on its own line at the end of <code>frame.qq</code>. The first test returns as soon as it catches <code>short</code>.</p>
${program(shortMessage)}
<p><code>u16_be</code> reads 3. Only <code>ok</code> remains, so <code>take_str</code> returns <code>short</code> and the test passes. With <code>\\x02</code> in place of <code>\\x03</code>, the read would succeed and the assertion would fail.</p>`)}</div>
<p>Run these commands in the folder containing <code>frame.qq</code>. If you used the noninteractive installer, replace <code>qq</code> with the path to the installed binary.</p>
${cmd('qq test -t interp frame.qq\nqq ownership payload --json frame.qq')}
<p><code>"return_from":["packet"]</code> means the result points into the original packet. The reader doesn’t copy the message.</p>
<h2 id="find-apis-and-verify">Review a change</h2>
<p>Check the file for leaks and unused functions, then run its tests with strict borrow checks.</p>
${cmd('qq check --warn-leaks --dead frame.qq\nqq test -t interp --strict-borrows frame.qq')}
<p>For a project, run <code>qq sync --locked --json</code> in the directory with <code>qq.toml</code> and <code>qq.lock</code>. It checks the lockfile offline, looking in <code>vendor/</code> before the shared cache. See <a href="packages.html#sync">reproducible builds</a> and the <a href="benchmarks.html#agents">agent trials</a>.</p>
<script src="prompt.js"></script>`
}

function panes(fib){
 const names=['Python','JavaScript','Go']
 const code=s=>`<pre class="reading"><code>${highlight(s.split('\n\n')[0])}</code></pre>`
 const options=names.map((name,i)=>`<button data-show="${name}" aria-pressed="${!i}">${name}</button>`).join('')
 const views=fib.views.map(({text},i)=>
   `<div class="panel-name pane-head">${names[i]}</div><div data-panel="${names[i]}">${code(text)}</div>`)
 return `<div class="paired" data-picker="style"><div><div class="pane-head"><code>fib.qq</code></div>${code(fib.source)}</div>
<div><div class="pane-head styles" role="group" aria-label="Read fib.qq as">${options}</div>${views.join('')}</div></div>`
}

function editor({sections},{vsix,checksums,programs,repo,version,html,editors}) {
 const build=sample(sections,'build-from-source','sh').body
 const testing=cmd(html(sample(sections,'extension-test','sh').text))
 const debugSetups=debugPackageLinks(editors,repo,version)
 const extension=vsix.replace('<a ', '<a class="button primary" ').replace('>Download ', '>'+download+' Download ')
 const dapSetup = `<p>On Linux, install Clang and either <code>lldb-dap</code> or GDB 14 or later with Python and DAP support. Run <code>qq help dap</code> to check your compiler.</p>
<p>If LLDB 18 aborts when you end a session, try a newer LLDB or GDB.</p>`
 return `<h1 id="qq-for-vs-code">qq in your editor</h1>
<p>Install the VSIX for VS Code, <a href="#cursor-and-windsurf">Cursor or Windsurf</a>. ${editors.packages.length ? 'See the <a href="#other-editors">source packages</a> for more editors. ' : ''}Use the <a href="#tree-sitter">Tree-sitter grammar</a> for syntax highlighting.</p>
<h2 id="install">VS Code</h2>
<p>${editors.vscodeMinimum ? `Use VS Code ${editors.vscodeMinimum} or later. ` : ''}Open a <code>.qq</code> file for syntax highlighting and indentation. In a trusted workspace, qq checks your edits as you type, even across files.</p>
<div class="actions">${extension}${checksums}</div>
<ol><li><a href="install.html">Install qq</a> and restart VS Code. The compiler includes the language server.</li>
<li>Open <strong>Extensions</strong>, choose <strong>… → Install from VSIX…</strong> and select the file you downloaded.</li>
<li>Open your project folder. Use <strong>qq: Run File</strong> or <strong>qq: Test File</strong> to save and run the active file.</li></ol>
<p>After updating qq, install the matching VSIX through the same menu, even if VS Code shows the same extension version. Run <code>qq --version</code> to find the right download in the <a href="${repo}/releases">release list</a>.</p>
<p>${debugLink(editors,version,'')}</p>
${editors.iconTheme ? `<p>The Seti theme shows the qq mark on <code>.qq</code> files. To show it on <code>qq.toml</code> too, run <strong>Preferences: File Icon Theme</strong> and choose <strong>qq File Icons</strong>. This changes the active icon theme.</p>` : ''}
<h2 id="cursor-and-windsurf">Cursor and Windsurf</h2>
<p>The <a href="https://windsurf.com/download">current Windsurf download</a> is called Devin Desktop. Install the same VSIX in Cursor or Devin Desktop.</p>
<p>On Linux, run <code>cursor --install-extension qq-${version}.vsix</code> for Cursor or <code>devin-desktop --install-extension qq-${version}.vsix</code> for Devin Desktop from the folder with the downloaded VSIX.</p>
<p>Open a <code>.qq</code> file in a trusted workspace to start the language server.</p>
<h2 id="read-beside-the-source">Read beside the source</h2>
<p>In VS Code, click the book in the status bar or run <strong>qq: Read As…</strong> and pick a language. The right pane follows you between files and scrolls with the source.</p>
${panes(programs.fib)}
<p>Edit and run the qq file on the left. The right pane is a read-only view generated locally. If the reader can’t express a declaration, it shows the original code after <code>qq |</code>.</p>
<p>Try the <a href="guide.html#concurrency-and-send-sync">worker example</a>. Change <code>Cocoa</code> to <code>Zoë Green</code> and save it as <code>app.qq</code>. The Python pane may show <code>len(name)</code>. Run <code>qq view --style python app.qq</code> in a terminal and look for <code>byte_len(name)</code>.</p>
<p>Both stand for <code>name.len</code> in qq. The worker counts bytes, so <code>qq run app.qq</code> prints <code>10</code>. The <code>ë</code> takes two bytes in UTF-8.</p>
<p>Use <strong>qq: Compare Changes</strong> to review unsaved edits. Toggle the pane with <kbd>Ctrl+K</kbd> then <kbd>V</kbd>. On macOS, press <kbd>⌘K</kbd> then <kbd>V</kbd>.</p>
<h2 id="try-it">Navigate a project</h2>
<p>In VS Code, open <a href="examples.html#where-did-the-time-go"><code>examples/latency</code></a> in the qq checkout. In <code>main.qq</code>, put the cursor on <code>summarize</code>.</p>
<ul><li>Press <kbd>F12</kbd> to jump to the definition in <code>report.qq</code>. Press <kbd>Shift+F12</kbd> to see its callers.</li>
<li>Use <strong>Go to Symbol in Workspace</strong> to find <code>summarize</code> with the file closed. Turn on inlay hints to see the inferred types.</li>
<li>Edit the <code>///</code> comment. Hover over the call in <code>main.qq</code> before saving. You’ll see the new text.</li>
<li>Press <kbd>F2</kbd> to rename a symbol. Preview the changes first. String lookups and <a href="stability.html#editor-refactoring-evolving">some names</a> need a manual edit.</li></ul>
${packageSections(editors,repo,version)}
<h2 id="tree-sitter">Tree-sitter</h2>
<p>The <a href="${repo}/tree/${version}/editors/tree-sitter-qq">qq grammar</a> includes queries for highlighting, indentation and symbol navigation. With Tree-sitter CLI 0.27.3, Node.js and a C compiler installed, run these commands from a qq checkout to inspect a syntax tree.</p>
${cmd('cd editors/tree-sitter-qq\ntree-sitter generate\ntree-sitter parse --grammar-path . ../../examples/latency/main.qq')}
${editors.queries ? `<p>Editor queries also cover folding, local names and text objects.</p>` : ''}
<p>Use <code>qq check</code> for compiler diagnostics.</p>
<h2 id="debugging">Debug a program</h2>
<p>On Linux with Clang and LLDB installed, save this as <code>debug-demo.qq</code>.</p>
${program('show_total() uses io:\n n = 6 * 7\n print_u(n)\n\nmain() uses io:\n show_total()')}
<p>Build a native executable with debug information and open it in LLDB.</p>
${cmd('qq build -t native -g -O0 -o debug-demo debug-demo.qq\nlldb ./debug-demo')}
<p>Set a breakpoint on line 3 inside <code>show_total</code> and run the program.</p>
${cmd('breakpoint set --file debug-demo.qq --line 3\nrun')}
<p>It stops at <code>print_u(n)</code>. Enter <code>continue</code> to print <code>42</code> and exit.</p>
${editors.formatters ? `<h3 id="value-formatters">Show qq values in your debugger</h3>
${editors.sdkFormatters ? '<p>On macOS and Linux, the default install puts the formatters in <code>~/.qq/current/share/qq/debug/</code>. In an extracted SDK, look under <code>share/qq/debug/</code>.</p>' : ''}
${editors.sdkFormatters && version === 'v0.8.21' ? '<p>If you upgraded from v0.8.20 to v0.8.21 on Linux and the formatters are missing, run <code>qq update --version 0.8.21</code> with the new compiler. For a custom install directory, use its <code>bin/qq</code>.</p>' : ''}
<p>To get them from source, copy <code>qq_debug.py</code>, <code>qq_gdb.py</code> and <code>qq_lldb.py</code> from the <a href="${repo}/tree/${version}/editors/vscode">release source</a> into one directory.</p>
<p>Build with <code>-g -O0</code>. Optimised builds can leave local values unavailable.</p>
<p>Use a debugger with Python support. Replace <code>/path/to</code> with the directory that holds the formatter files.</p>
<p>Inside GDB, run this command.</p>
${cmd('source /path/to/qq_gdb.py')}
<p>Inside LLDB, keep the quotes around the path so it can contain spaces.</p>
${cmd('command script import "/path/to/qq_lldb.py"')}
<p>The formatters show strings, vectors, slices, optionals, maps and the active payload of a tagged enum.</p>` : ''}
${editors.vscodeDebug ? `<h3 id="vscode-debug">Debug a file or test in VS Code</h3>
${dapSetup}
<p>Open the <a href="${repo}/tree/${version}/examples/latency"><code>examples/latency</code> folder</a> from the matching checkout in a trusted VS Code workspace. In <code>report.qq</code>, click the gutter beside <code>line=str.buf_new()</code>. Open <code>main.qq</code> and press <kbd>F5</kbd> or run <strong>qq: Debug File</strong>.</p>
<p>At the breakpoint, open <strong>Locals</strong> under <strong>Variables</strong> if you use LLDB, or <strong>Arguments</strong> if you use GDB. Expand <code>recent</code>. This <code>[]uint</code> slice has room for 4,096 timings. VS Code groups the first 256 entries into ranges. Open <code>[0..99]</code> to see the first group. Press <kbd>F10</kbd> to step over the line, then <kbd>F5</kbd> to continue.</p>
<p>Now put the cursor inside <code>test "nearest ranks and the slow tail"</code> in <code>main.qq</code> and run <strong>qq: Debug Test</strong>. The test calls <code>summarize</code> twice with a smaller slice. At the first stop, expand <code>recent</code> to see all 25 entries.</p>` : ''}
${editors.dap ? `<h3 id="debug-adapter">Use a debug adapter</h3>
${editors.vscodeDebug ? '' : dapSetup}
<p>Set your editor to start <code>qq dap</code> over standard input and output. Set <code>program</code> to the absolute path of a saved <code>.qq</code> file. Use <code>test</code> with the full test name to debug one test.</p>
<p>See the <a href="${repo}/blob/${version}/docs/debugging.md">debugging guide</a> for launch arguments, debugger selection and value previews.</p>${debugSetups ? '\n'+debugSetups : ''}` : ''}
<h2 id="troubleshooting">Troubleshooting</h2>
<div class="folds">
${fold('server','The language server won’t start',`<p>Check <strong>Output → qq</strong>. Set <code>qq.executablePath</code> to the absolute path of the compiler in User Settings, then run <strong>qq: Restart Language Server</strong>. For a source build, keep the matching <code>std/</code> beside <code>bin/</code>.</p>`)}
${fold('reader','The reading pane stopped updating',`<p>Finish the current expression and check the file size. Reading pauses on incomplete syntax and files over 128 KiB. Check <code>qq.readingStyle</code> if the pane is off.</p>
<p>Open a terminal in <code>examples/latency</code> in the qq checkout. Run <code>qq view --style go report.qq</code> to read the saved file. Try <code>python</code> or <code>js</code> for the other views.</p>
<p>Save your <a href="#try-it">comment edit</a> and run <code>qq view --style go --diff report.qq</code>. This compares the Go views of the saved file and the version in <code>HEAD</code>. If they match, it prints nothing.</p>`)}
</div>
<h2 id="development">Extension development</h2><div class="folds">
${fold('build-from-source','Build from source',build)}
${fold('extension-test','Test the extension',`<p>From <code>editors/vscode</code>, run <code>npm ci</code> first. The test checks a compiler fix, diagnostics, hover, formatting and navigation back to the qq source.</p>${testing}`)}
</div>`
}

const compressed = `main() uses alloc io:
 wire=zstd.compress("cocoa")
 use reader=zstd.decoder(5)
 out=str.buf_new()
 reader.write(wire[..4],&out)?
 reader.write(wire[4..],&out)?
 reader.finish(&out)?
 puts(out)`

const profileDocs = 'bench/qq_profile/README.md'

function profileAvailable(has,root,qq) {
  return ['selfhost/src/cli_profile.qq',profileDocs].every(has) &&
    spawnSync(qq,['profile','--help'],{cwd:root,stdio:'ignore',timeout:5000}).status === 0
}

function profileGuide(repo,version) {
  return fold('profile','Profile a program',`<p>Where does your program spend CPU time? On x86-64 or ARM64 Linux, <code>qq profile</code> builds an optimised executable and samples one run. Choose a program that keeps the CPU busy. Replace <code>app.qq</code> with your entry file. If it takes arguments, put <code>--</code> and the arguments just after the filename.</p>
${cmd(String.raw`out=$(mktemp -d) &amp;&amp;
qq profile \
  --save "$out/run.json" \
  --folded "$out/cpu.folded" \
  app.qq &gt;"$out/report" &amp;&amp;
cat "$out/cpu.folded"`)}
<p>Paste the printed lines into the <a href="flame.html">flame graph</a>. Each line shows a stack of calls and a sample count. Read the summary with <code>cat "$out/report"</code>. The capture in <code>run.json</code> lets you compare runs.</p>
<p>If your program finishes before the first sample, there’s no capture. Try a larger input.</p>
<p>The graph accepts up to 128 KiB of folded input, 512 distinct frames and 32 frames per stack. If the file is too large, filter the saved capture in the same shell. Replace <code>parse</code> with a function name from your report.</p>
${cmd(String.raw`view=$(mktemp -d) &amp;&amp;
qq profile --report "$out/run.json" \
  --focus parse \
  --folded "$view/cpu.folded" &gt;/dev/null &amp;&amp;
cat "$view/cpu.folded"`)}
<p>Paste the new lines into the graph. If 50 of 100 samples match, the graph uses those 50 as its total. The report still uses all 100.</p>
<p><code>--focus</code> keeps whole stacks that match, so it won’t shorten a stack over the depth limit. An empty file means no sampled stack matched.</p>
<p>Use ordinary release builds to measure speed. The <a href="${repo}/blob/${version}/${profileDocs}">profiling guide</a> shows how to compare runs and count allocation requests.</p>`)
}

function hasClock({hasSymbol}) {
  return hasSymbol?.('mock','clock_guard') && hasSymbol('time','sleep_ms') && hasSymbol('time','unix_ms')
}

function guide({notice},options) {
 const {html,tests={},hasSymbol} = options
 const render = listings(html)
 const aliases = oldTitles('qq',21,'-cheatsheet')
 return `<div class="doc-top">${heading('language-guide','Language guide',aliases)}<a href="ai.txt">ai.txt for agents</a></div>
${previewNotice(notice,html)}${syntaxGuide(render,tests.coverage)}
${ownershipGuide(render,hasClock(options))}
${toolsGuide(render,tests,hasSymbol)}
<script src="install.js" defer></script>`
}

function article([first,...sections],{label,aliases},...intro) {
  return heading(first.id,label,aliases)+'\n' + intro.map(p=>`<p>${p}</p>\n`).join('') +
    sections.map(s => s.head+s.body).join('')
}
function contributing({sections}) {
  return article(sections, {label:'Build qq from source'},
    'Start with a Rust toolchain that supports the 2024 edition. The bootstrap compiler has no external Rust dependencies. Install Clang for C builds. To write a program, you can <a href="install.html">install qq</a> directly.') +
    '<p><a href="https://github.com/qq-core/qq-lang.com/tree/main/brand">qq logos and illustrations</a></p>'
}
// Keep the chapter index short. Offer the next level where each chapter starts.
function withTopics(sections,html,label = title => title) {
  return sections.map((section,i) => {
    if (section.depth !== 2) return section
    const links = []
    for (let j=i+1; sections[j]?.depth>2; j++) {
      const {depth,id,title} = sections[j]
      if (depth === 3) links.push(`<li><a href="#${id}">${html(label(title))}</a></li>`)
    }
    if (links.length < 2) return section
    const id = 'topics-'+section.id
    const topics = `<div class="folds topics"><details><summary id="${id}" aria-labelledby="${section.id} ${id}-count"><span id="${id}-count">${links.length} topics</span></summary><ul>${links.join('')}</ul></details></div>`
    return {...section,head:section.head+topics}
  })
}
// Keep the runnable examples in the guide, next to the changes readers can try.
const lessons = new Map([
  ['programs-and-tests',['test-a-delay','test a delay without waiting',hasClock]],
  ['command-forms',['test-a-comment','test an example in a documentation comment',({tests})=>tests?.doc]],
  ['modules-and-visibility',['modules','split a program into two files']],
  ['function-pointers-and-closures',['scoped-closures','count slow requests with a closure that reads a local limit']],
  ['generics-and-compile-time-reflection',['generic-functions','pass a slice of times and a slice of names to the same function']],
  ['typed-errors-and-effects',['read-a-log','tell a missing separator from an invalid number']],
  ['interfaces-and-contracts',['interfaces','print a seat number through an interface']],
  ['ownership-and-cleanup',['moved-buffer','let a function borrow a name so you can print it twice']],
  ['borrowed-views-and-calls',['returned-view','return a buffer and borrow its bytes in the caller']],
  ['disjoint-mutable-slices',['disjoint-writes','update two parts of an array in one call']],
  ['moving-and-sharing-values-across-threads',['sent-view','see why a worker can’t take a borrowed name']],
  ['memory-access-and-trust',['trusted-print','see why printing inside a trust block still counts as I/O']],
  ['diagnostics',['live-view','fix E130 by reading a view before you change its buffer']],
  ['threads-and-network-operations',['concurrency-and-send-sync','move a name to a worker and get its byte count back']],
  ['scoped-cleanup-and-operators',['deferred-view','see when a deferred call reads a name']],
  ['branches-and-loops',['first-slow-request','find the first slow request and stop the loop']]
])
function reference({sections},options) {
  const {editors,profile,version,html} = options
  const errors = sections.find(s => s.id === 'typed-errors-and-effects')?.id ?? 'declarations'
  const chapters = withTopics(sections,html).map(section => {
    const [id,task,available] = lessons.get(section.id) ?? []
    if (!id || (available && !available(options))) return section
    const example = `<p>In the guide, <a href="guide.html#${id}">${html(task)}</a>.</p>`
    return {...section,head:section.head+example}
  })
  return article(chapters, {label:'Language reference',
    aliases:oldTitles('qq-language-specification',24)},
    'Run <code>qq --version</code> to check which release you’re using. If you’d like to try a program first, start with the <a href="guide.html">language guide</a>.',
    `Use <a href="#types">Types</a> to check what a value can hold. If you see <code>!badint</code> or <code>uses io</code> in a function signature, look up <a href="#${errors}">typed errors and effects</a>.`,
    'See <a href="editor.html">editor setup</a> for the language server and syntax highlighting. '+debugLink(editors,version) +
    (profile ? ' <a href="docs.html#profile">Profile a program</a> on Linux.' : ''))
}
function responseTopic(title) {
  // Keep aliases searchable. The heading at the destination has the flags and stability tier.
  const commands = title.match(/\bqqc? [\w-]+/g)
  return commands ? [...new Set(commands)].join(' / ') : title.split(' (')[0]
}
function stability({sections},{html}) {
  return article(withTopics(sections,html,responseTopic), {label:'What’s stable in qq'},
    'Stable interfaces can grow within a minor release. A breaking change requires a new minor version and a migration note. For source builds, keep the compiler and <code>std/</code> on the same revision.')
}

module.exports = {standaloneVendor,agents,agentFiles,shortMessage,editor,guide,compressed,profileAvailable,profileGuide,contributing,reference,stability,examples:require('./examples.cjs')}
