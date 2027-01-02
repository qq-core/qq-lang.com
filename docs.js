(() => {
function pageSections() {
  function sectionId(fold) {
    return fold.id || fold.querySelector(':scope > summary')?.id
  }
  const rails = [...document.querySelectorAll('.rail')]
  function menuName(rail) {
    return rail.classList.contains('chapters') ? 'chapters' : 'contents'
  }
  function openMenu() {
    const rail = rails.find(r => r.open && !r.classList.contains('column'))
    return rail ? menuName(rail) : null
  }
  function savedChoice(state, disclosure) {
    const id = sectionId(disclosure)
    return state?.sectionChoices?.[id] ?? state?.openSections?.includes(id)
  }
  function restoreSections(state, disclosures) {
    if (!state?.openSections && !state?.sectionChoices) return
    for (const fold of disclosures) fold.open = savedChoice(state,fold) ?? false
  }
  return {rails, menuName, openMenu, sectionId, savedChoice, restoreSections}
}
function fragmentId(hash) {
  const id = hash.slice(1)
  try { return decodeURIComponent(id) }
  catch { return id }
}
// Each index is a sticky column when it fits and a disclosure on narrow screens.
function inViewport(element) {
  const {top,bottom}=element.getBoundingClientRect()
  return top<innerHeight&&bottom>0
}
// Wait for the new layout. A keyboard user may have moved on by then.
function revealFocus(element){
  requestAnimationFrame(()=>{
    if(element.matches(':focus-visible'))element.scrollIntoView({block:'nearest'})
  })
}
// Scroll only the index. Leave the article and keyboard focus where the reader put them.
function showCurrent(rail){
  if(!rail.open||rail.scrollHeight<=rail.clientHeight)return
  showLink(rail,rail.querySelector('a:focus')||rail.querySelector('a[aria-current]'))
}
function showLink(panel,link){
  if(!link)return
  const box=panel.getBoundingClientRect()
  const {top,bottom}=link.getBoundingClientRect()
  if(top<box.top||bottom>box.bottom){
    panel.scrollTop+=(top+bottom-box.top-box.bottom)/2
  }
}
const returning=performance.getEntriesByType('navigation')[0]?.type==='back_forward'
const narrow=matchMedia('(max-width: 790px)')
// On a phone only the links below the summary scroll. On a wider screen the whole column scrolls.
function chapterPanel(rail){
  return narrow.matches?rail.querySelector('[role="navigation"]'):rail
}
const {rails, menuName, openMenu, sectionId, savedChoice, restoreSections} = pageSections()
for (const rail of rails) {
  const name=menuName(rail)
  const chapters=name==='chapters'
  const small=chapters?narrow:matchMedia('(max-width: 1120px)')
  const resize=event=>{
    const focused=document.activeElement
    // Hiding the summary on blur would move a link between mouse down and mouse up.
    const inUse=rail.contains(focused)
    // The two menus share a name so opening one closes the other. Columns stay open.
    const column=rail.classList.toggle('column',!small.matches&&!inUse)
    rail.name=column?'':'docs'
    if(inUse){
      if(event)revealFocus(focused)
      return
    }
    if(!event&&small.matches)return
    const keepVisible=rail.open&&small.matches&&focused&&focused!==document.body&&inViewport(focused)
    rail.open=!small.matches
    if(keepVisible&&!inViewport(focused))focused.scrollIntoView({block:'nearest'})
  }
  resize()
  function showChapter(persisted=false){
    const saved=history.state?.chapter
    if(!saved||!rail.open)return
    const panel=chapterPanel(rail)
    const link=[...panel.querySelectorAll('a')].find(a=>a.href===saved.href)
    if(document.activeElement!==document.body&&document.activeElement!==link)return
    if(!persisted&&!panel.scrollTop)panel.scrollTop=saved.top
    // The same offset can hide the link after a resize.
    showLink(panel,link)
  }
  if(chapters)addEventListener('pageshow',event=>{
    if(returning||event.persisted)showChapter(event.persisted)
  })
  addEventListener('popstate',event=>{
    if(!small.matches||event.state?.menu===undefined)return
    const menu=narrow.matches&&event.state.chapter?'chapters':event.state.menu
    rail.open=menu===name
    if(chapters)showChapter()
  })
  small.addEventListener('change',resize)
  rail.addEventListener('focusin',e=>{
    if(!small.matches&&e.target.matches('a:focus-visible'))showCurrent(rail)
  })
  rail.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&rail.open&&!rail.classList.contains('column')){
      rail.open=false
      const summary=rail.querySelector('summary')
      summary.focus()
      revealFocus(summary)
    }
  })
}
function showIndexes(){
  for(const rail of rails)showCurrent(rail)
}
addEventListener('load',showIndexes)
addEventListener('resize',()=>requestAnimationFrame(showIndexes))
const closedSection='article details:not([open])'
// Older pages have no early section observer. Keep any section the reader opened.
const disclosures = window.docVisit?.disclosures ?? [...document.querySelectorAll('article .folds details')].filter(sectionId)
if (window.docVisit) docVisit.stop()
else restoreSections(history.state,disclosures.filter(fold=>!fold.open))
revealSection(history.state)
if (disclosures.length || rails.length) {
  function rememberSections() {
    const earlier = history.state?.openSections
    // A fresh link opens its exercise at hashchange. A menu change before
    // then must not save the exercise as one the reader chose to close.
    if (!earlier && sectionTarget(history.state)) return
    const openSections = disclosures.filter(disclosure => disclosure.open).map(sectionId)
    const menu = openMenu()
    // Save an empty list too. Back to a closed page differs from a new link.
    const closed = history.state?.chapter && !document.querySelector('.chapters[open]')
    if (!closed && !history.state?.sectionChoices && history.state?.menu === menu &&
        earlier?.length === openSections.length &&
        openSections.every((id,i) => earlier[i] === id)) return
    const state = {...history.state, openSections, menu}
    delete state.sectionChoices
    if (closed) delete state.chapter
    history.replaceState(state, '')
  }
  // By pagehide WebKit can already expose the destination's history entry.
  // Save each change before the next navigation, even before toggle fires.
  const changes = new MutationObserver(rememberSections)
  for (const disclosure of [...disclosures,...rails]) changes.observe(disclosure,{attributeFilter:['open']})
  // On Back or Forward restore that entry before recording any changes.
  addEventListener('popstate',event=>{
    restoreSections(event.state,disclosures)
    rememberSections()
  })
  addEventListener('hashchange',event=>{
    if(event.newURL!==location.href)return
    // Closing a menu can move the focused question before hashchange,
    // even if the answer was already open.
    const question=document.querySelector('article .folds summary:target:focus')
    if(question&&!inViewport(question))question.scrollIntoView()
    revealSection(history.state)
    rememberSections()
  })
  rememberSections()
}
function sectionTarget(state){
  const target=document.getElementById(fragmentId(location.hash))
  if(!target||target.closest('#modules'))return
  const fold=target.closest(closedSection)
  // Back and Reload can restore a link to an exercise the reader closed.
  if(!fold||disclosures.includes(fold)&&savedChoice(state,fold)===false)return
  return {target,fold}
}
function revealSection(state){
  const link=sectionTarget(state)
  if(!link)return
  const {target}=link
  let {fold}=link
  // The browser already followed a visible link. The reader may have
  // scrolled on before this script arrived.
  const hidden=!target.getClientRects().length
  const section=fold
  const bottom=section.getBoundingClientRect().bottom
  while(fold){
    fold.open=true
    fold=fold.parentElement.closest(closedSection)
  }
  if(hidden)target.scrollIntoView()
  // If the section opened above the reader, keep the text below it in place.
  // A browser with scroll anchoring may have already made this adjustment.
  else if(bottom<=0)scrollBy(0,Math.round(section.getBoundingClientRect().bottom-bottom))
}
// Back can restore the scroll position but leave Tab at the start of the page.
// The same link can appear more than once in the article.
function restoreLink(){
  const codeLink=history.state?.codeLink
  if(!codeLink)return
  afterLoad(()=>{
    const active=document.activeElement
    // Back can focus this page’s fragment or leave focus on the one we visited.
    const fragment=active?.matches('article :target')||codeLink.hash&&active?.id===fragmentId(codeLink.hash)
    if(active!==document.body&&!fragment)return
    const link=document.links[codeLink.index]
    if(link?.hash!==codeLink.hash||codeLink.href&&link.getAttribute('href')!==codeLink.href)return
    if(inViewport(link))link.focus({preventScroll:true})
  },location.href)
}
addEventListener('popstate',restoreLink)
addEventListener('pageshow',event=>{if(event.persisted)restoreLink()})
if(returning)restoreLink()
addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
  const link=e.target.closest?.('a[href]:not([download])')
  if(!link||link.target&&link.target!=='_self')return
  const local=link.protocol===location.protocol&&link.host===location.host
  const otherPage=!local||link.pathname!==location.pathname||link.search!==location.search
  if(!e.pointerType&&local&&link.matches('article a:focus-visible')&&link.href!==location.href){
    const codeLink={hash:link.hash,href:link.getAttribute('href'),index:[...document.links].indexOf(link)}
    history.replaceState({...history.state,codeLink},'')
  }else if(history.state?.codeLink){
    const {codeLink,...state}=history.state
    history.replaceState(state,'')
  }
  const menu=link.closest('.chapters')
  if(menu){
    const chapter={href:link.href,top:chapterPanel(menu).scrollTop}
    history.replaceState({...history.state,chapter},'')
  }else if(location.hash&&otherPage){
    // Record the heading only while it is still in view.
    const target=document.querySelector('article :is(h1,h2,h3,h4):target')
    if(target&&inViewport(target)){
      const reading={id:target.id,top:target.getBoundingClientRect().top}
      history.replaceState({...history.state,reading},'')
    }
  }
  // Following the current fragment does not fire hashchange.
  if(location.hash&&link.href===location.href)revealSection()
})

