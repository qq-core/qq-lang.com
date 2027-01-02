const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const inspectTaskSearch = require('./library-search.cjs')
const serve = require('./site_server.cjs')
const {samples,changes,borrowedField,delayTest} = require('../src/ownership-guide.cjs')
const {examples,docExample,modules,moduleFiles,lineSource,lineView,challenges} = require('../src/language-guide.cjs')

const root = path.resolve(process.env.QQ_SITE_ROOT || path.join(__dirname,'..'))
const file = name=>pathToFileURL(path.join(root,'out',name+'.html')).href

async function inspectLookup(page,route) {
  const library = route('library'), docs = route('docs')
  const borrowedId = 'bufio.Reader.read_line_view', ownedId = 'bufio.Reader.read_line'
  await page.goto(library)
  const borrowed = await page.locator(`[id="${borrowedId}"]`).count()
  const tcp = ['bufio_tcp.reader','bufio_tcp.Reader.read_line','bufio_tcp.Reader.write_str']
  const supports = async ids=>await page.locator(ids.map(id=>`[id="${id}"]`).join(',')).count()===ids.length
  const hasTcp = await supports(tcp)
  const hasClock = await supports(['mock.clock_guard','time.sleep_ms','time.unix_ms'])
  await page.goto(docs+'#lookup')
  const lookup = page.locator('details:has(> #lookup)')
  const ownedLink = lookup.getByRole('link',{name:'Reader.read_line in the standard library',exact:true})
  await ownedLink.waitFor()
  const lines = lookup.getByRole('link',{name:'reading past a blank line',exact:true})
  assert.equal(await lines.count(),1,'Link the result type to the working loop')
  async function visit(link,id) {
    await link.press('Enter')
    await page.waitForURL(library+'#'+id)
    await page.locator(`[id="${id}"]:target dt code`).filter({hasText:'max_bytes'}).waitFor()
  }
  await visit(ownedLink,ownedId)
  await page.goBack()
  await ownedLink.and(page.locator(':focus')).waitFor()
  await lines.press('Enter')
  await page.waitForURL(route('guide')+'#read-lines')
  await page.locator('#read-lines:target').waitFor()
  const readers = page.getByRole('table',{name:'Choose a reader'})
  const links = readers.locator('a[href*="#bufio_tcp."]')
  assert.deepEqual(await links.evaluateAll(items=>items.map(a=>a.hash.slice(1))),hasTcp ? tcp : [])
  const example = page.locator('figure.listing').filter({hasText:modules.lines})
  assert.equal(await example.locator('pre code').textContent(),modules.lines)
  await example.getByRole('button',{name:'Copy code'}).press('Enter')
  await page.waitForFunction(text=>window.copied===text,modules.lines+'\n')
  const calls = await page.locator('#read-lines ~ p code').filter({hasText:/^r\.read_line\(/}).allTextContents()
  assert.deepEqual(calls,['r.read_line()','r.read_line(1)','r.read_line()'],
    'After the one-byte trial, restore the call before borrowing the line')
  const exercise = page.locator('#read-lines ~ .folds > details:has(> #borrow-a-line)')
  assert.equal(await exercise.count(),borrowed,'Offer the next edit with the loop when the library supports it')
  if (borrowed) {
    await exercise.locator('summary').press('Enter')
    const edit = exercise.locator('p').filter({hasText:lineView.setup})
    assert.deepEqual(await edit.locator('code').allTextContents(),[lineView.setup,'while true:','r.read_line()',lineView.read])
    await visit(exercise.getByRole('link',{name:'Reader.read_line_view',exact:true}),borrowedId)
    await page.goBack()
    await exercise.locator('p').first().waitFor()
  }
  const delay = page.locator('details:has(> #test-a-delay)')
  assert.equal(await delay.count(),Number(hasClock))
  if (hasClock) {
    await delay.locator('summary').press('Enter')
    await delay.getByRole('button',{name:'Copy code'}).press('Enter')
    await page.waitForFunction(text=>window.copied===text,delayTest+'\n')
  }
  const fileInput = page.locator('#read-lines ~ p').filter({hasText:'names.txt'})
  assert.deepEqual(await fileInput.locator('code').allTextContents(),[
    'names.txt',moduleFiles.lines,'Ada','Jo',lineSource.text,lineSource.stdin,
    'qq run -t interp '+moduleFiles.lines+' < names.txt','3','0','2'
  ])
  await page.goBack()
  await lines.and(page.locator(':focus')).waitFor()
  console.log(docs+' reaches '+ownedId+(borrowed ? ' and '+borrowedId+' via the guide' : ''))
}

async function inspectOwnership(page,origin,guide) {
  await page.goto(origin ? origin+'/' : file('index'))
  await page.getByRole('tab',{name:'Memory safety'}).press('Enter')
  await page.getByRole('link',{name:'return a borrowed name'}).press('Enter')
  await page.waitForURL(guide+'#returned-view')
  await page.locator('details[open]:has(> #returned-view:target)').getByText(changes['returned-view'].error,{exact:true}).waitFor()
  const intro = page.getByRole('complementary',{name:'Who owns the name?'})
  await intro.getByRole('link',{name:'hand the name to a worker'}).press('Enter')
  await page.waitForURL(guide+'#concurrency-and-send-sync')
  assert.equal(await page.locator('h3:target ~ figure.listing pre code').first().textContent(),samples.concurrency)
  await intro.getByRole('link',{name:'view of the name'}).press('Enter')
  await page.waitForURL(guide+'#sent-view')
  await page.locator('details[open]:has(> #sent-view:target)').getByText(changes['sent-view'].error,{exact:true}).waitFor()
}

async function inspectExerciseHistory(page,route,topic) {
  const guide = await topic.evaluate(a=>a.href)
  const packages = route('packages')+'#sync'
  const open = () => page.locator('article .folds details[open]').evaluateAll(nodes=>
    nodes.map(d=>d.id||d.querySelector(':scope > summary').id))
  const exercises = await open()
  // Follow a heading so the fragment itself won't reopen an exercise.
  await topic.press('Enter')
  await page.waitForURL(guide)
  // The URL can change before the browser dispatches hashchange.
  const saved = await page.waitForFunction(()=>history.state?.openSections)
  assert.deepEqual(await saved.jsonValue(),exercises,'Save open exercises with the heading')
  await page.getByRole('link',{name:'reproduce the build',exact:true}).press('Enter')
  await page.waitForURL(packages)
  await page.locator('#vendor-drift').press('Enter')
  await page.goBack()
  await page.waitForURL(guide)
  await page.locator('#sent-view').waitFor()
  assert.deepEqual(await open(),exercises,'Back restores the open exercises')
  await page.goForward()
  await page.waitForURL(packages)
  await page.locator('#vendor-drift').waitFor()
  assert.deepEqual(await open(),['vendor-drift'],'Forward restores the package question')
}

async function inspectContents(page,article) {
  const current = id=>page.locator(`.contents a[aria-current="location"][href$="#${id}"]`).waitFor({state:'attached'})
  const control = 'expressions-and-control-flow'
  const question = article.locator('#missing-arm')
  await question.focus()
  // Keep the question in view while its answer moves the next heading past the index threshold.
  await article.locator('#'+control).evaluate(heading=>scrollBy(0,heading.getBoundingClientRect().top-150))
  await current(control)
  await question.press('Enter')
  await current('names-and-types')
  await question.press('Enter')
  await current(control)
}

async function inspectScrolling(page,article) {
  const question = article.locator('details.exercise').first()
  const summary = question.locator('summary')
  const example = question.locator('pre').first()
  const copy = question.locator('.clip button').first()
  const focused = locator=>locator.evaluate(node=>node===document.activeElement)
  await summary.focus()
  await page.keyboard.press('Tab')
  assert(await focused(copy),'Tab skips examples that fit and reaches Copy')
  const spacing = await page.addStyleTag({content:'.exercise pre{letter-spacing:2em}'})
  await summary.focus()
  await page.keyboard.press('Tab')
  assert(await focused(example),'Tab reaches a line that needs scrolling after a change in text spacing')
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(()=>document.activeElement.scrollLeft>0)
  await spacing.evaluate(style=>style.remove())
  assert(await focused(example),'Keep focus when the example fits again')
  await page.keyboard.press('Tab')
  assert(await focused(copy),'Tab continues from the resized example')
  await page.keyboard.press('Shift+Tab')
  assert(await focused(summary),'Shift+Tab skips the example once it fits again')
}

async function inspectExamples(article) {
  for (const question of await article.locator('.folds details').all()) {
    if (!await question.evaluate(d=>d.open)) await question.locator('summary').press('Enter')
  }
  const clipped = await article.locator('pre').evaluateAll(async blocks=>{
    await document.fonts.ready
    return blocks.filter(p=>!p.clientWidth || p.scrollWidth>p.clientWidth).map(p=>p.textContent)
  })
  assert.deepEqual(clipped,[],'Examples should fit beside Copy')
}

async function inspect(browser,origin) {
  const route = name => origin ? origin+'/'+name+'/' : file(name)
  const guide = route('guide')
  const page = await browser.newPage({
    viewport:{width:origin ? 1280 : 320,height:800},colorScheme:origin ? 'light' : 'dark'
  })
  const article = page.getByRole('article')
  const section = article.getByRole('region',{name:'Ownership and effects',exact:true})
  try {
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})
    })
    await inspectOwnership(page,origin,guide)
    await inspectTaskSearch(page,route)
    await inspectLookup(page,route)
    await page.goto(route('agents')+'#first-task')
    const packet = article.locator('#first-task ~ .clip').first()
    const extra = article.locator('details:has(> #short-message)')
    await extra.locator('summary').press('Enter')
    let frame = ''
    for (const listing of [packet,extra]) {
      await listing.getByRole('button',{name:'Copy code'}).press('Enter')
      frame += await page.evaluate(()=>window.copied)
    }
    const source = await packet.locator('code').textContent()
    assert.equal(frame,source+'\n'+await extra.locator('pre code').textContent(),
      'Pasting both listings into frame.qq should put the second test on a new line')
    await page.goto(route('docs'))
    await inspectExamples(article)
    const status = page.getByRole('status')
    assert.equal(await status.count(),1,'Copy needs a status before the first result')
    assert.equal(await status.textContent(),'')
    const find = 'qq find "read line"'
    for (const command of [find,'qq doc std/bufio.Reader.read_line']) {
      await article.getByRole('button',{name:'Copy '+command,exact:true}).press('Enter')
      await page.waitForFunction(text=>window.copied===text,command)
      assert.equal(await status.textContent(),'Copied '+command)
    }
    const profile = article.locator('details:has(> #profile)')
    if (await profile.count()) {
      const copies = profile.getByRole('button',{name:'Copy code'})
      await copies.first().press('Enter')
      const capture = await page.evaluate(()=>window.copied)
      assert.match(capture,/\$\(mktemp -d\) &&\nqq profile /,
        'Only start profiling if the temporary directory was created')
      const saved = capture.match(/--save "([^"]+)"/)
      assert(saved,'Keep a capture to filter')
      await copies.last().press('Enter')
      const filter = await page.evaluate(()=>window.copied)
      assert(filter.startsWith(`view=$(mktemp -d) &&\nqq profile --report "${saved[1]}"`),
        'Use the same capture and a fresh file for each filter')
      assert(filter.includes('--focus parse'))
      assert.match(filter,/--folded "(\$view\/[^"]+)" >\/dev\/null &&\ncat "\1"/,
        'Print only the filtered stacks for the graph')
    }
    await page.evaluate(()=>{delete navigator.clipboard.writeText})
    await article.getByRole('button',{name:'Copy '+find,exact:true}).press('Enter')
    assert.equal(await page.getByRole('dialog').getByRole('textbox').inputValue(),find)
    await page.keyboard.press('Escape')
    assert.equal(await status.textContent(),'','Closing manual copy should clear the previous success')
    const first = article.locator('details:has(> #write)').getByRole('link',{name:/first program/})
    await first.press('Enter')
    await page.waitForURL(guide+'#write-and-test-a-program')
    const setup = article.getByRole('link',{name:'install qq',exact:true})
    assert(await setup.evaluate(link=>{
      const {top,bottom} = link.getClientRects()[0]
      return top >= 0 && bottom <= innerHeight
    }),'The first program link skipped the setup instructions')
    await inspectContents(page,article)
    await page.goBack()
    async function copyListing(listing) {
      await listing.getByRole('button',{name:'Copy code'}).press('Enter')
      return page.evaluate(()=>window.copied)
    }
    const complete = [examples.parser,examples.read,examples.tests].join('\n')+'\n'
    for (const [label,fragment] of [
      ['Find code and check changes','find-code-and-check-changes'],
      ['Optionals and typed errors','optionals-and-errors'],
      ['Modules and C calls','modules-and-c']
    ]) {
      const link = article.getByRole('link',{name:label,exact:true})
      await Promise.all([page.waitForURL(guide+'#'+fragment),link.press('Enter')])
      await article.getByRole('heading',{name:label,exact:true}).and(page.locator(':target')).waitFor()
      if (fragment==='find-code-and-check-changes') {
        await article.locator('#projects-and-dependencies ~ p a[href$="#sample-file"]').press('Enter')
        await page.waitForURL(guide+'#sample-file')
        const sample = article.locator('#sample-file')
        assert(await sample.evaluate(el=>el===document.activeElement),'The link should focus the summary so Tab stays in the sample')
        const file = article.locator('details[open]:has(> #sample-file)')
        await file.waitFor()
        await page.keyboard.press('Tab')
        if (await file.locator('pre:focus').count()) await page.keyboard.press('Tab')
        assert.equal(await file.locator('button:focus').count(),1)
        await page.keyboard.press('Enter')
        assert.equal(await page.evaluate(()=>window.copied),complete,'One copy should include the parser, main and both tests')
        await page.goBack()
        await page.waitForURL(guide+'#'+fragment)
      }
      if (fragment==='modules-and-c') {
        const files = article.locator('#modules ~ figure.listing')
        assert.equal(await copyListing(files.nth(0)),modules.timing+'\n')
        assert.equal(await copyListing(files.nth(1)),modules.main+'\n')
        const comment = article.locator('details:has(> #test-a-comment)')
        if (await comment.count()) {
          await comment.locator('summary').press('Enter')
          assert.equal(await copyListing(comment.locator('.clip').first()),docExample+'\n')
        }
      }
      if (fragment==='optionals-and-errors') {
        await article.getByRole('link',{name:'log line',exact:true}).press('Enter')
        await page.waitForURL(guide+'#read-a-log')
        let sample = await copyListing(article.locator('#read-a-log ~ figure.listing').first())
        await article.getByRole('link',{name:'catch the error',exact:true}).press('Enter')
        const handler = article.locator('details[open]:has(> #parse-a-number:target)')
        await handler.waitFor()
        assert.equal(await handler.locator('pre code').last().textContent(),challenges['parse-a-number'].repair)
        const next = article.locator('.folds:has(#parse-a-number) ~ figure.listing')
        sample += await copyListing(next.nth(0))
        sample += await copyListing(next.nth(1))
        assert.equal(sample,complete,
          'After the catch exercise the next two listings should finish sample.qq')
        await page.goBack()
        await page.waitForURL(guide+'#read-a-log')
        await page.goBack()
        await page.waitForURL(guide+'#'+fragment)
      }
      await page.goBack()
    }
    const guideLink = article.getByRole('link',{name:'Language guide',exact:true})
    assert.equal(await guideLink.count(),1,'Docs links to the language guide by name')
    if (!origin) await page.locator('details.chapters > summary').press('Enter')
    const guides = page.getByRole('navigation',{name:'Browse docs'}).locator('section').filter({
      has:page.getByRole('heading',{name:'Guides',exact:true})
    })
    assert.equal(await guides.getByRole('link',{name:'Language guide',exact:true}).count(),1)
    await Promise.all([page.waitForURL(guide),guideLink.press('Enter')])
    await article.getByRole('heading',{name:'Language guide',level:1}).waitFor()
    assert.equal(await page.title(),'Language guide · qq')
    await page.goBack()
    const start = article.getByRole('link',{name:'Ownership and effects',exact:true})
    await Promise.all([page.waitForURL(guide+'#ownership-and-effects'),start.press('Enter')])
    await section.locator('#ownership-and-effects:target').waitFor()
    const listing = article.locator('figure.listing')
    const sources = await listing.locator('pre code').allTextContents()
    assert.deepEqual(sources,[...Object.values(examples),...Object.values(samples),...Object.values(modules)])
    assert(sources.every(code => {
      const lines = code.split('\n').length
      return lines>=3 && lines<=8
    }),'Keep the teaching listings short')
    for (const [i,caption] of (await listing.locator('figcaption').allTextContents()).entries()) {
      assert(caption.startsWith('Listing '+(i+1)+'. '),caption)
    }
    assert.equal(await listing.locator('figcaption').count(),sources.length)
    const fields = section.locator('details:has(> #borrowed-field)')
    await fields.locator('summary').press('Enter')
    await fields.getByRole('button',{name:'Copy code'}).press('Enter')
    assert.equal(await page.evaluate(()=>window.copied),borrowedField,'Append this main to the parser in fields.qq')
    const steps = await fields.locator('p code').allTextContents()
    const edits = ['key=str.buf_from(s.key)','"bad"','"db=slow"']
    assert.deepEqual(steps.filter(s=>edits.includes(s)),edits,'Keep a valid line until the copied key prints')
    const runnable = section.locator('figure.listing').filter({has:page.getByText('qq run -t interp app.qq',{exact:true})})
    assert.equal(await runnable.count(),Object.keys(samples).length,'A direct link to a topic skips the chapter introduction')
    const topics = section.getByRole('navigation').getByRole('link')
    assert.equal(await topics.count(),Object.keys(samples).length)
    for (const topic of await topics.all()) {
      const name = await topic.textContent()
      await topic.press('Enter')
      await section.getByRole('heading',{name,exact:true}).and(page.locator(':target')).waitFor()
    }
    const split = section.getByRole('img',{name:'Split an array of two cells'})
    await split.waitFor()
    assert.match(await split.getAttribute('aria-labelledby'),/\bslice-desc\b/)
    for (const [id,{source,error,repair,question:title}] of Object.entries({...challenges,...changes})) {
      const question = article.locator('details:has(> #'+id+')')
      assert.equal(await question.count(),1,'Missing or duplicate exercise '+id)
      await question.locator('summary').press('Enter')
      await question.getByText(error,{exact:true}).waitFor()
      assert.deepEqual(await question.locator('pre code').allTextContents(),[source,repair],id)
      for (const [version,code] of [['error',source],['fix',repair]]) {
        const name = 'Copy code with the '+version+'. '+title
        await article.getByRole('button',{name,exact:true}).press('Enter')
        await page.waitForFunction(text=>window.copied===text,code)
        assert.equal(await status.textContent(),'Copied code with the '+version)
      }
    }
    const diagnosticExamples = [
      ['pass-an-error','E112',/Handle the error.*\?.*caller/],
      ['pass-an-error','E104',/error set/],
      ['package-scope','E113',/file.*pkg.*package/],
      ['live-view','E130',/invalidat/],
      ['missing-arm','E116',/enum.*(?:match|variant)/i],
      ['missing-effect','E105',/effect.*dependenc.*field/i]
    ]
    for (const [id,code,reason] of diagnosticExamples) {
      const question = article.locator('details:has(> #'+id+')')
      if (!await question.evaluate(d=>d.open)) await question.locator('summary').press('Enter')
      const lookup = question.getByRole('link',{name:code+' in the language reference'})
      await Promise.all([page.waitForURL(route('reference')+'#'+code),lookup.press('Enter')])
      const cause = article.locator('tr:has(#'+code+':target) td:nth-child(2)')
      assert.match(await cause.textContent(),reason)
      assert(await cause.evaluate(cell=>{
        const {top,bottom,left,right} = cell.getBoundingClientRect()
        return top>=0 && bottom<=innerHeight && left>=0 && right<=innerWidth
      }),'Show the cause alongside the code')
      await page.goBack()
      await lookup.waitFor()
    }
    await inspectExamples(article)
    await inspectScrolling(page,article)
    const cells = article.getByRole('table').getByRole('rowheader')
    assert(await cells.count()>0)
    const fits = await article.evaluate(body=>document.documentElement.scrollWidth<=innerWidth &&
      [...body.querySelectorAll('.scroll-table')].every(table=>table.scrollWidth<=table.clientWidth))
    assert(fits,'Guide text and tables should fit the viewport')
    if (!origin) {
      await page.addStyleTag({content:'nav.actions a,.end a,.end .credit{font-size:28px}'})
      for (const selector of ['nav.actions','.end-links']) {
        const wraps = await page.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth)
        assert(wraps,selector+' should fit at large text sizes')
      }
      const spaced = await page.locator('.end .credit').evaluate(el=>{
        const text = document.createRange()
        text.selectNodeContents(el)
        return [...text.getClientRects()].every((line,i,lines)=>!i || line.top>=lines[i-1].bottom)
      })
      assert(spaced,'The footer credit should wrap without overlapping itself')
    }
    await inspectExerciseHistory(page,route,topics.first())
    if (origin) await require('./install.cjs').checkGuideCopy(page,guide)
    console.log(guide+' passed listings, topic links, compiler messages, copying, layout and exercise history')
  } finally { await page.close() }
}

