const fs = require('node:fs')
const path = require('node:path')
const {execFileSync,spawnSync} = require('node:child_process')

const packages = {
  zed: {
    name:'Zed', dir:'zed', files:['extension.toml','build.py'],
    debug:{file:'debug_adapter_schemas/qq.json', heading:'Debug', label:'Zed’s built-in debugger'},
    setup:`<p>Install Python 3, Node.js, Tree-sitter, wit-bindgen and the WASI SDK. From your qq checkout, run <code>python3 editors/zed/build.py --sdk /path/to/wasi-sdk</code>.</p>
<p>Quit Zed. Copy <code>editors/zed/dist/qq</code> into Zed’s installed extensions directory as <code>qq</code>. On Linux the bundle goes in <code>~/.local/share/zed/extensions/installed/qq</code>. Put <code>qq</code> on <code>PATH</code>, then restart Zed and open a <code>.qq</code> file in a trusted project.</p>`
  },
  neovim: {
    name:'Neovim', dir:'nvim', files:['lua/qq/init.lua'],
    debug:{file:'lua/qq/dap.lua', heading:'Debugging', label:'Neovim with nvim-dap'},
    setup:`<p>Put <code>qq</code> on <code>PATH</code>. In Neovim 0.11 or later, point lazy.nvim at <code>editors/nvim</code> in your qq checkout. The setup guide also covers <code>vim.pack</code> on Neovim 0.12 or later.</p>
<p>Open a <code>.qq</code> file. Press <kbd>K</kbd> on a name for hover or run <code>:QqCheck</code> to list diagnostics.</p>`
  },
  'sublime-text': {
    name:'Sublime Text', dir:'sublime', files:['qq.sublime-syntax','.python-version'],
    debug:{file:'plugin.py', heading:'Edit and debug', label:'Sublime Debugger'},
    setup:`<p>In Sublime Text 4, choose <strong>Preferences → Browse Packages</strong>. Copy <code>editors/sublime</code> there as <code>LSP-qq</code>, including <code>.python-version</code>. Restart and open a <code>.qq</code> file for highlighting and indentation.</p>
<p>Put <code>qq</code> on Sublime Text’s <code>PATH</code> to run files. Install LSP 2.11 or later for diagnostics and navigation.</p>`
  }
}

const printers = ['qq_debug.py','qq_gdb.py','qq_lldb.py']
const editorFile = (id, file) => 'editors/'+packages[id].dir+'/'+file
const taggedFile = (root, version, file) => execFileSync('git',['show','refs/tags/'+version+':'+file],{cwd:root})

function sdkHasFormatters(root, version, qq) {
  const dir = path.resolve(fs.realpathSync(qq),'../../share/qq/debug')
  return printers.every(name => {
    const installed = path.join(dir,name)
    if (!fs.statSync(installed,{throwIfNoEntry:false})?.isFile()) return false
    const source = taggedFile(root,version,'editors/vscode/'+name)
    return fs.readFileSync(installed).equals(source)
  })
}

function vsixHasDebugger(contributes) {
  const commands = new Set(contributes?.commands?.map(entry => entry.command))
  return contributes?.debuggers?.some(entry => entry.type === 'qq') === true &&
    commands.has('qq.debugFile') && commands.has('qq.debugTest')
}

function releaseEditors(has, root, version, qq) {
  const dap = has('selfhost/src/cli_dap.qq') && has('docs/debugging.md') &&
    spawnSync(qq,['help','dap'],{cwd:root,stdio:'ignore',timeout:5000}).status === 0
  const manifest = 'editors/vscode/package.json'
  const {engines,contributes} = has(manifest) ? JSON.parse(taggedFile(root,version,manifest)) : {}
  const formatters = printers.every(file => has('editors/vscode/'+file))
  const ids = Object.keys(packages).filter(id => ['README.md',...packages[id].files].every(file => has(editorFile(id,file))))
  return {
    packages: ids,
    debugPackages: dap ? ids.filter(id => {
      const {file,heading} = packages[id].debug
      return has(editorFile(id,file)) && taggedFile(root,version,editorFile(id,'README.md'))
        .toString('utf8').split(/\r?\n/).includes('## '+heading)
    }) : [],
    guide: has('editors/README.md'),
    iconTheme: has('editors/vscode/media/qq-icon-theme.json'),
    queries: ['folds','locals','textobjects'].every(name => has('editors/tree-sitter-qq/queries/'+name+'.scm')),
    formatters,
    sdkFormatters: formatters && sdkHasFormatters(root,version,qq),
    dap,
    vscodeMinimum: /^\^(\d+\.\d+\.\d+)$/.exec(engines?.vscode)?.[1],
    vscodeDebug: dap && has('editors/vscode/debug.js') && vsixHasDebugger(contributes)
  }
}

function joinLinks(links) {
  return links.length === 1 ? links[0] : links.slice(0,-1).join(', ')+' and '+links.at(-1)
}

function packageLinks({packages: ids}) {
  const links = ids.map(id => `<a href="editor.html#${id}">${packages[id].name}</a>`)
  return links.length ? `<p>Get the source packages for ${joinLinks(links)}.</p>` : ''
}

function debugPackageLinks({debugPackages: ids}, repo, version) {
  const links = ids.map(id => {
    const {heading,label} = packages[id].debug
    const anchor = heading.toLowerCase().replaceAll(' ','-')
    return `<a href="${repo}/blob/${version}/${editorFile(id,'README.md')}#${anchor}">${label}</a>`
  })
  return links.length ? `<p>See how to set up ${joinLinks(links)}.</p>` : ''
}

function packageSections({packages: ids,guide}, repo, version) {
  if (!ids.length) return ''
  const index = guide ? ` <a href="${repo}/blob/${version}/editors/README.md">Compare editor features</a>.` : ''
  return `<h2 id="other-editors">Other editors</h2>
<p>Use the source from the tag that matches <code>qq --version</code>.${index}</p>
${ids.map(id => {
    const {name,setup} = packages[id]
    return `<h3 id="${id}">${name}</h3>
${setup}
<p><a href="${repo}/blob/${version}/${editorFile(id,'README.md')}">${name} setup</a></p>`
  }).join('\n')}`
}

function debugLink({dap,vscodeDebug}, version, page = 'editor.html') {
  if (vscodeDebug) return `<a href="${page}#vscode-debug">Debug a file or test in VS Code</a> on Linux.`
  const need = 'VS Code debug commands need a compiler with <code>qq dap</code> and a matching VSIX with debugger support.'
  if (dap) return `On Linux, use <a href="${page}#debug-adapter"><code>qq dap</code></a> to debug from your editor. ${need}`
  return `On Linux, <a href="${page}#debugging">debug from a terminal with LLDB</a>. VS Code debugging is unavailable with the ${version} downloads. To try it, build a compiler with <code>qq dap</code> and a matching VSIX.`
}

module.exports = {releaseEditors, packageLinks, packageSections, debugLink, debugPackageLinks}