// Keep the HTML keyboard accessible without JavaScript. Check before Tab
// because text spacing can widen a line without resizing its block.
const scrollBlocks=document.querySelectorAll('.clip pre,.scroll-table,.table-scroll')
if(scrollBlocks.length)addEventListener('keydown',event=>{
  if(event.key!=='Tab')return
  for(const block of scrollBlocks){
    const width=block.clientWidth
    if(!width)continue
    const scrolls=block.scrollWidth>width||block.scrollHeight>block.clientHeight
    const index=scrolls?0:-1
    if(block.tabIndex!==index)block.tabIndex=index
  }
})

// A list of buttons omits the caption or question beside each example.
function copyLabels(block,heading){
  const caption=block.closest('figure')?.querySelector('figcaption')?.firstChild?.textContent
  if(caption)return ['code from '+caption,caption.split('. ')[0]]
  const section=block.closest('details')
  const topic=section?.querySelector('summary')?.textContent||heading
  if(section?.classList.contains('exercise')){
    const version=section.querySelector('.clip')===block?'error':'fix'
    const example='code with the '+version
    return [example+'. '+topic,example]
  }
  const task=block.closest('.workload')?.querySelector('summary')?.firstChild?.textContent
  if(task){
    const language=block.parentElement.querySelector(':scope > .code-name')?.textContent
    if(language)return [language+' code for '+task]
  }
  const command=block.querySelector('code.command')?.textContent
  if(command&&!command.includes('\n'))return [command]
  return ['code. '+topic,'code from “'+topic+'”']
}
// The Guide can replace qq with the installed path before site.js reveals the buttons.
const firstCopy=document.querySelector('.clip button')
if(firstCopy?.hidden)document.addEventListener('DOMContentLoaded',labelCopies,{once:true})
else if(firstCopy)labelCopies()