async function inspectComparisons(page,origin) {
  async function check(selector,names) {
    const group = page.locator(selector)
    assert.equal(await group.locator('[data-show]:visible').count(),0)
    assert.deepEqual(await group.locator('.panel-name:visible').allTextContents(),names)
    assert.equal(await group.locator('[data-panel] :is(table,pre):visible').count(),names.length)
  }
  await page.goto(origin+'/benchmarks/')
  await check('#size',['Run time','Source tokens','Peak memory'])
  await page.locator('summary#reports').press('Enter')
  await page.locator('#reports ~ .program-source > summary').press('Enter')
  await check('#reports ~ .program-source .side-by-side',['Rust','Go','Python'])
  await page.goto(origin+'/editor/')
  await check('.paired',['Python','JavaScript','Go'])
}

async function inspectFallbacks(browser,origin) {
  for (const enabled of [false,true]) {
    const page = await browser.newPage({javaScriptEnabled:enabled})
    try {
      if (enabled) await page.route(/\/library\.js\b/,route=>route.abort())
      else {
        await page.goto(origin+'/docs/')
        assert(await page.getByRole('search',{name:'Standard library'}).isHidden())
      }
      const filter = page.locator('#filter')
      if (enabled) {
        await page.goto(origin+'/library/')
        assert(await filter.isHidden(),'Hide the empty field when search fails')
      }
      await page.goto(origin+'/library/?q=read_line')
      if (enabled) {
        assert(await filter.isVisible())
        assert.equal(await filter.inputValue(),'read_line')
        assert(await filter.evaluate(input=>input.readOnly),'Keep the Docs query available to copy')
        assert.equal(await page.locator('#matches[role=status]').innerText(),'Search didn’t load.')
        assert.equal(await filter.getAttribute('aria-describedby'),'matches browse-library')
      } else assert(await filter.isHidden())
      const help = page.locator('#browse-library')
      assert(await help.getByText('qq find "read line"',{exact:true}).isVisible())
      await page.locator('summary#bufio').press('Enter')
      assert(await page.locator('[id="bufio.Reader.read_line"]').isVisible())
      if (enabled) await page.route(/\/site\.js\b/,route=>route.abort())
      await inspectComparisons(page,origin)
    } finally { await page.close() }
  }
}

