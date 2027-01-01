(() => {
  const setup = document.querySelector('.setup')
  const {version} = setup.dataset
  const buttons = [...setup.querySelectorAll('[data-os]')]
  const ci = document.getElementById('ci')
  const code = document.getElementById('commands')
  const snippets = [...document.querySelectorAll('#starter,#update-commands code')].map(el => [el, el.firstChild.data])
  const agentLink = document.getElementById('agent-install')
  const base = document.querySelector('base')
  const guide = new URL(base ? 'install/' : 'install.html', document.baseURI)
  const links = [...document.links].filter(a => a.origin === guide.origin && a.pathname === guide.pathname)
  const guideCommand = document.getElementById('guide-command')
  const firstProgram = document.getElementById('first-program')
  const onGuide = location.pathname === guide.pathname || location.pathname === guide.pathname+'index.html'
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
  let selected
  function show(save = false) {
    if (!save) {
      const params = new URLSearchParams(location.search)
      const requested = params.get('os')
      selected = Object.hasOwn(labels, requested) ? requested : ''
      ci.checked = params.get('mode') === 'ci'
    }
    // A shared link should carry the reader’s choice even on a matching system.
    const os = selected || system
    for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.os === os)
    const choice = new URLSearchParams()
    if (selected) choice.set('os', selected)
    if (ci.checked) choice.set('mode', 'ci')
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
      if (onGuide && link.hash) link.href = new URL(link.hash,location.href)
      else link.search = choice
    }
    if (firstProgram) firstProgram.search = choice
    if (agentLink) {
      choice.set('mode','ci')
      agentLink.search = choice
    }
    setup.querySelector('.shell').hidden = !os
    setup.querySelector('[role=status]').textContent = labels[os] || ''
    const win = os === 'windows'
    const installed = win ? '& "$HOME\\.qq\\bin\\qq.exe"' : '~/.qq/bin/qq'
    const compiler = ci.checked && os ? installed : 'qq'
    if (guideCommand) {
      guideCommand.parentElement.hidden = compiler === 'qq'
      guideCommand.textContent = compiler
      // Let a long PowerShell command wrap at the directory boundary.
      const bin = compiler.indexOf('\\bin')
      if (bin > 0) guideCommand.firstChild.splitText(bin).before(document.createElement('wbr'))
    }
    for (const [block, text] of snippets) {
      const container = block.closest('.shell,#update-commands')
      container.hidden = ci.checked && !os
      block.firstChild.data = text.replace(/^qq /gm, () => compiler+' ').replace(/^cd /m, win ? 'Set-Location ' : 'cd ')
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
  & $file -Version ${version} ${ci.checked ? '-Json' : '-ModifyPath'}
} finally {
  Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
}`
      : `sh -c '
  file=$(mktemp) || exit 1
  cleanup() { rm -f "$file"; }
  trap cleanup EXIT
  curl -qfsS https://qq-lang.com/install.sh -o "$file" &&
    sh "$file" --version ${version} ${ci.checked ? '--json' : '--modify-path'}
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
    const instruction = ci.checked ? 'Returns JSON and leaves PATH alone. Run ' :
      (win ? 'Adds qq to your user PATH.' : 'Updates your shell profile if supported.') + ' Open a new terminal and run '
    note.replaceChildren(instruction, run, '.')
    if (!ci.checked && !win) {
      const path = document.createElement('code')
      path.textContent = installed
      note.append(' If your shell can’t find qq, use ', path, ' in place of qq.')
    }
  }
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
