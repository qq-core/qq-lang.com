const fs = require('node:fs')
const path = require('node:path')
const {tmpdir} = require('node:os')
const {execFileSync} = require('node:child_process')

const read = file => fs.readFileSync(path.join(__dirname,file),'utf8')
function project(slug) {
  const files = fs.readdirSync(path.join(__dirname,slug))
    .filter(f=>/\.(?:qq|js|html|css|txt)$/.test(f))
    .map(f=>slug+'/'+f)
  if (slug !== 'studio') {
    if (slug !== 'ridge') files.unshift('frames.qq','watch.js')
    if (slug === 'rings' || slug === 'galaxy') files.push('gesture.qq')
    files.push('passes.qq','view.js')
  }
  return ['size.js',...files,'base.css','build.cjs','qq.toml']
}

// Compile the browser bundle once. Embedding it keeps every demo playable from disk.
function compile(slug, qq, root) {
  const cwd = path.join(__dirname, slug)
  const web = slug !== 'studio'
  const stage = fs.mkdtempSync(path.join(tmpdir(),'qq-demo-'))
  const dest = path.join(stage,slug)
  const files = project(slug)
  const exports = read(slug+'/exports.txt').trim().split(/\s+/)
  const args = ['build','--release','--verify-output','-t',web?'web':'wasm32',...exports.flatMap(name=>['--export',name])]
  try {
    // Compiler paths are given from the command directory. Bare names use PATH.
    const compiler = qq === path.basename(qq) ? qq : path.resolve(qq)
    const std = root ? path.join(root,'std') : process.env.QQ_STD
    const env = std ? {...process.env,QQ_STD:path.resolve(std)} : process.env
    execFileSync(compiler,[...args,'-o',dest,'main.qq'],{cwd,stdio:'inherit',env})
    const bytes = fs.readFileSync(web ? path.join(dest,'app.wasm') : dest)
    const mod = new WebAssembly.Module(bytes)
    const symbols = new Set(WebAssembly.Module.exports(mod).map(s=>s.name))
    for (const name of exports) if (!symbols.has(name)) throw Error('Missing export '+name)
    const payload = bytes.toString('base64')
    // These WebGL apps run on the page. Omit the separate OffscreenCanvas worker API.
    const glue = web ? 'const appURL="data:application/wasm;base64,'+payload+'"\n'+
      fs.readFileSync(path.join(dest,'qq_web.js'),'utf8')
        .replace(/export function worker_doc[\s\S]*?(?=export async function boot\()/,'')
        .replaceAll("'./app.wasm'",'appURL') : ''
    const setup = web ? 'const {instance} = await (ready ?? boot())' :
      `const binary = Uint8Array.from(atob("${payload}"),ch=>ch.charCodeAt(0))
const {instance,module} = await WebAssembly.instantiate(binary,{env:{trap() {throw Error('The audio engine stopped.')}}})
instance.exports.__qq_init?.()
instance.exports.main()`
    const script = `${glue}
async function startDemo(){
${setup}
const qq = instance.exports
${files.filter(f=>f.endsWith('.js')).map(read).join('\n')}
}
startDemo().then(()=>document.querySelector('.instrument').dataset.ready='true',error=>{
  console.error(error)
  const message = document.getElementById('startup-error')
  message.textContent = error.message || 'This demo could not start.'
})`
    const panel = read(slug+'/panel.html')
    const css = read(slug+'/style.css')
    return {panel,css,script,bytes,files}
  } finally { fs.rmSync(stage,{recursive:true,force:true}) }
}

function instrument({panel,script}) {
  return `<div class="instrument">${panel}<p id="startup-error" role="alert"></p></div>
<script type="module">${script}</script>`
}

if (require.main === module) {
  const slug = process.argv[2]
  if (!/^[a-z]+$/.test(slug||'') || !fs.existsSync(path.join(__dirname,slug,'main.qq'))) throw Error('Usage: node build.cjs <demo folder>')
  const app = compile(slug,process.env.QQ||'qq')
  const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>qq · ${slug}</title>
<style>
*{box-sizing:border-box}body{max-width:1190px;margin:2vw auto;background:#10201f;font:16px/1.5 system-ui;--mono:monospace;--round:4px;--danger:#ffad9f}
button,input,select{color:inherit;font:inherit}button{background:none;border:none;padding:0;cursor:pointer}svg{vertical-align:middle}p{margin:0}[hidden]{display:none!important}
${read('base.css')}${app.css}</style><body class="showcase-app">${instrument(app)}</body></html>`
  fs.writeFileSync(slug+'.html',html)
  console.log('Open '+slug+'.html in your browser.')
}
module.exports = {compile,instrument,read}
