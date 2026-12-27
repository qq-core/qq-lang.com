const assert = require('node:assert/strict')
const highlight = require('./highlight.js')
const {download} = require('./icons.cjs')

function sample(sections,id,language) {
  const block = sections.find(s => s.id === id)?.tokens.find(t => t.type === 'code' && t.lang === language)
  assert(block, 'Missing ' + language + ' sample in ' + id)
  return block.text
}
const cmd=text=>`<pre><code>${text}</code></pre>`
const fold=(id,label,body)=>`<details id="${id}"><summary>${label}</summary>${body}</details>`

function agents({sections},{agent,prompt,version,html}) {
 const packet=cmd(highlight(sample(sections,'first-task','qq')))
 return `<h1 id="${sections[0].id}">Using qq with an agent</h1>
<p>Try qq on a small part of your project. Give your agent the same tests you already use.</p>
<div class="prompt"><p>${html(prompt)}</p>${agent.replace('class="button"','class="button primary"')}</div>
<h2 id="more">Files for your agent</h2>
<div class="link-list">
  <a href="llms.txt"><span>First steps</span><code>llms.txt</code></a>
  <a href="ai.txt"><span>Syntax and commands</span><code>ai.txt</code></a>
  <a href="skills/qq/SKILL.md"><span>Editing and testing</span><code>SKILL.md</code></a>
  <a href="benchmarks.txt"><span>Benchmark results</span><code>benchmarks.txt</code></a>
</div>
<h2 id="install">Install for agents and CI</h2>
<p>Use the <a href="install.html?mode=ci">noninteractive installer</a>. It pins qq to ${version}, prints JSON and leaves <code>PATH</code> alone. Check for exit code <code>0</code> and <code>"ok":true</code>, then use the installed binary directly.</p>
<h2 id="first-task">Try a packet reader</h2>
<p>Save this as <code>frame.qq</code>. The first two bytes tell the reader how many bytes to take. If the packet ends early, it returns <code>short</code>.</p>
${packet}
<p>Ask your agent to test a packet that promises three bytes but contains two. Then run the tests and check who owns the message.</p>
${cmd('qq test -t interp frame.qq\nqq ownership payload --json frame.qq')}
<p><code>"return_from":["packet"]</code> means the result points into the original packet. The reader doesn’t copy the message.</p>
<h2 id="find-apis-and-verify">Review a change</h2>
<p>Check the file for leaks and unused functions, then run its tests with strict borrow checks.</p>
${cmd('qq check --warn-leaks --dead frame.qq\nqq test -t interp --strict-borrows frame.qq')}
<p>Run <code>qq sync --locked --json</code> to check <code>qq.lock</code> offline. qq looks in <code>vendor/</code> before the shared cache. See <a href="packages.html#sync">reproducible builds</a> and the <a href="benchmarks.html#agents">agent trials</a>.</p>
<script src="prompt.js"></script>`
}

function panes(fib){
 const names=['Python','JavaScript','Go']
 const code=s=>`<pre class="reading"><code>${highlight(s.split('\n\n')[0])}</code></pre>`
 const options=names.map((name,i)=>`<button data-show="${name}" aria-pressed="${!i}">${name}</button>`).join('')
 const views=fib.views.map(({text},i)=>`<div data-panel="${names[i]}"${i?' hidden':''}>${code(text)}</div>`)
 return `<div class="paired" data-picker="style"><div><div class="pane-head"><code>fib.qq</code></div>${code(fib.source)}</div>
<div><div class="pane-head styles" role="group" aria-label="Read fib.qq as">${options}</div>${views.join('')}</div></div>`
}

