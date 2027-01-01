const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {crc32} = require('node:zlib')

const paper = '#fffaf0'
const frames = [16,32,48]
const sizes = n => n+'x'+n
const browser = [48,96]
const apps = [192,512]
const files = [...browser,180,...apps]
const png = n => n===180 ? 'apple-touch-icon.png' :
  (browser.includes(n) ? 'favicon-' : 'web-app-manifest-')+sizes(n)+'.png'
const manifest = {
  name:'qq', short_name:'qq', start_url:'./', scope:'./',
  theme_color:paper, background_color:paper,
  icons:apps.map(n=>({src:'./'+png(n),sizes:sizes(n),type:'image/png'}))
}

// Keep /favicon.ico for legacy lookups. Linking it makes Chromium prefer it over the adaptive SVG.
const tags = [
  ...browser.map(n=>`<link rel="icon" href="./${png(n)}?v=2" type="image/png" sizes="${sizes(n)}">`),
  '<link rel="icon" href="./favicon.svg?v=2" type="image/svg+xml" sizes="any">',
  `<link rel="apple-touch-icon" href="./${png(180)}" sizes="180x180">`,
  '<link rel="manifest" href="./site.webmanifest">'
]
const links = tags.join('\n')

// Center the original paths and keep the dark colour rule in the SVG.
function square(mark,padding=0) {
  return mark.replace(/viewBox="0 0 (\d+) (\d+)" width="\d+" height="\d+"/,(_,w,h)=>{
    const side = Math.max(w,h)*(1+2*padding)
    return `viewBox="${(w-side)/2} ${(h-side)/2} ${side} ${side}" width="${side}" height="${side}"`
  })
}

// ICO directory entries point at complete PNGs. Reuse the 48 px search icon.
function ico(images) {
  const header = Buffer.alloc(6+16*frames.length)
  header.writeUInt16LE(1,2)
  header.writeUInt16LE(frames.length,4)
  let offset = header.length
  for (const [i,n] of frames.entries()) {
    const at = 6+16*i
    header[at] = header[at+1] = n
    header.writeUInt16LE(1,at+4)
    header.writeUInt16LE(32,at+6)
    header.writeUInt32LE(images.get(n).length,at+8)
    header.writeUInt32LE(offset,at+12)
    offset += images.get(n).length
  }
  return Buffer.concat([header,...frames.map(n=>images.get(n))])
}

async function write(mark,save) {
  const {initWasm,Resvg} = require('@resvg/resvg-wasm')
  await initWasm(fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')))
  const svg = square(mark)
  // Raster fallbacks need a single ink that works on both light and dark tabs.
  const tab = svg.replace(/fill="[^"]+"/,'fill="#279676"')
  const tile = square(mark,1/8)
  save('favicon.svg',svg)
  save('site.webmanifest',JSON.stringify(manifest,null,2)+'\n')
  const images = new Map()
  for (const n of new Set([...frames,...files])) {
    const app = n >= 180
    const renderer = new Resvg(app ? tile : tab,{fitTo:{mode:'width',value:n},background:app ? paper : undefined})
    const image = renderer.render()
    const pixels = image.pixels
    assert.equal(pixels[3],app ? 255 : 0,'Unexpected icon background at '+sizes(n))
    assert(pixels.some((value,i)=>value!==pixels[i%4]),'Empty icon at '+sizes(n))
    images.set(n,Buffer.from(image.asPng()))
    image.free()
    renderer.free()
  }
  for (const n of files) save(png(n),images.get(n))
  save('favicon.ico',ico(images))
}

function checkPng(bytes,n) {
  assert.equal(bytes.subarray(0,16).toString('hex'),'89504e470d0a1a0a0000000d49484452')
  assert.equal(bytes.readUInt32BE(16),n)
  assert.equal(bytes.readUInt32BE(20),n)
  assert.equal(bytes.readUInt32BE(29),crc32(bytes.subarray(12,29)))
  assert.equal(bytes.subarray(-12).toString('hex'),'0000000049454e44ae426082')
}

function check(dir) {
  const read = file => fs.readFileSync(path.join(dir,file))
  const svg = read('favicon.svg').toString()
  assert.match(svg,/^<svg [^>]*viewBox="[-.\d]+ [-.\d]+ ([1-9]\d*) \1" width="\1" height="\1"/)
  assert.match(svg,/prefers-color-scheme:\s*dark/)
  assert.equal(svg,square(read('qq.svg').toString()))
  assert.deepEqual(JSON.parse(read('site.webmanifest')),manifest)
  for (const n of files) checkPng(read(png(n)),n)
  const bytes = read('favicon.ico')
  assert.equal(bytes.readUInt16LE(0),0)
  assert.equal(bytes.readUInt16LE(2),1)
  assert.equal(bytes.readUInt16LE(4),frames.length)
  let offset = 6+16*frames.length
  for (const [i,n] of frames.entries()) {
    const at = 6+16*i
    assert.deepEqual(bytes.subarray(at,at+8),Buffer.from([n,n,0,0,1,0,32,0]))
    assert.equal(bytes.readUInt32LE(at+12),offset)
    const end = offset+bytes.readUInt32LE(at+8)
    checkPng(bytes.subarray(offset,end),n)
    offset = end
  }
  assert.equal(offset,bytes.length)

  // A leading slash or a missing base breaks subpages on GitHub project sites.
  const root = 'https://example.org/project/'
  const pages = fs.readdirSync(dir,{recursive:true}).filter(file=>file.endsWith('.html'))
  assert(pages.includes('index.html'),'Missing homepage in '+dir)
  for (const file of pages) {
    const html = read(file).toString()
    const head = html.split('</head>',1)[0]
    assert(head.includes(links),'Missing icon links in '+file)
    const found = (html.match(/<link\b[^>]*>/gi) || []).filter(tag=>/\brel\s*=\s*["']?(?:shortcut\s+)?(?:[\w-]*icon|manifest)\b/i.test(tag))
    assert.deepEqual(found,tags,file)
    const base = new URL(head.match(/<base href="([^"]+)"/)?.[1] || '.',root+file)
    for (const tag of found) {
      const href = tag.match(/href="([^"]+)"/)[1]
      assert.equal(new URL(href,base).href,root+path.basename(href),file+' '+href)
    }
  }
}

module.exports = {links,write,check}
