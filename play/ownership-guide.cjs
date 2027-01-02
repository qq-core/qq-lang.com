const assert = require('node:assert/strict')
const {execFileSync,spawnSync} = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {lexer} = require('marked')
const {shortMessage,compressed,standaloneVendor} = require('../src/guides.cjs')
const {samples,changes,borrowedField,delayTest,lastPassenger} = require('../src/ownership-guide.cjs')
const {examples,modules,moduleFiles,lineSource,lineView,exampleFile,packageExample,challenges,invalidTime,docExample,testCommands,projectBuild} = require('../src/language-guide.cjs')

const [compiler,std,mode] = process.argv.slice(2)
assert(compiler && std && (mode === undefined || mode === '--standalone-vendor') && process.argv.length <= 5,
  'Usage: node play/ownership-guide.cjs QQ STD [--standalone-vendor]')
const reader = examples.parser+'\n'+examples.read
const sample = reader+'\n'+examples.tests
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'qq-ownership-guide-'))
const qq = path.resolve(compiler)
const qqEnv = {...process.env,QQ_STD:path.resolve(std),QQ_CACHE:path.join(temp,'cache')}
const native = process.platform==='linux' && process.arch==='x64' && spawnSync('clang',['--version']).status===0
const outputs = {borrowing:'Cocoa\nCocoa!',move:'Cocoa',disjoint:'13',effects:'42',label:'42',concurrency:'5',sharing:'Cocoa\n5',boarding:'2',wake:'0\nwake'}
const repairOutputs = {
  'read-only-slice':'17\ndb',
  'size-without-type':'db\n17','missing-arm':'fast','parse-a-number':'17',
  'inferred-owner':outputs.borrowing,'live-view':outputs.borrowing,'borrowed-field':'db\n17\ndb=170',
  'deferred-view':'ready\nCocoa!','returned-view':'Cocoa','moved-buffer':'Cocoa\nCocoa','keep-the-buffer':'Cocoa',
  'overlapping-slices':outputs.disjoint,'missing-effect':outputs.effects,'interface-effect':outputs.label,
  'sent-view':outputs.concurrency,'worker-result':'Cocoa'
}

