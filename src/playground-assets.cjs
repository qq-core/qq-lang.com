const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {hash} = require('node:crypto')
const {spawnSync} = require('node:child_process')
const {run} = require('../play/worker.mjs')

function diagnosticsUseBytes(compiler) {
  const prefix = ' puts("é🍐"); '
  const {ok,stderr} = run({compiler,source:'main() uses io:\n'+prefix+'missing_name()\n'})
  const col = Number(/^main\.qq:2:(\d+): error\b/m.exec(stderr)?.[1])
  const bytes = Buffer.byteLength(prefix)+1, characters = [...prefix].length+1
  assert(!ok && (col === bytes || col === characters), 'Unexpected playground diagnostic column\n'+stderr)
  return col === bytes
}

// An open tab may still need its first download. Keep each compiler at the
// URL for its column format. The current worker is always run-worker.js.
// Each entry gives the byte count, local Git blob and the SHA-256 of the published bytes.
const published = {
  'compiler.wasm': [1792791,'c2bd1b1c5d6a3bc3790866e1ba6b6602aca6917b','48718769f813bf19701b2a06643209478befdc6d7df68f28262f4d898056a7e1'],
  'compiler-characters.wasm': [1973184,'61d04473fb428eaa08b1d5360647eebc2cb12c00','62958a988fe5512a6111af3467db564b12878048d15e52b28a59a022fddb26c1'],
  'worker.js': [8309,'6bd2c7e4c201f8335e8934bafae5f1f5e6e5ce9e','44e5ef7816320cf2ae71ab48353161d413fa38cfa8c5ebb204f33206e38e2056']
}

function priorFile(previous,name,size,blob,digest) {
  const file = path.join(previous,name)
  const existing = fs.lstatSync(file,{throwIfNoEntry:false})
  if (existing?.isFile() && existing.size === size) {
    const data = fs.readFileSync(file)
    if (hash('sha256',data) === digest) return data
  }
  const result = spawnSync('git',['cat-file','blob',blob],{
    cwd:__dirname, maxBuffer:size,
    env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:''}
  })
  if (result.status === 0 && hash('sha256',result.stdout) === digest) return result.stdout
  throw new Error('Missing verified '+name+' for open playground tabs. See Build in README.md.')
}

function retainPlaygroundFiles(site,previous) {
  for (const [name,[size,blob,digest]] of Object.entries(published)) {
    const file = path.join(site,name)
    if (fs.existsSync(file)) {
      // The old worker and byte-column compiler share one fixed interface.
      if (name !== 'compiler-characters.wasm') {
        assert.equal(hash('sha256',fs.readFileSync(file)),digest,'Use a new URL for the replacement '+name)
      }
      continue
    }
    fs.writeFileSync(file,priorFile(previous,name,size,blob,digest),{flag:'wx'})
  }
}

module.exports = {diagnosticsUseBytes,retainPlaygroundFiles}
