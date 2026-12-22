import {execFileSync} from 'node:child_process'
import {chmodSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
function bundle(wasm){
 // Keep the hosted player readable. Bundle the same bytes for offline file:// play.
 const source=readFileSync('player.html','utf8')
 const start=source.indexOf('<style>'),stop=source.indexOf('</script>')
 if(start<0||stop<=start)throw Error('Missing player markup')
 const head=source.slice(0,start)
 const [page,script,extra]=source.slice(start,stop).split('<script type="module">')
 if(!script||extra!==undefined)throw Error('Expected one inline player module')
 const end=wasm.length+Buffer.byteLength(page)
 const data=gzipSync(Buffer.concat([wasm,Buffer.from(page),Buffer.from(script)]),{level:9,memLevel:6})
 return `${head}<body style="background:#100e12;color:#fff1ca"><script type="module">
try{
const raw=Uint8Array.from(atob('${data.toString('base64')}'),c=>c.charCodeAt(0))
const stream=new Response(raw).body.pipeThrough(new DecompressionStream('gzip'))
const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
const utf8=new TextDecoder()
document.body.innerHTML=utf8.decode(bytes.subarray(${wasm.length},${end}))
document.getElementById('screen').wasm=bytes.subarray(0,${wasm.length})
const app=document.createElement('script')
app.type='module'
app.textContent=utf8.decode(bytes.subarray(${end}))
document.body.append(app)
}catch(e){document.body.textContent=e.message}
</script></html>`
}

// Leave the previous build intact if qq cannot compile the edited game.
const stage=mkdtempSync('.build-')
try{
 const binary=stage+'/game.wasm',page=stage+'/index.html'
 const run=(cmd,args)=>execFileSync(cmd,args,{stdio:'inherit'})
 run(process.env.QQ||'qq',['build','-t','wasm32','--release','-o',binary,'game.qq'])
 const wasm=readFileSync(binary)
 if(!WebAssembly.validate(wasm))throw Error('Invalid game module')
 const html=bundle(wasm)
 writeFileSync(page,html)
 chmodSync(binary,0o644)
 renameSync(binary,'game.wasm')
 renameSync(page,'index.html')
 console.log(`Wasm ${wasm.length} B, gzipped ${gzipSync(wasm,{level:9}).length} B. Standalone page ${Buffer.byteLength(html)} B.`)
}finally{
 rmSync(stage,{recursive:true,force:true})
}
