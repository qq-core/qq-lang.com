const fs = require('node:fs')
const path = require('node:path')

const base = 'https://github.com/qq-core/qq'
const routes = new Set(['actions','blob','commit','compare','issues','pull','raw','releases','tree','wiki'])
const roots = new Set(['actions','compare','issues','pull','releases','wiki'])

function files(root) {
  const out = []
  const visit = dir => {
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const file = path.join(dir,entry.name)
      if (entry.isDirectory()) visit(file)
      else if (/\.(?:html|js|txt|xml)$/.test(entry.name)) out.push(file)
    }
  }
  visit(root)
  return out
}

function checkGitHubLinks(root) {
  const found = new Set()
  for (const file of files(root)) {
    const text = fs.readFileSync(file,'utf8')
    for (const match of text.matchAll(/https:\/\/github\.com\/qq-core\/qq(?:\/[^\s"'<>)]*)?/g)) {
      found.add(match[0].replace(/[.,]$/,''))
    }
  }
  for (const link of found) {
    const url = new URL(link)
    const rest = url.pathname.slice('/qq-core/qq'.length)
    if (!rest || rest === '/') continue
    const parts = rest.split('/').filter(Boolean)
    if (!routes.has(parts[0]) || (parts.length < 2 && !roots.has(parts[0])) || (parts.length >= 2 && parts[1].length === 0)) {
      throw new Error(`Broken qq GitHub URL in ${root}: ${link}`)
    }
  }
  return found.size
}

module.exports = {checkGitHubLinks}
