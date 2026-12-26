const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

module.exports = (root, intercept) => http.createServer((req,res) => {
  const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  if (intercept?.(pathname,res)) return
  const directory = pathname.startsWith('/offline/') ? 'out' : 'public'
  const name = directory === 'out' ? pathname.slice(9) : pathname.endsWith('/') ? pathname+'index.html' : pathname
  const file = path.resolve(root,directory,'.'+(name.startsWith('/') ? name : '/'+name))
  if (!file.startsWith(path.join(root,directory)+path.sep) || !fs.existsSync(file)) {
    res.writeHead(404).end()
    return
  }
  const type = {'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]
  res.setHeader('Content-Type',type || 'application/octet-stream')
  res.end(fs.readFileSync(file))
})
