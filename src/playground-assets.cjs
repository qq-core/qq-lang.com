const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {run} = require('../play/worker.mjs')

function diagnosticsUseBytes(compiler) {
  const prefix = ' puts("é🍐"); '
  const {ok,stderr} = run({compiler,source:'main() uses io:\n'+prefix+'missing_name()\n'})
  const col = Number(/^main\.qq:2:(\d+): error\b/m.exec(stderr)?.[1])
  const bytes = Buffer.byteLength(prefix)+1, characters = [...prefix].length+1
  assert(!ok && (col === bytes || col === characters), 'Unexpected playground diagnostic column\n'+stderr)
  return col === bytes
}

function markColumns(compiler, name) {
  // An empty Wasm custom section names the diagnostic format of this binary.
  const bytes = Buffer.from(name)
  return Buffer.concat([compiler,Buffer.of(0,bytes.length+1,bytes.length),bytes])
}

// A tab can have just the compiler cached. Its sixth import used to select
// the checking mode. Supply the default only for that exact import list.
async function previousTab({data}) {
  const imports = WebAssembly.Module.imports(data.compiler).map(({module,name,kind}) => [module,name,kind])
  if (imports.length === 7 && self.crypto.subtle) {
    const bytes = new TextEncoder().encode(JSON.stringify(imports))
    const hash = await crypto.subtle.digest('SHA-256',bytes)
    const hex = Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
    if (hex === '89009b9973ab0a1b498e88963121275e8c8c69ea18e5474c9b3e28dfb458ffe5') {
      return reply(data,imports[5][1])
    }
  }
  reply(data)
}

function previousFiles(site, compiler, worker) {
  assert(diagnosticsUseBytes(compiler),'Older tabs need UTF-8 byte columns')
  const bytes = markColumns(compiler,'qq.byte-columns')
  fs.writeFileSync(path.join(site,'compiler.wasm'),bytes)
  fs.writeFileSync(path.join(site,'worker.js'),worker+'\nself.onmessage = '+previousTab+'\n')
}

module.exports = {diagnosticsUseBytes,markColumns,previousFiles}