function call(args,cwd=temp,input) {
  const result = spawnSync(qq,args,{cwd,input,env:qqEnv,encoding:'utf8',timeout:30000})
  if (result.error) throw result.error
  assert.equal(result.signal,null,result.signal)
  return result
}
function success(args,cwd) {
  const result = call(args,cwd)
  assert.equal(result.status,0,result.stdout+result.stderr)
  return result.stdout
}
function put(file,text,cwd=temp) {
  fs.writeFileSync(path.join(cwd,file),text+'\n')
  return file
}
function expectOutput(name,file,source,output,target='interp') {
  put(file,source)
  success(['check',file])
  if (target==='native' && !native) {
    console.log(name+' checked only. Running the C example needs x86-64 Linux and Clang.')
    return
  }
  assert.equal(success(['run','-t',target,file]).trimEnd(),output,name)
  console.log(name+' passed on '+target)
}
function expectRunError(file,source,tag) {
  const result = call(['run','-t','interp',put(file,source)])
  assert.equal(result.status,1,result.stdout+result.stderr)
  assert.equal(result.stdout,'','The error returns before the first print')
  assert(result.stderr.includes(`returned error '${tag}'`),result.stderr)
}
function expectBounds(file,source) {
  success(['check',put(file,source)])
  const result = call(['run','-t','interp',file])
  assert.equal(result.status,1,result.stdout)
  assert.match(result.stderr,/trap 5 \(bounds\)/)
}
function expectModules() {
  fs.mkdirSync(path.join(temp,'modules'))
  put(moduleFiles.timing,modules.timing)
  expectOutput('sibling module',moduleFiles.main,modules.main,'db')
  expectOutput('fast sibling module',moduleFiles.main,modules.main.replace('ms=25','ms=17'),'')
  put(moduleFiles.timing,modules.timing.replace('slow(','_slow('))
  expectError('private function',moduleFiles.main,modules.main.replace('timing.slow','timing._slow'),
    "error[E113]: '_slow' is private to module 'timing'")
  const shared = modules.timing.replace('slow(','pkg slow(')
  put(moduleFiles.timing,shared)
  expectOutput('same package',moduleFiles.main,modules.main,'db')
  const caller = 'import modules/timing\n'+modules.main
  expectError('separate package','caller.qq',caller,"error[E113]: 'slow' is private to package of 'timing'")
  put(moduleFiles.timing,modules.timing)
  expectOutput('public function','caller.qq',caller,'db')
  success(['init','timings'])
  fs.mkdirSync(path.join(temp,'timings/src/modules'))
  put('timings/src/'+moduleFiles.timing,shared)
  expectOutput('project subfolder','timings/src/caller.qq',caller,'db')
}
function expectLines(name,source) {
  expectOutput(name,moduleFiles.lines,source,'1\n0\n2')
  const fromFile = source.replace(lineSource.text,lineSource.stdin)
  const result = call(['run','-t','interp',put(moduleFiles.lines,fromFile)],temp,'Ada\n\nJo')
  assert.equal(result.status,0,result.stdout+result.stderr)
  assert.equal(result.stdout.trimEnd(),'3\n0\n2',name+' from standard input')
}
function expectTests(file,source,count,failure,flags=['-t','interp']) {
  const test = call(['test',...flags,'--json',put(file,source)])
  assert.equal(test.status,failure ? 1 : 0,test.stdout+test.stderr)
  const {total,passed,cases} = JSON.parse(test.stdout)
  assert.equal(total,count)
  assert.equal(passed,failure ? count-1 : count)
  if (failure) {
    const [label,detail] = failure
    assert(cases.find(t=>t.name===label)?.detail.startsWith(detail),test.stdout)
  }
  console.log(file+' produced '+(failure ? failure[1] : count+' passing tests'))
  return cases
}
function expectPacket() {
  const guide = fs.readFileSync(path.resolve(std,'../llms.txt'),'utf8')
  const tokens = lexer(guide)
  const task = tokens.findIndex(t=>t.type==='heading' && t.text==='First task')
  assert(task>=0,'Expected First task in llms.txt')
  const reader = tokens.slice(task+1).find(t=>t.type==='heading' || (t.type==='code' && t.lang==='qq'))
  assert.equal(reader?.type,'code','Expected a qq listing in First task')
  const frame = reader.text+'\n'
  expectTests('frame.qq',frame+shortMessage.replace('\\x03','\\x02'),2,['short message','assert failed'])
  expectTests('frame.qq',frame+shortMessage,2)
  const view = JSON.parse(success(['ownership','payload','--json','frame.qq']))
  assert.deepEqual(view.return_from,['packet'])
  success(['check','--warn-leaks','--dead','frame.qq'])
  success(['test','-t','interp','--strict-borrows','frame.qq'])
}
function expectError(name,file,source,error) {
  const check = call(['check',put(file,source)])
  assert.equal(check.status,1,check.stderr)
  assert(check.stderr.split(/\r?\n/).some(line=>line.endsWith(': '+error)),check.stderr)
  console.log(name+' rejected with '+error)
}
function expectChallenge(name,{file=exampleFile,source,error,repair,target}) {
  expectError(name,file,source,error)
  expectOutput(name+'-repair',file,repair,repairOutputs[name],target)
}
function expectVendorRefresh(root,app,locked) {
  const vendor = ['vendor']
  const dir = path.join(root,'vendor','units')
  const lock = () => fs.readFileSync(path.join(root,'qq.lock'),'utf8')
  const copy = folder => fs.readFileSync(path.join(folder,'vendor/units/src/lib.qq'),'utf8')
  const before = lock(), saved = copy(app)
  for (const args of [locked,vendor]) {
    const stale = call(args,root)
    assert.equal(stale.status,1,stale.stderr)
    assert.match(stale.stderr,/\bvendor_drift:units\b/)
    assert.equal(copy(root),saved)
    assert.equal(lock(),before)
  }
  fs.renameSync(dir,path.join(temp,'saved-units'))
  success(vendor,root)
  success(locked,root)
  assert.equal(lock(),before)
  assert.equal(copy(root),packageExample.library+'\n')
  assert.equal(copy(app),saved)
  console.log('Saving the old copy before running qq vendor fixed vendor_drift:units.')
}
function expectNativePackage() {
  if (!native) return
  success(['init','bridge'],temp)
  const app = path.join(temp,'bridge')
  fs.mkdirSync(path.join(app,'include'))
  const {header,bridge,caller,link} = packageExample
  put('include/config.h',header,app)
  put('src/bridge.c',bridge,app)
  put('src/main.qq',caller,app)
  fs.appendFileSync(path.join(app,'qq.toml'),'\n'+link+'\n')
  const run = () => success(['run','-t','native'],app).trimEnd()
  assert.equal(run(),'8080')
  put('include/config.h',header.replace('8080','8081'),app)
  assert.equal(run(),'8081')
  const [inputs] = JSON.parse(success(['safety','--json','src/main.qq'],app)).native_link
  assert.deepEqual(inputs.c_sources,['src/bridge.c'])
  assert.deepEqual(inputs.include_dirs,['include'])
  console.log('The bundled C function returned the new port after a header edit.')
}
function expectLocalEdits(number) {
  const root = path.join(temp,'packages')
  const units = path.join(root,'units'), app = path.join(root,'demo')
  fs.mkdirSync(root)
  success(['init','--lib','units'],root)
  success(['init','demo'],root)
  const manifest = () => fs.readFileSync(path.join(app,'qq.toml'),'utf8')
  const lock = path.join(app,'qq.lock')
  const add = ['add','../units']
  const locked = ['sync','--locked']
  const run = () => success(['run','-t','interp'],app).trimEnd()
  const info = () => JSON.parse(success(['info','units','--json'],app))
  function writeExample(name) {
    const rename = code => code.replaceAll('kib(',name+'(')
    put('src/lib.qq',rename(packageExample.library),units)
    put('src/main.qq',rename(packageExample.app),app)
  }
  writeExample('kib')
  success(['t','-t','interp'],units)
  const before = manifest()
  const preview = JSON.parse(success([...add,'--dry-run','--json'],app))
  assert.equal(preview.dry,true)
  assert.equal(manifest(),before)
  assert(!fs.existsSync(lock))
  success(add,app)
  assert.equal(run(),'2048')
  const added = info()
  assert.match(added.sha256,/^[a-f0-9]{64}$/)
  assert.equal(added.sha256,preview.pkgs[0].sha256)
  const original = fs.readFileSync(lock,'utf8')
  // On a second machine the local source is there but the cache is empty.
  fs.renameSync(qqEnv.QQ_CACHE,path.join(temp,'first-cache'))
  assert.equal(run(),'2048')
  const check = [...locked,'--json']
  const missing = call(check,app)
  assert.equal(missing.status,1,missing.stderr)
  assert.equal(JSON.parse(missing.stdout).err,'cache_missing')
  assert(JSON.parse(success(['sync','--json'],app)).ok)
  assert.equal(fs.readFileSync(lock,'utf8'),original)
  assert(JSON.parse(success(check,app)).ok)
  console.log('The local app ran with an empty cache. Sync restored the cache without changing the lockfile.')

  writeExample('kib_to_bytes')
  assert.equal(run(),'2048')
  const stale = call(locked,app)
  assert.equal(stale.status,1,stale.stderr)
  assert.match(stale.stderr,/\bdrift:units\b/)
  assert.equal(fs.readFileSync(lock,'utf8'),original)
  success(['t','-t','interp'],units)
  success(add,app)
  assert(JSON.parse(success(check,app)).ok)
  const refreshed = info()
  assert.notEqual(refreshed.sha256,added.sha256)
  assert(refreshed.sigs.some(sig=>sig.startsWith('lib.kib_to_bytes(')))
  console.log('The app used the renamed function before the lockfile changed. Adding units again fixed drift:units.')

  const memberLock = fs.readFileSync(lock,'utf8')
  function expectRootLock(hash) {
    const file = path.join(root,'qq.lock')
    assert(fs.existsSync(file),'Expected a lockfile in the workspace root')
    assert(fs.readFileSync(file,'utf8').includes(hash))
  }
  success(['vendor'],app)
  const saved = path.join(temp,'library')
  const copy = path.join(app,'vendor','units')
  const aside = path.join(temp,'copy')
  function expectMissing(result) {
    assert.equal(result.status,1,result.stderr)
    assert.match(JSON.parse(result.stdout).err,/^missing:/)
  }
  function expectMissingApp() {
    const absent = call(['run','-t','interp'],app)
    assert.equal(absent.status,1,absent.stderr)
    assert.match(absent.stderr,/missing:/)
  }
  fs.renameSync(units,saved)
  const cache = qqEnv.QQ_CACHE
  qqEnv.QQ_CACHE = path.join(temp,'offline')
  // Some development builds supported offline use before the version changed.
  const needsLocal = mode !== '--standalone-vendor' && !standaloneVendor(number)
  const offline = call(check,app)
  if (needsLocal) {
    expectMissing(offline)
    expectMissingApp()
    console.log('The offline check needs the local folder even with vendor/units.')
  } else {
    assert.equal(offline.status,0,offline.stderr)
    const {ok,n,cached,fetched} = JSON.parse(offline.stdout)
    assert.deepEqual([ok,n,cached,fetched],[true,1,1,0])
    assert.equal(run(),'2048')
    console.log('The offline check and app used vendor/units without the local folder.')
  }
  expectMissing(call(['sync','--json'],app))
  qqEnv.QQ_CACHE = cache
  fs.renameSync(copy,aside)
  expectMissing(call(check,app))
  expectMissingApp()
  assert.equal(fs.readFileSync(lock,'utf8'),memberLock)
  fs.renameSync(aside,copy)
  fs.renameSync(saved,units)
  success(check,app)
  put('qq.toml',packageExample.workspace,root)
  success(['sync'],root)
  expectRootLock(refreshed.sha256)
  const tests = JSON.parse(success(['test','--workspace','-t','interp','--json'],root))
  assert.equal(tests.passed,1)
  assert.deepEqual(tests.cases?.map(test=>test.name),['two kibibytes'])
  success(['vendor'],root)
  writeExample('kib')
  success(add,app)
  expectRootLock(added.sha256)
  expectVendorRefresh(root,app,locked)
  assert.equal(fs.readFileSync(lock,'utf8'),memberLock)
  console.log('The workspace ran the library test. Adding units from demo updated only the root lockfile.')
}
try {
  expectPacket()
  expectOutput('complete frame','compressed.qq',compressed,'cocoa')
  const partial = compressed.replace(' reader.write(wire[4..],&out)?\n','')
  expectRunError('compressed.qq',partial,'badzstd')
  // The output stays the same when only the boundary is wrong.
  expectOutput('limit','limit.qq',examples.limit,'slow')
  for (const [comparison,line] of [['>20',4],['>=19',5]]) {
    const changed = examples.limit.replace('>=20',comparison)
    expectOutput('limit '+comparison,'limit.qq',changed,'slow')
    expectTests('limit.qq',changed,1,['at the limit','assert failed at limit.qq:'+line])
  }
  expectTests('limit.qq',examples.limit,1)
  const {doc,coverage:command} = testCommands(success(['test','--help']))
  if (doc) {
    const file = 'limit.qq'
    const source = docExample+'\n'+examples.limit
    const stale = source.replace('limit.slow(20)','limit.slow(19)')
    const run = (text,failure)=>expectTests(file,text,1,failure,['--doc'])
    assert.equal(run(source)[0].name,'example')
    run(stale,['example','assert failed at limit.qq:4'])
    assert.equal(expectTests(file,stale,1)[0].name,'at the limit')
  }
  expectChallenge('size-without-type',challenges['size-without-type'])
  expectChallenge('missing-arm',challenges['missing-arm'])
  expectOutput('slow variant','pace.qq',examples.pace.replace('pace(17)','pace(20)'),'slow')
  expectOutput('times','times.qq',examples.times,'2')
  const inferred = examples.times.replace('slow uint=0','slow=0')
  assert.notEqual(inferred,examples.times)
  expectOutput('inferred counter','times.qq',inferred,'2')
  expectOutput('steps','times.qq',inferred.replace(' print_u','  print_u'),'0\n1\n2')
  const inclusive = examples.index.replace('0..','0..=')
  expectOutput('first slow request','index.qq',examples.index,'1')
  expectOutput('early break','index.qq',inclusive,'1')
  expectBounds('index.qq',inclusive.replace('>=20','>=30'))
  expectOutput('no slow request','index.qq',examples.index.replace('>=20','>=30'),'')
  expectOutput('captured limit','count.qq',examples.count,'2')
  const raised = examples.count.replace('limit uint=20','limit uint=21')
  expectOutput('raised limit','count.qq',raised,'1')
  expectError('function pointer','count.qq',raised.replace('Fn(','fn('),
    "error[E108]: undefined identifier 'limit'. A 'fn' value cannot capture this binding. Use 'Fn' for a scoped closure")
  expectOutput('limit setting','limit-setting.qq',examples.fallback,'20')
  expectOutput('zero setting','limit-setting.qq',examples.fallback.replace('none','0'),'0')
  expectChallenge('read-only-slice',{
    file:'first.qq',source:examples.first.replace('xs const []T','xs []T'),
    error:"error[E114]: cannot coerce immutable 'const' array to mutable slice or 'bytes'",
    repair:examples.first
  })
  expectOutput('empty slice','first.qq',examples.first.replace('first(names)','first(names[..0])'),'17\nn/a')
  expectChallenge('parse-a-number',challenges['parse-a-number'])
  expectError('unhandled call','sample.qq',reader.replace('parse_u64(raw)?','parse_u64(raw)'),
    "error[E112]: unhandled error(s) 'badint': propagate with '?' or handle with 'catch'")
  expectError('undeclared error','sample.qq',reader.replace('|badint',''),
    "error[E104]: function 'parse' raises undeclared error(s): badint")
  for (const [input,output,failure] of [
    ['bad','missing =',null],['db=slow','invalid time','err=badint'],['db=17','17','assert failed']
  ]) {
    expectOutput('read '+input,'sample.qq',reader.replace('db=17',input),output)
    const source = sample.replace('parse("bad")','parse("'+input+'")')
    expectTests('sample.qq',source,2,failure && ['missing separator',failure])
  }
  const strictReader = reader.replace('parse_u64','parse_u64_strict')
  expectOutput('time with a separator','sample.qq',reader.replace('db=17','db=1_000'),'1000')
  expectOutput('digits only','sample.qq',strictReader.replace('db=17','db=1_000'),'invalid time')
  expectTests('sample.qq',strictReader+'\n'+examples.tests.replace('parse("bad")','parse("db=1_000")'),2,['missing separator','err=badint'])
  put('sample.qq',sample)
  const fields = examples.parser+'\n'+borrowedField
  expectOutput('parsed number','fields.qq',fields,repairOutputs['borrowed-field'])
  const lateKey = fields.replace(' puts(s.key)\n line.push("0")',' line.push("0")\n puts(s.key)')
  const copiedKey = lateKey.replace(' line.push',' key=str.buf_from(s.key)\n line.push').replace('puts(s.key)','puts(key)')
  expectChallenge('borrowed-field',{
    file:'fields.qq',source:lateKey,repair:copiedKey,
    error:"error[E130]: use of 's' invalidated by mutation of 'line'"
  })
  expectRunError('fields.qq',copiedKey.replace('db=17','bad'),'badline')
  expectRunError('fields.qq',copiedKey.replace('db=17','db=slow'),'badint')
  for (const [name,source] of Object.entries(samples)) expectOutput(name,exampleFile,source,outputs[name])
  expectChallenge('inferred-owner',{
    source:samples.borrowing.replace('view str=buf','view=buf'),
    error:"error[E123]: use of moved owning value 'buf'",
    repair:samples.borrowing.replace('view str=buf','view=buf.as_str()')
  })
  for (const [i,sum] of ['0','13','0'].entries()) {
    const split=samples.disjoint.replace('i uint=1','i uint='+i)
    if (i!==1) expectBounds(exampleFile,split)
    const guarded=split.replace('\n paint(','\n if i>0 && i<cells.len:\n  paint(')
    expectOutput('split at '+i,exampleFile,guarded,sum)
  }
  const worker = samples.concurrency.replace('Cocoa','Zoë Green')
  expectOutput('worker byte count',exampleFile,worker,'10')
  expectError('name after join',exampleFile,worker+'\n puts(name)',changes['moved-buffer'].error)
  expectError('moved handle',exampleFile,samples.sharing.replace('name.clone()','name'),changes['moved-buffer'].error)
  const borrowedCount = samples.boarding.replace('par.SharedLock','const *par.SharedLock').replace('c.clone()','&c')
  expectError('borrowed counter',exampleFile,borrowedCount,
    "error[E134]: 'par.Scope.go' requires a Send argument, got 'const *SharedLock<int>'")
  expectOutput('reuse a group after wait',exampleFile,samples.boarding+'\n'+lastPassenger,'2\n3')
  const both = samples.wake.replace(' job=',' print_u(p.wait(0)?)\n job=')
  expectOutput('wake on the next wait',exampleFile,both,'0\n0\nwake')
  const early = both.replace(' print_u(p.wait(1000)?)\n','')
  expectOutput('wake after wait',exampleFile,early,'0')
  const missing = samples.move.replace('uses alloc io:', 'uses io:')
  const preview = call(['check','--fix','--dry-run',put(exampleFile,missing)])
  assert.equal(preview.status,1,preview.stderr)
  assert.match(preview.stderr,/error\[E105\]: function 'show' performs undeclared effect\(s\): alloc/)
  assert.match(preview.stderr,/note: implicit cleanup calling 'str\.Buf\.close' requires alloc/)
  assert.equal(fs.readFileSync(path.join(temp,exampleFile),'utf8'),missing+'\n')
  const fix = 'show(s str.Buf) uses io alloc:'
  assert(preview.stdout.includes(fix),preview.stdout)
  expectOutput('cleanup preview',exampleFile,missing.replace(/^show\(.*$/m,fix),outputs.move)
  const printer = changes['missing-effect'].repair.replace(/^pkg /,'')
  const effect = call(['check',put(exampleFile,printer)])
  assert.equal(effect.status,1,effect.stderr)
  assert.match(effect.stderr,/error\[E105\]: function 'log' performs undeclared effect\(s\): io/)
  const seat = call(['check',put(exampleFile,samples.label.replace('&seat','seat'))])
  assert.equal(seat.status,1,seat.stderr)
  assert.match(seat.stderr,/error\[E116\]: cannot coerce 'Seat' to interface 'Label'/)
  for (const [name,challenge] of Object.entries(changes)) expectChallenge(name,challenge)
  expectError('manual close',exampleFile,changes['keep-the-buffer'].source.replace(' show(name)',' name.close()'),
    "error[E123]: cannot manually close 'use' variable 'name' (closed automatically at scope exit)")
  if (fs.existsSync(path.resolve(std,'mock.qq')) && success(['doc','--compact','--all','std/mock']).includes('clock_guard(')) {
    expectTests('delay.qq',delayTest,1)
    const early = delayTest.replace('sleep_ms(20)','sleep_ms(19)')
    expectTests('delay.qq',early,1,['after 20 ms','assert failed at delay.qq:8'])
    expectTests('delay.qq',early.replace('1000','999'),1)
  }
  // The introduction links to the C example before the reader creates modules.
  expectOutput('C call',moduleFiles.distance,modules.distance,'17','native')
  for (const id of ['external-call','trusted-print']) {
    const {file,source,error,repair} = challenges[id]
    expectError(id,file,source,error)
    assert.equal(repair,modules.distance,'Both fixes should use the C example we just ran')
  }
  expectModules()
  assert.match(success(['doc','std/str.split_once']),/Signature: split_once\b/)
  const implicit = modules.lines.replace(/^import std\/bufio\n/,'')
  expectLines('implicit standard library module',implicit)
  put('bufio.qq','counter() uint: 2')
  const local = call(['check',put(moduleFiles.lines,implicit)])
  assert.equal(local.status,1,local.stderr)
  assert.match(local.stderr,/error\[E108\]: undefined function 'reader_str'/)
  expectLines('explicit standard library module beside bufio.qq',modules.lines)
  fs.unlinkSync(path.join(temp,'bufio.qq'))
  if (success(['doc','--compact','--all','std/bufio']).includes('Reader.read_line_view(')) {
    const borrowed = modules.lines.replace('while true:',lineView.setup+'\n while true:')
      .replace('r.read_line()',lineView.read)
    assert(borrowed.includes(lineView.read),'Apply the borrowed read to the blank line example')
    expectLines('borrowed lines',borrowed)
  }
  const capped = modules.lines.replace('read_line()','read_line(1)')
  const result = call(['run','-t','interp',put(moduleFiles.lines,capped)])
  assert.equal(result.status,1,result.stdout+result.stderr)
  assert.equal(result.stdout.trimEnd(),'1\n0')
  assert.match(result.stderr,/returned error 'toolong'/)
  const refs = success(['refs','parse','sample.qq'])
  assert.match(refs,/sample\.qq:\d+ \(main\):.*parse\(/)
  assert.equal(refs.match(/sample\.qq:\d+ \(test\):.*parse\(/g)?.length,2,refs)
  const ownership = success(['ownership','parse','--json','sample.qq'])
  assert.deepEqual(JSON.parse(ownership).return_from,['line'])
  const filtered = success(['test','-t','interp','-k','missing separator','sample.qq'])
  assert.match(filtered,/PASS\s+sample\.qq :: "missing separator"/)
  assert.match(filtered,/1 tests?, 1 passed, 0 failed/)
  assert.match(success(['explain','E130']),/E130 Invalidated borrow/)
  console.log('sample.qq callers, ownership, filtered test and diagnostic help passed')
  success(['init','demo'])
  const number = success(['--version']).trim().split(' ')[1]
  const project = path.join(temp,'demo')
  assert.match(fs.readFileSync(path.join(project,'qq.toml'),'utf8'),/^entry = "src\/main\.qq"\r?$/m)
  // Check the starter from Learn before replacing it with the Guide's parser.
  assert.equal(success(['t','-t','interp'],project).trimEnd(),'ok 1')
  const starter = ['run','-t','interp']
  assert.equal(success([...starter,'--','hello'],project).trimEnd(),'hello')
  assert.equal(success(starter,project).trimEnd(),'hi')
  fs.copyFileSync(path.join(temp,'sample.qq'),path.join(project,'src','main.qq'))
  const projectTests = success(['test','-t','interp'],project)
  assert.match(projectTests,/PASS\s+src[\\/]main\.qq :: "parse a sample"/)
  assert.match(projectTests,/PASS\s+src[\\/]main\.qq :: "missing separator"/)
  assert.match(projectTests,/2 tests, 2 passed, 0 failed/)
  console.log('demo/src/main.qq passed both tests from the project directory')
  if (native) {
    const {args,unix} = projectBuild('v'+number)
    success(args,project)
    const run = file=>execFileSync(path.join(project,file),{cwd:project,encoding:'utf8',timeout:30000}).trimEnd()
    assert.equal(run(unix),'17')
    success([...args,'-o','reader'],project)
    assert.equal(run('reader'),'17')
  }
  if (command && (command.interp || native)) {
    const uncovered = count => {
      const {passed,coverage} = JSON.parse(success(command.args,project))
      assert.equal(passed,count)
      if (command.interp) assert.equal(coverage.target,'interp')
      return coverage.uncovered
    }
    const before = uncovered(2).filter(site=>site.function==='parse')
    assert.deepEqual(before.map(site=>site.error),['badint'])
    fs.appendFileSync(path.join(project,'src','main.qq'),'\n'+invalidTime+'\n')
    assert.deepEqual([...new Set(uncovered(3).map(site=>site.function))],['main'])
    console.log('The invalid time test covered badint in parse. Only main remains uncovered.')
  }
  expectLocalEdits(number)
  expectNativePackage()
} finally {
  fs.rmSync(temp,{recursive:true,force:true})
}
