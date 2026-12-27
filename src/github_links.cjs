const fs = require('node:fs')
const path = require('node:path')
const {execFileSync, spawnSync} = require('node:child_process')

const repository = '/qq-core/qq'
const routes = new Set(['actions','blob','commit','compare','issues','pull','raw','releases','tree','wiki'])
const roots = new Set(['actions','compare','issues','pull','releases','wiki'])

function files(root) {
  const out = []
  const visit = dir => {
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const file = path.join(dir,entry.name)
      if (entry.isDirectory()) visit(file)
      else if (/\.(?:html|js|md|txt|xml)$/.test(entry.name)) out.push(file)
    }
  }
  visit(root)
  return out
}

// Check file links against the commit in the URL. A shallow checkout can
// still build pages that refer to older revisions it did not download.
function sourcePaths(root, revision, release, allowUnresolved = true) {
  const checkout = fs.existsSync(path.join(root,'.git'))
  const options = {cwd:root,encoding:'utf8'}
  const shallow = checkout && execFileSync('git',['rev-parse','--is-shallow-repository'],options).trim() === 'true'
  const snapshots = new Map()
  return (ref, segments, type) => {
    const parts = segments.map(decodeURIComponent)
    if (parts.some(part => part === '.' || part === '..' || /[\/\\\0]/.test(part))) return false
    const file = parts.join('/')
    if (!file) return type === 'tree'
    if (!checkout) {
      const archiveTag = revision === release && ref === 'refs/tags/'+release
      if (ref !== revision && !archiveTag) return allowUnresolved
      const stat = fs.statSync(path.join(root,file),{throwIfNoEntry:false})
      if (!stat) return false
      return type === 'tree' ? stat.isDirectory() : stat.isFile()
    }
    if (!snapshots.has(ref)) {
      const res = spawnSync('git',['rev-parse','--verify','--quiet','--end-of-options',ref+'^{commit}'],options)
      if (res.error) throw res.error
      if (res.status === 1 && ref !== revision) snapshots.set(ref,shallow || ref === release ? null : new Map())
      else {
        if (res.status !== 0) throw new Error('Cannot resolve qq source revision '+ref)
        const tree = execFileSync('git',['ls-tree','-r','-t','-z',res.stdout.trim()],options)
        const entries = tree.split('\0').filter(Boolean).map(entry => {
          const tab = entry.indexOf('\t')
          return [entry.slice(tab+1),entry.slice(0,tab).split(' ')[1]]
        })
        snapshots.set(ref,new Map(entries))
      }
    }
    const entries = snapshots.get(ref)
    return entries === null ? allowUnresolved : entries.get(file) === type
  }
}

function releaseFiles(root, revision, release) {
  // An archive has no tag to distinguish release files from newer source.
  if (revision === release) return () => false
  const has = sourcePaths(root,revision,release,false)
  return file => has('refs/tags/'+release,file.split('/'),'blob')
}

function checkGitHubLinks(dir, root, revision, release) {
  const found = new Map()
  for (const file of files(dir)) {
    const text = fs.readFileSync(file,'utf8')
    for (const match of text.matchAll(/https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/qq-core\/qq(?![\w.-])(?:\/[^\s"'<>)]*)?/g)) {
      found.set(match[0].replace(/[.,]$/,''),file)
    }
  }
  const hasPath = sourcePaths(root,revision,release)
  for (const [link,file] of found) {
    const url = new URL(link)
    const parts = url.pathname.slice(repository.length).split('/').filter(Boolean)
    const github = url.hostname === 'github.com'
    if (github && !parts.length) continue
    const [route,encodedRef,...segments] = github ? parts : ['raw',...parts]
    const ref = encodedRef && decodeURIComponent(encodedRef)
    const validRoute = routes.has(route) && (ref || roots.has(route))
    const kind = route === 'tree' ? 'tree' : route === 'blob' || route === 'raw' ? 'blob' : null
    if (!validRoute || (kind && !hasPath(ref,segments,kind))) {
      throw new Error(`Broken qq GitHub URL in ${file}: ${link}`)
    }
  }
  return found.size
}

module.exports = {checkGitHubLinks, releaseFiles, sourcePaths}
