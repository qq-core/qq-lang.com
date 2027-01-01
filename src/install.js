(() => {
  const setup = document.querySelector('.setup')
  const buttons = document.querySelectorAll('.setup [data-os]')
  const ci = document.getElementById('ci')
  const code = document.getElementById('commands')
  const snippets = [...document.querySelectorAll('#starter,#update-commands code')].map(el => [el, el.firstChild.data])
  const agentLink = document.getElementById('agent-install')
  const base = document.querySelector('base')
  const pages = ['install','learn','guide'].map(name => new URL(name+(base ? '/' : '.html'), document.baseURI).pathname)
  const links = [...document.links].filter(a => a.origin === location.origin && pages.includes(a.pathname))
  const guideCommand = document.getElementById('guide-command')
  const platform = (navigator.userAgentData?.platform || navigator.platform).toLowerCase()
  const mobile = /Android|iPad|iPhone|iPod/.test(navigator.userAgent) || (platform.startsWith('mac') && navigator.maxTouchPoints > 1)
  const labels = {macos:'macOS · Apple Silicon',linux:'Linux · x86-64 or ARM64',windows:'Windows x64 · PowerShell'}
  function detect() {
    if (mobile) return ''
    if (platform.startsWith('win')) return 'windows'
    if (platform.startsWith('mac')) return 'macos'
    if (/^linux( (x86_64|aarch64|arm64))?$/.test(platform)) return 'linux'
    return ''
  }
  const system = detect()
  const unix = '~/.qq/bin/qq'
  function command(text, compiler) {
    return text.replace(/^qq /gm, () => compiler+' ')
  }
  function guideCommands(compiler) {
    if (compiler === 'qq') return
    // Only the command text changes. Keep flag spans, links and word breaks.
    for (const block of document.querySelectorAll('article code.command,article code.language-sh,article :not(pre)>code')) {
      if (!block.textContent.startsWith('qq ')) continue
      const path = block.classList.contains('language-sh') ? unix : compiler
      for (const node of block.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) node.data = command(node.data, path)
      }
    }
  }
  let selected
  function show(save = false) {
    let usePath
    if (!save) {
      const params = new URLSearchParams(location.search)
      const requested = params.get('os')
      selected = Object.hasOwn(labels, requested) ? requested : ''
      usePath = params.get('mode') === 'ci'
      if (ci) ci.checked = usePath
    } else usePath = ci.checked
    // A shared link should carry the reader’s choice even on a matching system.
    const os = selected || system
    for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.os === os)
    const choice = new URLSearchParams()
    if (selected) choice.set('os', selected)
    if (usePath) choice.set('mode', 'ci')
    if (save) {
      const url = new URL(location.href)
      for (const key of ['os','mode']) {
        if (choice.has(key)) url.searchParams.set(key,choice.get(key))
        else url.searchParams.delete(key)
      }
      history.replaceState(history.state,'',url)
    }
    // Section links stay in this document. Other pages need only the install choices.
    for (const link of links) {
      if (link.hash && (location.pathname === link.pathname || location.pathname === link.pathname+'index.html')) {
        if (setup) link.href = new URL(link.hash,location.href)
      } else if (link.search || choice.size) link.search = choice
    }
    if (agentLink) {
      choice.set('mode','ci')
      agentLink.search = choice
    }
    const win = os === 'windows'
    const installed = win ? '& "$HOME\\.qq\\bin\\qq.exe"' : unix
    const compiler = usePath && os ? installed : 'qq'
    if (!setup) return guideCommands(compiler)
    const {version} = setup.dataset
    setup.querySelector('.shell').hidden = !os
    setup.querySelector('[role=status]').textContent = labels[os] || ''
    if (guideCommand) {
      guideCommand.parentElement.hidden = compiler === 'qq'
      guideCommand.textContent = compiler
      // Let a long PowerShell command wrap at the directory boundary.
      const bin = compiler.indexOf('\\bin')
      if (bin > 0) guideCommand.firstChild.splitText(bin).before(document.createElement('wbr'))
    }
    for (const [block, text] of snippets) {
      const container = block.closest('.shell,#update-commands')
      container.hidden = usePath && !os
      block.firstChild.data = command(text, compiler).replace(/^cd /m, win ? 'Set-Location ' : 'cd ')
    }
    const note = document.getElementById('setup-note')
    if (!os) {
      note.textContent = 'Choose the system you want to install on.'
      return
    }
    const commands = win
      ? `$url = "https://qq-lang.com/install.ps1"
$file = "$env:TEMP\\$([guid]::NewGuid()).ps1"
try {
  Invoke-WebRequest $url -UseBasicParsing -OutFile $file -ErrorAction Stop
  & $file -Version ${version} ${usePath ? '-Json' : '-ModifyPath'}
} finally {
  Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
}`
      : `sh -c '
  file=$(mktemp) || exit 1
  cleanup() { rm -f "$file"; }
  trap cleanup EXIT
  curl -qfsS https://qq-lang.com/install.sh -o "$file" &&
    sh "$file" --version ${version} ${usePath ? '--json' : '--modify-path'}
'`
    code.replaceChildren(...commands.split(/(\s+)/).map(word => {
      // Keep flags, PowerShell commands and the installer URL together when they fit.
      if (!word.includes('-')) return word
      const span = document.createElement('span')
      span.textContent = word
      return span
    }))
    const run = document.createElement('code')
    run.textContent = compiler + ' --version'
    const instruction = usePath ? 'Returns JSON and leaves PATH alone. Run ' :
      (win ? 'Adds qq to your user PATH.' : 'Updates your shell profile if supported.') + ' Open a new terminal and run '
    note.replaceChildren(instruction, run, '.')
    if (!usePath && !win) {
      const path = document.createElement('code')
      path.textContent = installed
      note.append(' If your shell can’t find qq, use ', path, ' in place of qq.')
    }
  }
  if (!setup) return show()
  ci.onchange = () => show(true)
  addEventListener('pageshow', event => { if (event.persisted) show() })
  addEventListener('popstate', () => show())
  if (agentLink) agentLink.onclick = event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    ci.checked = true
    show(true)
    ci.focus()
    setup.scrollIntoView({block:'center'})
  }
  for (const button of buttons) button.onclick = () => {
    selected = button.dataset.os
    show(true)
  }
  show()
  setup.hidden = false
})()