function editor({sections},{vsix,checksums,programs,repo,version,html}) {
 const build=cmd(html(sample(sections,'build-from-source','sh')))
 const testing=cmd(html(sample(sections,'extension-test','sh')))
 const extension=vsix.replace('<a ', '<a class="button primary" ').replace('>Download ', '>'+download+' Download ')
 return `<h1 id="qq-for-vs-code">qq in your editor</h1>
<p>Use the VS Code extension for compiler diagnostics as you type. For syntax highlighting in other editors, start with the <a href="#tree-sitter">Tree-sitter grammar</a>.</p>
<h2 id="install">VS Code</h2>
<p>Open a <code>.qq</code> file for syntax highlighting and indentation. In a trusted workspace, qq checks your edits as you type, even across files.</p>
<div class="actions">${extension}${checksums}</div>
<ol><li><a href="install.html">Install qq</a> and restart VS Code. The compiler includes the language server.</li>
<li>Open <strong>Extensions</strong>, choose <strong>… → Install from VSIX…</strong> and select the file you downloaded.</li>
<li>Open your project folder. Use <strong>qq: Run File</strong> or <strong>qq: Test File</strong> to save and run the active file.</li></ol>
<p>Match the extension to <code>qq --version</code>. For an older compiler, get the VSIX from its <a href="${repo}/releases">release</a>.</p>
<h2 id="read-beside-the-source">Read beside the source</h2>
<p>Click the book in the status bar or run <strong>qq: Read As…</strong> and pick a language. The right pane follows you between files and scrolls with the source.</p>
${panes(programs.fib)}
<p>In VS Code, edit the qq file on the left. The right pane is a read-only view generated locally. Use <strong>qq: Compare Changes</strong> to review unsaved edits.</p>
<p>Toggle the pane with <kbd>Ctrl+K</kbd> then <kbd>V</kbd>. On macOS, press <kbd>⌘K</kbd> then <kbd>V</kbd>.</p>
<h2 id="try-it">Navigate a project</h2>
<p>Open <a href="examples.html#where-did-the-time-go"><code>examples/latency</code></a> in the qq checkout. In <code>main.qq</code>, put the cursor on <code>summarize</code>.</p>
<ul><li>Press <kbd>F12</kbd> to jump to the definition in <code>report.qq</code>. Press <kbd>Shift+F12</kbd> to see its callers.</li>
<li>Use <strong>Go to Symbol in Workspace</strong> to find <code>summarize</code> with the file closed. Turn on inlay hints to see the inferred types.</li>
<li>Edit the <code>///</code> comment. Hover over the call in <code>main.qq</code> before saving. You’ll see the new text.</li>
<li>Press <kbd>F2</kbd> to rename a symbol. Preview the changes first. String lookups and <a href="stability.html#editor-refactoring-evolving">some names</a> need a manual edit.</li></ul>
<h2 id="tree-sitter">Tree-sitter</h2>
<p>The <a href="${repo}/tree/${version}/editors/tree-sitter-qq">qq grammar</a> includes queries for highlighting, indentation and symbol navigation. With Tree-sitter CLI 0.27.3, Node.js and a C compiler installed, run these commands from a qq checkout to inspect a syntax tree.</p>
${cmd('cd editors/tree-sitter-qq\ntree-sitter generate\ntree-sitter parse --grammar-path . ../../examples/latency/main.qq')}
<p>Use <code>qq check</code> for compiler diagnostics.</p>
<h2 id="troubleshooting">Troubleshooting</h2>
<div class="folds">
${fold('server','The language server won’t start',`<p>Check <strong>Output → qq</strong>. Set <code>qq.executablePath</code> to the absolute path of the compiler in User Settings, then run <strong>qq: Restart Language Server</strong>. For a source build, keep the matching <code>std/</code> beside <code>bin/</code>.</p>`)}
${fold('reader','The reading pane stopped updating',`<p>Finish the current expression and check the file size. Reading pauses on incomplete syntax and files over 128 KiB. Check <code>qq.readingStyle</code> if the pane is off.</p><p>To compare a saved file with <code>HEAD</code> in a terminal, run <code>qq view --style go --diff examples/frames.qq</code>. Use <code>python</code> or <code>js</code> for the other views.</p>`)}
</div>
<h2 id="development">Extension development</h2><div class="folds">
${fold('build-from-source','Build from source',`<p>Check out the tag matching <code>qq --version</code>. From <code>editors/vscode</code> with qq, Node.js, Python 3 and the VS Code CLI on your path, run the following commands.</p>${build}`)}
${fold('extension-test','Test the extension',`<p>From <code>editors/vscode</code>, run <code>npm ci</code> first. The test checks a compiler fix, diagnostics, hover, formatting and navigation back to the qq source.</p>${testing}`)}
</div>`
}

function guide({sections}) {
 const parser=cmd(highlight(sample(sections,'write-and-test-a-program','qq')))
 const rest=sections.slice(1).filter(s=>s.id!=='write-and-test-a-program')
 return `<div class="doc-top"><h1 id="${sections[0].id}">Language cheatsheet</h1><a href="ai.txt">Plain text</a></div>
<p>qq checks types and borrows at compile time. There are no lifetime annotations and no garbage collector.</p>
<h2 id="write-and-test-a-program">Write and test a program</h2>
<p>Save this as <code>sample.qq</code>. It reads a name and a time in milliseconds.</p>
${parser}
${cmd('qq check --json sample.qq\nqq test -t interp sample.qq\nqq run -t interp sample.qq')}
<p>The test passes and the program prints <code>db took 17ms</code>.</p>
<p><code>split_once</code> gives you two views into the original line. If there’s no <code>=</code>, <code>else badline</code> returns an error. If the time isn’t an unsigned integer, <code>?</code> passes <code>badint</code> back to the caller.</p>
<p>Run <code>qq ownership parse --json sample.qq</code> to see how <code>key</code> borrows from <code>line</code>.</p>
<p><code>main() int</code> returns the exit status. <code>exit(code)</code> and <code>os.exit(code)</code> stop the program immediately. Unhandled errors exit with status 1.</p>
${rest.map(s=>s.head+s.body).join('')}`
}

function article([first,...sections],title,intro) {
  return `<h1 id="${first.id}">${title}</h1>\n<p>${intro}</p>\n` +
    sections.map(s => s.head+s.body).join('')
}
function contributing({sections}) {
  return article(sections, 'Build qq from source',
    'Start with a Rust toolchain that supports the 2024 edition. The bootstrap compiler has no external Rust dependencies. Install Clang for C builds. To write a program, you can <a href="install.html">install qq</a> directly.') +
    '<p><a href="https://github.com/qq-core/qq-lang.com/tree/main/brand">qq logos and illustrations</a></p>'
}
function reference({sections}) {
  return article(sections, 'Language reference',
    'This page follows the compiler source. Run <code>qq --version</code> and use the specification for that release. See <a href="editor.html">editor setup</a> for the language server and syntax highlighting.')
}
function stability({sections}) {
  return article(sections, 'What’s stable in qq',
    'Stable interfaces can grow within a minor release. A breaking change requires a new minor version and a migration note. For source builds, keep the compiler and <code>std/</code> on the same revision.')
}

module.exports = {agents,editor,guide,contributing,reference,stability,examples:require('./examples.cjs')}
