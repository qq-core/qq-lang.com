const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {ownershipGuide,samples,changes} = require('../src/ownership-guide.cjs')
const {examples,sizeChange} = require('../src/language-guide.cjs')

const [compiler,std] = process.argv.slice(2)
assert(compiler && std,'Usage: node play/ownership-guide.cjs QQ STD')
const borrowing = 'borrowing-and-views'
const effects = 'effects-and-capabilities'
const chapters = [borrowing,'ownership-and-cleanup',effects,'trust-and-auditing','concurrency-and-send-sync']
const sections = {[borrowing]:'split-a-slice-for-a-call',[effects]:'follow-an-effect-through-a-call'}
const edition = (names,withSections) => ({byFile:new Map(names.map(name=>
  ['docs/book/'+name+'.md',{slug:'book-'+name,toc:withSections && sections[name] ? [{id:sections[name]}] : []}]))})
function chapterLinks(book) {
  return [...ownershipGuide(book).matchAll(/href="book-([a-z-]+)\.html(#[a-z-]+)?"/g)]
    .map(([,name,section=''])=>name+section)
}
assert.deepEqual(chapterLinks(null),[])
assert.deepEqual(chapterLinks(edition(chapters.slice(0,2),false)),[borrowing,chapters[1],borrowing])
assert.deepEqual(chapterLinks(edition(chapters,true)),
  [borrowing,chapters[1],borrowing+'#'+sections[borrowing],effects+'#'+sections[effects],...chapters.slice(3)])
console.log('Ownership links use sections present in the selected edition')
const sample = examples.parser+'\n\n'+examples.missing
const sizeZero = examples.size.replace('width ?uint=none','width ?uint=0')
const programs = {sample,size:examples.size,sizeZero,times:examples.slow,strict:examples.slow.replace('>=','>'),...samples}
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'qq-ownership-guide-'))
const outputs = {
  sample:'db took 17ms',size:'12',sizeZero:'0',times:'2',strict:'1',
  borrowing:'Cocoa\nCocoa!',move:'Cocoa',disjoint:'13',effects:'42',concurrency:'5'
}
const repairOutputs = {
  [sizeChange.id]:outputs.size,'live-view':outputs.borrowing,'moved-buffer':'Cocoa\nCocoa',
  'overlapping-slices':outputs.disjoint,'missing-effect':outputs.effects,'sent-view':outputs.concurrency
}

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
function expectOutput(name,source,output) {
  const file = put(name,source)
  const check = call(file,['check'])
  assert.equal(check.status,0,check.stderr)
  const run = call(file,['run','-t','interp'])
  assert.equal(run.status,0,run.stderr)
  assert.equal(run.stdout.trimEnd(),output,name)
  console.log(name+' passed on interp')
}
try {
  for (const [name,source] of Object.entries(programs)) expectOutput(name,source,outputs[name])
  for (const [name,{error,source,repair}] of Object.entries({[sizeChange.id]:sizeChange,...changes})) {
    const check = call(put(name,source),['check'])
    assert.equal(check.status,1,check.stderr)
    assert(check.stderr.split(/\r?\n/).some(line=>line.endsWith(': '+error)),check.stderr)
    console.log(name+' rejected with '+error)
    expectOutput(name+'-repair',repair,repairOutputs[name])
  }
  for (const [input,failure] of [['bad',null],['db=slow','err=badint'],['db=17','assert failed']]) {
    const file = put('sample',sample.replace('parse("bad")','parse("'+input+'")'))
    const test = call(file,['test','-t','interp','--json'])
    assert.equal(test.status,failure ? 1 : 0,test.stdout+test.stderr)
    const {total,passed,cases} = JSON.parse(test.stdout)
    assert.equal(total,2)
    assert.equal(passed,failure ? 1 : 2)
    if (failure) assert(cases.find(t=>t.name==='missing separator').detail.startsWith(failure),test.stdout)
    console.log(input+' produced '+(failure || 'two passing tests'))
  }
} finally {
  fs.rmSync(temp,{recursive:true,force:true})
}