function labelCopies(){
  const copies=new Map()
  let heading=document.title
  for(const block of document.querySelectorAll('article :is(h1,h2,h3,h4,.clip)')){
    if(!block.matches('.clip')){
      heading=block.textContent
      continue
    }
    const button=block.querySelector('button')
    if(!button)continue
    const [label,item=label]=copyLabels(block,heading)
    if(!copies.has(label))copies.set(label,{buttons:[],item})
    copies.get(label).buttons.push(button)
  }
  for(const [label,{buttons,item}] of copies){
    buttons.forEach((button,i)=>{
      const number=buttons.length===1?'':' ('+(i+1)+' of '+buttons.length+')'
      button.setAttribute('aria-label','Copy '+label+number)
      button.dataset.copied='Copied '+item+number
    })
  }
}

// The terrain map is only used inside its benchmark panel.
const terrain=document.getElementById('terrain')?.closest('details')
if(terrain?.dataset.src && window.DecompressionStream){
  function loadTerrain(){
    if(!terrain.open)return
    terrain.removeEventListener('toggle',loadTerrain)
    const script=document.createElement('script')
    script.src=terrain.dataset.src
    script.onerror=()=>{
      script.remove()
      terrain.addEventListener('toggle',loadTerrain)
    }
    document.head.append(script)
  }
  terrain.addEventListener('toggle',loadTerrain)
  loadTerrain()
}

const sections=Array.from(document.querySelectorAll('.contents a'),link=>({
  link,heading:document.getElementById(fragmentId(link.hash))
}))
if(sections.length){
  let active
  function markSection(){
    const last=scrollY>0 && scrollY+innerHeight>=document.documentElement.scrollHeight-1
    const id=last && fragmentId(location.hash)
    const target=id && sections.find(s=>s.heading.id===id && s.heading.getBoundingClientRect().top>=0)
    const current=target || (last?sections.at(-1):sections.findLast(s=>s.heading.getBoundingClientRect().top<=Math.min(160,innerHeight/4)))
    if(current===active)return
    active?.link.removeAttribute('aria-current')
    current?.link.setAttribute('aria-current','location')
    if(current)showCurrent(current.link.closest('.rail'))
    active=current
  }
  addEventListener('scroll',markSection,{passive:true})
  addEventListener('hashchange',markSection)
  addEventListener('resize',markSection)
  // An exercise can move the next heading without scrolling the page.
  new ResizeObserver(markSection).observe(document.querySelector('article'))
}

})()
