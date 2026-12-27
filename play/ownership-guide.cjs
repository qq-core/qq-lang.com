const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {samples} = require('../src/ownership-guide.cjs')

const [compiler,std] = process.argv.slice(2)
assert(compiler && std,'Usage: node play/ownership-guide.cjs QQ STD')
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'qq-ownership-guide-'))
const outputs = {borrowing:'Cocoa\nCocoa!',move:'Cocoa',disjoint:'13',effects:'42',concurrency:'5'}

function call(file,args) {
  const result = spawnSync(path.resolve(compiler),[...args,file],{
    cwd:temp,env:{...process.env,QQ_STD:path.resolve(std)},encoding:'utf8',timeout:30000
  })
  if (result.error) throw result.error
  assert.equal(result.signal,null,result.signal)
  return result
}
function put(name,text) {
  const file = name+'.qq'
  fs.writeFileSync(path.join(temp,file),text+'\n')
  return file
}
try {
  for (const [name,source] of Object.entries(samples)) {
    const file = put(name,source)
    const check = call(file,['check'])
    assert.equal(check.status,0,check.stderr)
    const run = call(file,['run','-t','interp'])
    assert.equal(run.status,0,run.stderr)
    assert.equal(run.stdout.trimEnd(),outputs[name],name)
    console.log(name+' passed on interp')
  }
  const edits = {
    'live-view':['E130',samples.borrowing.replace(' puts(view)\n buf.push("!")',' buf.push("!")\n puts(view)')],
    'moved-buffer':['E123',samples.move+'\n puts(name)'],
    'overlapping-slices':['E132',samples.disjoint.replace('cells[split..]','cells[..split]')],
    'missing-effect':['E105',samples.effects.replace('main() uses io:','main():')],
  }
  for (const [name,[code,source]] of Object.entries(edits)) {
    const check = call(put(name,source),['check'])
    assert.equal(check.status,1,check.stderr)
    assert(check.stderr.includes('error['+code+']:'),check.stderr)
    console.log(name+' rejected with '+code)
  }
} finally {
  fs.rmSync(temp,{recursive:true,force:true})
}
