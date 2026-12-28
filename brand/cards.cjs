// The SVG master for each linked page combines the brand artwork with its own heading.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {pathToFileURL} = require('node:url')

const demos = require('../showcase/catalog.cjs')
const titles = module.exports = {
  ...Object.fromEntries(Object.entries(demos).map(([id,demo])=>[id,demo.title.split(' ')])),
  play: ['Run qq in','your browser'],
  learn: ['Your first','qq program'],
  docs: ['qq','documentation'],
  download: ['Download','qq'],
  install: ['Install','qq'],
  editor: ['qq in your','editor'],
  examples: ['Explore','qq examples'],
  safety: ['Memory','safety'],
  benchmarks: ['Compare','performance'],
  agents: ['qq for','coding agents'],
  tour: ['Extract links','from HTML'],
  packages: ['Build a','qq package'],
  library: ['Standard','library'],
  reference: ['Language','reference'],
  guide: ['Language','cheatsheet'],
  contributing: ['Build qq','from source'],
  stability: ['What’s stable','in qq'],
  flame: ['Flame','graph'],
  orbit: ['Orbit','lab'],
  ui: ['Reflected','UI'],
  wave: ['Web Audio','A4 waveform']
}

const read = file=>fs.readFileSync(path.join(__dirname,file),'utf8').trim()
const place = (svg,x,y,w,h)=>svg.replace(/<svg\b[^>]*>/,tag=>tag.replace(/ (?:width|height)="[^"]*"/g,'')
  .replace('<svg',`<svg x="${x}" y="${y}" width="${w}" height="${h}"`))

async function render() {
  const {chromium} = require(process.argv[2] || 'playwright')
  const browser = await chromium.launch({executablePath:process.argv[3]})
  try {
    const page = await browser.newPage({viewport:{width:1200,height:630}})
    const masters = path.join(__dirname,'../tmp/cards')
    const images = path.join(__dirname,'cards')
    for (const dir of [masters,images]) fs.mkdirSync(dir,{recursive:true})
    const font = fs.readFileSync(path.join(__dirname,'ibmplexsans.woff2')).toString('base64')
    const logo = read('qq.svg').replace(/<style>.*?<\/style>/,'').replace('#153d37','#faf6e4')
    const hills = require('./night.cjs')(read('alpine.svg'))
    const art = read('scenes.svg')
    const pictures = {
      play:place(read('terminal.svg'),594,177,566,354),
      learn:place(read('reader.svg'),743,56,299,468),
      agents:place(read('quokka.svg'),718,97,354,389),
      safety:`<g transform="rotate(-8 910 301)">
        <use href="#ticket" x="664" y="185"/>
        ${place(read('ferry.svg'),674,195,210,210)}
      </g>`,
      examples:`<use href="#screen" x="663" y="94"/>`+
        ['moon','zombie','shells'].map((name,i)=>place(read('dead-shift/'+name+'.svg'),713+127*i,247,124,124)).join('')
    }
    for (const id of Object.keys(demos)) {
      const photo = fs.readFileSync(path.join(__dirname,'examples',id+'.jpg')).toString('base64')
      pictures[id] = `<clipPath id="window"><rect x="552" y="130" width="600" height="320" rx="8"/></clipPath>
<image x="552" y="130" width="600" height="320" clip-path="url(#window)" preserveAspectRatio="xMidYMid slice" href="data:image/jpeg;base64,${photo}"/>
<rect x="552" y="130" width="600" height="320" rx="8" fill="none" stroke="#92dfb9" stroke-opacity=".35" stroke-width="2"/>`
    }
    for (const [slug,[first,last]] of Object.entries(titles)) {
      const file = path.join(masters,slug+'.svg')
      const picture = pictures[slug] || `<use href="#${slug}" x="663" y="94"/>`
      const ridge = pictures[slug] ? 224 : -1050
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img">
<title>qq · ${first} ${last}</title>
<style>@font-face{font-family:Plex;font-weight:100 700;src:url('data:font/woff2;base64,${font}') format('woff2')}</style>
<defs>${art}</defs>
<rect width="1200" height="630" fill="#11221e"/>
${place(hills.replace('viewBox="-1120 0 3840 510"',`viewBox="${ridge} 0 1700 510"`),0,270,1200,360)}
${place(logo,62,58,82,58)}
<g font-family="Plex,sans-serif" fill="#faf6e4">
<text fill="#92dfb9" font-size="29" font-weight="570" letter-spacing="-.45" x="170" y="89">qq-lang.com</text>
<g id="headline" font-size="86" font-weight="650" letter-spacing="-3.2">
<text x="60" y="253">${first}</text>
<text x="60" y="345" fill="#92dfb9">${last}</text>
</g>
${picture}
</g>
</svg>`
      fs.writeFileSync(file,svg+'\n')
      await page.goto(pathToFileURL(file).href)
      await page.evaluate(async () => {
        await document.fonts.ready
        if (document.querySelector('parsererror') || !document.fonts.check('650 86px Plex')) throw Error('Invalid card')
        if (document.querySelector('#headline').getBBox().width>598) throw Error('Headline too wide')
        for (const use of document.querySelectorAll('use')) {
          if (!document.getElementById(use.href.baseVal.slice(1))) throw Error('Missing '+use.href.baseVal)
        }
      })
      await page.screenshot({path:path.join(images,slug+'.png')})
    }
  } finally { await browser.close() }
}

if (require.main === module) render().catch(error=>{console.error(error);process.exitCode=1})
