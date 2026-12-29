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
// A browser can follow a link into the article before the menus close.
// Keep the same lines on screen if the reader has scrolled in either direction.
const navigationType=performance.getEntriesByType('navigation')[0]?.type
const linkedArticle=location.hash&&scrollY&&document.activeElement===document.body&&
  navigationType==='navigate'&&
  document.querySelector('article :target')?.closest('article')
const articleTop=linkedArticle&&linkedArticle.getBoundingClientRect().top
// A pending scroll event may arrive after both menus close.
if(linkedArticle)window.sampleHeading?.()
const narrow=matchMedia('(max-width: 790px)')
// On a phone only the links below the summary scroll. On a wider screen the whole column scrolls.
function chapterPanel(rail){
  return narrow.matches?rail.querySelector('[role="navigation"]'):rail
}
const rails=document.querySelectorAll('.rail')
for (const rail of rails) {
  const chapters=rail.classList.contains('chapters')
  const small=chapters?narrow:matchMedia('(max-width: 1120px)')
  const resize=event=>{
    const closing=rail.open&&small.matches
    const focused=document.activeElement
    // The async script can arrive after the reader has started using the page.
    if(closing&&rail.contains(focused)){
      if(event)revealFocus(focused)
      return
    }
    const keepVisible=closing&&focused&&focused!==document.body&&inViewport(focused)
    rail.open=!small.matches
    if(keepVisible&&!inViewport(focused))focused.scrollIntoView({block:'nearest'})
  }
  // A recreated document starts with both menus open. Keep the list the reader left.
  const returning=navigationType==='back_forward'
  if(!chapters||!returning||!history.state?.chapter)resize()
  if(chapters)addEventListener('pageshow',event=>{
    const saved=history.state?.chapter
    if(!saved||!rail.open||!returning&&!event.persisted)return
    const panel=chapterPanel(rail)
    const link=[...panel.querySelectorAll('a')].find(a=>a.href===saved.href)
    if(document.activeElement!==document.body&&document.activeElement!==link)return
    if(!event.persisted&&!panel.scrollTop)panel.scrollTop=saved.top
    // The same offset can hide the link after a resize.
    showLink(panel,link)
  })
  small.addEventListener('change',resize)
  rail.addEventListener('focusin',e=>{
    if(!small.matches&&e.target.matches('a:focus-visible'))showCurrent(rail)
  })
  rail.addEventListener('toggle',()=>{
    if(chapters&&!rail.open&&history.state?.chapter){
      const {chapter,...state}=history.state
      history.replaceState(state,'')
    }
    if(!small.matches||!rail.open)return
    for(const other of rails)if(other!==rail&&other.querySelector('summary').offsetWidth)other.open=false
  })
  rail.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&small.matches&&rail.open){
      rail.open=false
      const summary=rail.querySelector('summary')
      summary.focus()
      revealFocus(summary)
    }
  })
}
if(linkedArticle&&articleTop<innerHeight){
  const shift=linkedArticle.getBoundingClientRect().top-articleTop
  if(shift)scrollBy(0,shift)
}
function showIndexes(){
  for(const rail of rails)showCurrent(rail)
}
addEventListener('load',showIndexes)
addEventListener('resize',()=>requestAnimationFrame(showIndexes))
for (const button of document.querySelectorAll('.clip button')){
  button.hidden=false
  button.onclick=()=>copy(button.previousElementSibling.textContent,'Copied')
}
// Reveal a linked exercise once. A reader may close it before the next event.
const closedSection='article details:not([open])'
addEventListener('hashchange',e=>{
  if(e.newURL===location.href)revealSection()
})
// Back can recreate the document after its live copy leaves the browser cache.
const disclosures = [...document.querySelectorAll('article .folds details[id]')]
if (disclosures.length) {
  const saved = history.state?.openSections
  if (Array.isArray(saved)) {
    const open = new Set(saved)
    // The script can arrive after someone opens a guide. Keep that guide open.
    for (const disclosure of disclosures) if (open.has(disclosure.id)) disclosure.open = true
  }
  function rememberSections() {
    const openSections = disclosures.filter(disclosure => disclosure.open).map(disclosure => disclosure.id)
    const earlier = history.state?.openSections
    if (!earlier && !openSections.length) return
    if (earlier?.length === openSections.length && openSections.every((id,i) => earlier[i] === id)) return
    history.replaceState({...history.state, openSections}, '')
  }
  // By pagehide WebKit can already expose the destination's history entry.
  // Save each change before the next navigation, even before toggle fires.
  const changes = new MutationObserver(rememberSections)
  for (const disclosure of disclosures) changes.observe(disclosure,{attributeFilter:['open']})
  // A heading link changes no disclosures. Save the list before we can leave
  // again. If a section needs to open, hashchange will save it after opening.
  addEventListener('popstate',()=>{
    if(!sectionTarget()?.closest(closedSection))rememberSections()
  })
  addEventListener('hashchange',rememberSections)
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
function revealSection(){
  const target=sectionTarget()
  let fold=target?.closest(closedSection)
  if(!fold)return
  while(fold){
    fold.open=true
    fold=fold.parentElement.closest(closedSection)
  }
  target.scrollIntoView()
}
addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
  const link=e.target.closest?.('a[href]:not([download])')
  if(!link||link.target&&link.target!=='_self')return
  const menu=link.closest('.chapters')
  if(menu){
    const chapter={href:link.href,top:chapterPanel(menu).scrollTop}
    history.replaceState({...history.state,chapter},'')
  }
  // Following the current fragment does not fire hashchange.
  if(location.hash&&link.href===location.href)revealSection()
})
revealSection()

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
