const assert = require('node:assert/strict')

async function pasteResults(box) {
  return box.evaluate(input => {
    const event = new ClipboardEvent('paste',{clipboardData:new DataTransfer(),bubbles:true,cancelable:true})
    event.clipboardData.setData('text/plain',[
      'std/bytes.Reader.src','Signature: Reader.src const []byte','',
      'std/math.PI','Signature: const PI:f64=3.14159265358979323846',
      "Documentation: Ratio of a circle's circumference to its diameter (`pi`)."
    ].join('\r\n'))
    input.focus()
    input.select()
    input.dispatchEvent(event)
    return input.value
  })
}

async function inspectTaskSearch(page,route) {
  const docs = route('docs'), query = 'read line'
  const results = route('library')+'?'+new URLSearchParams({q:query})
  await page.goto(docs)
  const search = page.getByRole('search',{name:'Standard library'}).getByRole('searchbox')
  const command = 'qq doc std/bytes.Reader.src std/math.PI'
  assert.equal(await pasteResults(search),command)
  await search.fill(query)
  await search.press('Enter')
  await page.waitForURL(results)
  await page.getByRole('status').filter({hasText:'No matching names.'}).waitFor()
  const help = page.getByRole('link',{name:'Search by task with qq find',exact:true})
  assert(await help.isVisible(),'An empty name search should link to the task search guide')
  const filter = page.getByRole('searchbox',{name:'Find a module or function'})
  await filter.focus()
  await page.keyboard.press('Tab')
  assert(await help.evaluate(link=>link===document.activeElement),'Tab from the search box reaches task search')
  await page.keyboard.press('Enter')
  await page.waitForURL(docs+'#lookup')
  await page.locator('summary#lookup:focus').waitFor()
  await page.locator('details[open]:has(> #lookup:target)').getByText('qq find "read line"',{exact:true}).waitFor()
  await page.goBack()
  await page.waitForURL(results)
  await help.waitFor()
  assert.equal(await filter.inputValue(),query)
  const visibleRows = () => page.locator('#modules dl>div:visible').evaluateAll(rows=>rows.map(r=>r.id))
  assert.equal(await pasteResults(filter),command)
  assert.deepEqual(await visibleRows(),['bytes.Reader','math.PI'])
  const version = await page.locator('.release > code').textContent()
  await inspectBuiltins(page,filter,help,version)
  const before22 = /^v0\.8\.(?:\d|1\d|20|21)$/.test(version)
  const pages = !/^v0\.8\.(?:\d|1\d|2[0-4])$/.test(version)
  const modules = page.locator('#modules details:visible')
  const selection = () => modules.evaluateAll(items=>items.map(m=>[m.querySelector('summary').id,m.open]))
  await filter.fill('qq std')
  const index = await selection()
  assert(index.some(([name])=>name==='math_f32') && index.every(([,open])=>!open))
  await filter.fill('qq guide')
  const topics = await selection()
  assert(topics.some(([name])=>name==='bufio') && topics.every(([name,open])=>name!=='math_f32' && !open))
  await filter.fill('qq guide std')
  assert.deepEqual(await selection(),topics)
  for (const [text,names] of [
    ['# bufio',['bufio']],
    ['bufio.qq',['bufio']],
    ['std/iter  refs<T>(src const []T) Refs<T>  Refs<T>.next() ?const *T',['iter']],
    ['qq std bufio --lines',['bufio']],
    ['qq guide bufio',['bufio']],
    ['bin/qq std --json std/vec.qq json.qq --lines vec',['json','vec']],
    ['& "C:\\Program Files\\qq\\qq.exe" guide std std/vec.qq json',['json','vec']],
    ['qq guide concurrency',before22 ? [] : ['par','sync']],
    ['qq std math_f32',['math_f32']],
    ['qq guide bufio math_f32',[]],
    ['qq std bufio --compact',[]],
    ['qq guide --lines bufio',[]],
    ['qq std bufio std/fs.write_atomic',[]],
    ['qq doc -b 512 std/fs',pages ? ['fs'] : []],
    ['qq doc -b 512 --after 14 std/fs',pages ? ['fs'] : []],
    ['qq doc --after 0 std/vec --bytes 1024 std/json',pages ? ['json','vec'] : []],
    ['qq doc --after 14 std/fs',[]],
    ['qq doc -b 0 std/fs',[]],
    ['qq doc -b 512 --bytes 256 std/fs',[]],
    ['qq doc --bytes 512 std/bytes.Reader',[]],
    ['qq doc bytes',['bytes']],
    ['qq doc --compact par',['par']],
    ['qq doc --all par std/bytes',['bytes','par']],
    ['qq doc --no-deps std/bytes',['bytes']],
    ['qq doc --compact --all std/map std/json',['json','map']]
  ]) {
    await filter.fill(text)
    assert.deepEqual(await selection(),names.map(name=>[name,true]),text)
  }
  const hasBufioTcp = await page.locator('#modules [id="bufio_tcp.Reader.read_line"]').count() > 0
  const withTcp = ids => hasBufioTcp ? [...ids,...ids.map(id=>id.replace(/^bufio\./,'bufio_tcp.'))] : ids
  // Starting in 0.8.25 the old method name is a bookmark on read_into_deadline.
  const deadlines = /^v0\.8\.2[1-4]$/.test(version)
    ? ['net.TcpStream.read_into_deadline','net.TcpStream.read_once_deadline'] : []
  // Two modules can define the same name. A compact listing omits the label and line number.
  for (const [text,expected] of [
    ['std/vec.qq:12 @zero_valid struct Vec<T> {ptr *T, len, cap}',['vec.Vec']],
    ['Reader.take(n) const []byte!short:163',['bytes.Reader.take']],
    ['struct Vec<T> {len, cap}:12  /// Generic dynamic array with bounds-checked access and deterministic element drops.',['vec.Vec']],
    ['pub import "std/_http_conn": ReqReader, req_reader:9',['http.ReqReader','http.req_reader']],
    ['pub import "std/_http_conn": Reader, req_reader:9',['http.req_reader']],
    ['  const PI=3.14159265358979323846',['math.PI','math_f32.PI']],
    ['struct Vec<T> {ptr *T, len, cap uint}',['vec.Vec']],
    ['  Reader.read_line(max_bytes = 1048576) ?Buf!read|toolong uses alloc io [const receiver requires mem]',withTcp(['bufio.Reader.read_line'])],
    ['  Reader: read_line_into read_line_view read_line read_exact_into read_all_into',withTcp([
      'bufio.Reader.read_line_into','bufio.Reader.read_line_view','bufio.Reader.read_line',
      'bufio.Reader.read_exact_into','bufio.Reader.read_all_into'
    ])],
    [await page.locator('#find-help code').filter({hasText:/^Reader\.eof\(/}).textContent(),withTcp(['bufio.Reader.eof'])],
    ['Reader: close read_line',withTcp(['bufio.Reader.close','bufio.Reader.read_line'])],
    ['Reader: take read_line',[]],
    ['TcpStream: read_once_deadline read_into_deadline',deadlines],
    ['Reader.read_li()',withTcp(['bufio.Reader.read_line_into','bufio.Reader.read_line_view','bufio.Reader.read_line'])],
    ['open file:12',[]],
    ['Signature: Reader.read_line(max_bytes uint = 1048576) ?str.Buf!read|toolong uses io alloc',withTcp(['bufio.Reader.read_line'])],
    ['### `Vec<T>.push(val T) uses alloc [trust]`',['vec.Vec.push']],
    ['### `Reader.eof() bool`',withTcp(['bufio.Reader.eof'])],
    ['Signature: Vec<T>.push(val T) uses alloc [trust]',['vec.Vec.push']],
    ['Signature: Vec<T>.ptr *T',['vec.Vec']],
    ['Signature: Reader.src const []byte',['bytes.Reader','csv.Reader']],
    ['std/bytes.Reader.src',['bytes.Reader']],
    ['Signature: Reader.sr const []byte',[]],
    ['Signature: Kind.seq',['yaml.Kind']],
    ['Signature: Allocator.try_alloc(size, align uint) ?bytes',['alloc.Allocator']],
    ['Signature: UdpAddr.port uint',before22 ? [] : ['net.UdpAddr','net_udp.UdpAddr']],
    ['Signature: const PI:f64=3.14159265358979323846',['math.PI','math_f32.PI']],
    ['std/math.PI',['math.PI']],
    [await page.locator('#find-help code').filter({hasText:/Writer\.flush$/}).textContent(),['bufio.Writer.flush']],
    ['qq doc std/csv.Reader',['csv.Reader']],
    ['qq doc --compact std/bufio.Reader.read_line',['bufio.Reader.read_line']],
    ['qq doc --compact --all std/bufio.Reader.read_line',[]],
    ['qq doc --compact --compact std/fs',[]],
    ['qq doc bytes.qq',[]],
    ['qq doc bytes.Reader.take_str',[]],
    ['qq doc par std/bytes.Reader.take_s',[]],
    ['qq doc std/net.TcpStream.read_once_deadline std/net.TcpStream.read_into_deadline',deadlines],
    ['qq doc std/bytes.Reader.take_str std/fs.write_atomic',['bytes.Reader.take_str','fs.write_atomic']],
    ['qq doc std/bytes.Reader std/bytes.Reader.src',['bytes.Reader']],
    ['qq doc std/csv.reader std/bytes.Reader.take_s',[]],
    [await page.locator('#find-help code').filter({hasText:/\.Reader$/}).textContent(),['csv.Reader']],
    [await page.locator('#find-help code').filter({hasText:/\.reader$/}).textContent(),['csv.reader']],
    ['std/bufio.Reader.read_line',['bufio.Reader.read_line']],
    ['std/bufio.reader.read_li',['bufio.Reader.read_line_into','bufio.Reader.read_line_view','bufio.Reader.read_line']]
  ]) {
    await filter.fill(text)
    assert.deepEqual(await visibleRows(),expected,text)
  }
  await filter.fill('read_line')
  await page.locator('[id="bufio.Reader.read_line"]').waitFor()
  assert(!(await help.isVisible()),'Hide task search help when the name matches')
  console.log(results+' offers task search help and preserves the query on Back')
}

async function inspectBuiltins(page,filter,help,version) {
  if (/^v0\.8\.(?:\d|1\d|20)$/.test(version)) {
    await filter.fill('builtin/sizeof')
    assert(await help.isVisible())
    return
  }
  const builtin = page.locator('#modules [data-builtin]:visible')
  for (const signature of ['assert(cond bool)','sizeof(T or value) uint','drop_val(ptr *T)']) {
    const name = signature.split('(',1)[0]
    for (const query of [name,signature,'builtin/'+name+' '+signature,'Signature: '+signature,'qq doc builtin/'+name]) {
      await filter.fill(query)
      assert.deepEqual(await builtin.locator('dt').allTextContents(),[signature])
      assert.match(await builtin.locator('dd').textContent(),/No import is needed\./)
      assert.match(await page.getByRole('status').textContent(),/^1 compiler built-in(?:, \d+ modules?)?$/)
      assert(!(await help.isVisible()))
    }
  }
  await filter.fill('qq doc builtin/sizeof --compact std/fs.write_atomic builtin/assert builtin/sizeof')
  assert.equal(await page.getByRole('status').textContent(),'2 compiler built-ins, 1 module')
  assert.deepEqual(await builtin.locator('dt').allTextContents(),['assert(cond bool)','sizeof(T or value) uint'])
  assert.deepEqual(await page.locator('#modules details dl>div:visible').evaluateAll(rows=>rows.map(r=>r.id)),['fs.write_atomic'])
  await filter.fill('builtin/sizeof')
  await page.reload()
  assert.equal(await builtin.locator('dt').textContent(),'sizeof(T or value) uint')
  for (const miss of ['std/sizeof','builtin/puts','builtin/assert sizeof(T or value) uint','qq doc builtin/sizeof std/fs.write_ato']) {
    await filter.fill(miss)
    assert(await help.isVisible())
    assert.equal(await builtin.count(),0)
  }
  await filter.clear()
  assert.match(await page.getByRole('status').textContent(),/^\d+ modules$/)
  assert.equal(await builtin.count(),0)
}

module.exports = inspectTaskSearch
