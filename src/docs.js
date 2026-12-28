// Each index is a sticky column when it fits and a disclosure on narrow screens.
function inViewport(element) {
  const {top,bottom}=element.getBoundingClientRect()
  return top<innerHeight&&bottom>0
}
const rails=document.querySelectorAll('.rail')
for (const rail of rails) {
  const small=matchMedia(rail.classList.contains('chapters')?'(max-width: 790px)':'(max-width: 1120px)')
  const current=rail.querySelector('.book-group a[aria-current="page"]')
  async function revealCurrentChapter(){
    if(!current)return
    // Wait for the web font to settle wrapped chapter titles.
    await document.fonts.ready
    if(!rail.open)return
    const list=small.matches?current.closest('[role="navigation"]'):rail
    if(small.matches&&list.contains(document.activeElement))return
    const closedPart=current.closest('.book-group details:not([open])')
    const row=(closedPart?.querySelector('summary')??current).getBoundingClientRect()
    if(!row.height)return
    const offset=row.top-list.getBoundingClientRect().top
    const height=list.clientHeight
    if(offset<0||offset+row.height>height){
      // Keep nearby chapters in view without scrolling the article.
      list.scrollTop+=offset-(height-row.height)/2
    }
  }
  const resize=()=>{
    const closing=rail.open&&small.matches
    const focused=document.activeElement
    // The async script can arrive after the reader has started using the page.
    if(closing&&rail.contains(focused))return
    const keepVisible=closing&&focused&&focused!==document.body&&inViewport(focused)
    rail.open=!small.matches
    if(keepVisible&&!inViewport(focused))focused.scrollIntoView({block:'nearest'})
    if(rail.open)revealCurrentChapter()
  }
  resize()
  small.addEventListener('change',resize)
  rail.addEventListener('toggle',()=>{
    if(!small.matches||!rail.open)return
    for(const other of rails)if(other!==rail&&other.querySelector('summary').offsetWidth)other.open=false
    revealCurrentChapter()
  })
  rail.addEventListener('click',e=>{
    if(small.matches&&e.target.closest('a'))rail.open=false
  })
  rail.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&small.matches&&rail.open){
      rail.open=false
      rail.querySelector('summary').focus()
    }
  })
}
for (const button of document.querySelectorAll('.clip button')){
  button.hidden=false
  button.onclick=()=>copy(button.previousElementSibling.textContent,'Copied')
}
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
  for (const disclosure of disclosures) disclosure.addEventListener('toggle',rememberSections)
  addEventListener('pagehide',rememberSections)
  rememberSections()
}
function fragmentId(hash){
  try{return decodeURIComponent(hash.slice(1))}
  catch{return hash.slice(1)}
}
function revealSection(){
  const target=document.getElementById(fragmentId(location.hash))
  if(!target||target.closest('#modules'))return
  const closed='article details:not([open])'
  let fold=target.closest(closed)
  if(!fold)return
  while(fold){
    fold.open=true
    fold=fold.parentElement.closest(closed)
  }
  target.scrollIntoView()
}
addEventListener('hashchange',revealSection)
// Following the current fragment does not fire hashchange.
addEventListener('click',e=>{
  if(!location.hash||e.defaultPrevented||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
  const link=e.target.closest?.('a[href]:not([download])')
  if(link?.href===location.href&&(!link.target||link.target==='_self'))revealSection()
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
    active=current
  }
  addEventListener('scroll',markSection,{passive:true})
  addEventListener('hashchange',markSection)
  addEventListener('resize',markSection)
  addEventListener('load',markSection)
}
