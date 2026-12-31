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
const rails=[...document.querySelectorAll('.rail')]
function menuName(rail){
  return rail.classList.contains('chapters')?'chapters':'contents'
}
// On small screens either menu adds to the article’s scroll offset.
function openMenu(){
  const rail=rails.find(r=>r.open&&!r.classList.contains('column'))
  return rail?menuName(rail):null
}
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
// Back can recreate the document after its live copy leaves the browser cache.
const disclosures = [...document.querySelectorAll('article .folds details[id]')]
const savedSections = history.state?.openSections
function restoreSections(saved, keepOpen = false) {
  if (!Array.isArray(saved)) return false
  const open = new Set(saved)
  for (const disclosure of disclosures) {
    if (!keepOpen || !disclosure.open) disclosure.open = open.has(disclosure.id)
  }
  return true
}
// The script can arrive after someone opens a guide. Keep that guide open.
restoreSections(savedSections,true)
revealSection(savedSections)
if (disclosures.length || rails.length) {
  function rememberSections() {
    const earlier = history.state?.openSections
    // A fresh link opens its exercise at hashchange. A menu change before
    // then must not save the exercise as one the reader chose to close.
    if (!earlier && sectionTarget()?.closest(closedSection)) return
    const openSections = disclosures.filter(disclosure => disclosure.open).map(disclosure => disclosure.id)
    const menu = openMenu()
    // Save an empty list too. Back to a closed page differs from a new link.
    const closed = history.state?.chapter && !document.querySelector('.chapters[open]')
    if (!closed && history.state?.menu === menu && earlier?.length === openSections.length &&
        openSections.every((id,i) => earlier[i] === id)) return
    const state = {...history.state, openSections, menu}
    if (closed) delete state.chapter
    history.replaceState(state, '')
  }
  // By pagehide WebKit can already expose the destination's history entry.
  // Save each change before the next navigation, even before toggle fires.
  const changes = new MutationObserver(rememberSections)
  for (const disclosure of [...disclosures,...rails]) changes.observe(disclosure,{attributeFilter:['open']})
  // On Back or Forward restore that entry before recording any changes.
  addEventListener('popstate',event=>{
    if(!restoreSections(event.state?.openSections))rememberSections()
  })
  addEventListener('hashchange',event=>{
    if(event.newURL!==location.href)return
    revealSection(history.state?.openSections)
    rememberSections()
  })
  rememberSections()
}
function fragmentId(hash){
  try{return decodeURIComponent(hash.slice(1))}
  catch{return hash.slice(1)}
}
function sectionTarget(){
  const target=document.getElementById(fragmentId(location.hash))
  if(target&&!target.closest('#modules'))return target
}
function revealSection(saved){
  const target=sectionTarget()
  let fold=target?.closest(closedSection)
  if(!fold)return
  // Back and Reload can restore a link to an exercise the reader closed.
  if(Array.isArray(saved)&&disclosures.includes(fold)&&!saved.includes(fold.id))return
  while(fold){
    fold.open=true
    fold=fold.parentElement.closest(closedSection)
  }
  target.scrollIntoView()
}
// Back can restore the scroll position but leave Tab at the diagnostic.
// A code can appear more than once in the same article.
function restoreLink(){
  const codeLink=history.state?.codeLink
  if(!codeLink)return
  afterLoad(()=>{
    const active=document.activeElement
    if(active!==document.body&&active?.id!==codeLink.hash.slice(1))return
    const link=document.links[codeLink.index]
    if(link?.hash===codeLink.hash&&inViewport(link))link.focus({preventScroll:true})
  },location.href)
}
addEventListener('popstate',restoreLink)
addEventListener('pageshow',event=>{if(event.persisted)restoreLink()})
if(returning)restoreLink()
addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
  const link=e.target.closest?.('a[href]:not([download])')
  if(!link||link.target&&link.target!=='_self')return
  if(!e.pointerType&&link.matches('article code a:focus-visible')&&/^#E\d{3}$/.test(link.hash)&&link.href!==location.href){
    const codeLink={hash:link.hash,index:[...document.links].indexOf(link)}
    history.replaceState({...history.state,codeLink},'')
  }else if(history.state?.codeLink){
    const {codeLink,...state}=history.state
    history.replaceState(state,'')
  }
  const menu=link.closest('.chapters')
  if(menu){
    const chapter={href:link.href,top:chapterPanel(menu).scrollTop}
    history.replaceState({...history.state,chapter},'')
  }else if(location.hash&&(link.origin!==location.origin||link.pathname!==location.pathname||link.search!==location.search)){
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
if(document.querySelector('.clip')){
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
const terrain=document.getElementById('terrain')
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
    const target=last && sections.find(s=>s.link.hash===location.hash && s.heading.getBoundingClientRect().top>=0)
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
  addEventListener('load',markSection)
}
