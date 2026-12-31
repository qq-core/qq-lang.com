const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

module.exports = (root, intercept) => {
  const hosted = fs.existsSync(path.join(root,'out','.preview')) ? 'preview' : 'public'
  const server = http.createServer((req,res) => respond(req,res,root,hosted,intercept))
  server.hosted = hosted
  return server
}

function respond(req,res,root,hosted,intercept) {
  const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  if (intercept?.(pathname,res)) return
  const directory = pathname.startsWith('/offline/') ? 'out' : hosted
  const name = directory === 'out' ? pathname.slice(9) : pathname.endsWith('/') ? pathname+'index.html' : pathname
  const file = path.resolve(root,directory,'.'+(name.startsWith('/') ? name : '/'+name))
  if (!file.startsWith(path.join(root,directory)+path.sep) || !fs.existsSync(file)) {
    res.writeHead(404).end()
    return
  }
  const type = {
    '.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml',
    '.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'
  }[path.extname(file)]
  res.setHeader('Content-Type',type || 'application/octet-stream')
  res.end(fs.readFileSync(file))
}