async function inspectTitleLinks(browser,origin) {
  const page = await browser.newPage({javaScriptEnabled:false})
  try {
    for (const url of [origin+'/guide/',file('guide')]) {
      await page.goto(url)
      await page.locator('article a[href$="#parse-a-number"]').press('Enter')
      await page.waitForURL(url+'#parse-a-number')
      assert.equal(await page.locator('summary:target:focus').count(),1,'An exercise link should focus its question without scripts')
      await page.keyboard.press('Enter')
      await page.locator('details[open] > #parse-a-number').waitFor()
    }
    const titles = [
      ['guide','concurrency-and-send-sync','language-guide','qq-v089-cheatsheet','qq-v0821-cheatsheet'],
      ['agents','find-apis-and-verify','using-qq-with-an-agent','qq-v089','qq-v0821','qq-v0823','qq-v0824'],
      ['reference','compilers--targets','language-reference','qq-language-specification-v089','qq-language-specification-v0821','qq-language-specification-v0823','qq-language-specification-v0824'],
    ]
    for (const [name,start,title,...aliases] of titles) {
      for (const url of [origin+'/'+name+'/',file(name)]) {
        for (const id of [title,...aliases]) {
          // Start farther down the article to check that the fragment scrolls.
          await page.goto(url+'#'+start)
          await page.locator('#'+start+':target').waitFor()
          await page.goto(url+'#'+id)
          assert.equal(await page.locator('#'+id).count(),1,'Expected one title fragment '+id)
          const target = page.locator('#'+id+':target')
          assert(await target.evaluate((el,title)=>{
            const heading = el.closest('h1')
            const bounds = heading?.getBoundingClientRect()
            return heading?.id===title && bounds?.top>=0 && bounds.bottom<=innerHeight
          },title),id+' should bring the article title into view')
        }
        console.log(url+' resolves current and legacy title links without JavaScript')
      }
    }
  } finally { await page.close() }
}

async function main() {
  const [playwright,engine='chromium'] = process.argv.slice(2)
  const browser = await require(playwright || 'playwright')[engine].launch()
  const server = serve(root)
  try {
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
    const origin = 'http://127.0.0.1:'+server.address().port
    await inspect(browser,origin)
    await inspect(browser,null)
    await inspectFallbacks(browser,origin)
    await inspectTitleLinks(browser,origin)
  } finally {
    await browser.close()
    if (server.listening) await new Promise(resolve=>server.close(resolve))
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
