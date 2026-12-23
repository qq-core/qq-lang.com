import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Compile the fixed GPU module separately. The editable game never receives WebGL imports.
export async function renderer(qq,env){
 const stage=mkdtempSync(join(tmpdir(),'qq-render-'))
 try{
  const web=join(stage,'web')
  const api=['resize','submit','view','present','busy']
  execFileSync(qq,['build','-t','web','--release','--verify-output',...api.flatMap(name=>['--export',name]),'-o',web,'renderer.qq'],
   {cwd:new URL('.',import.meta.url),env,stdio:'inherit'})
  const bindings=readFileSync(join(web,'qq_web.js'),'base64')
  const {createWebImports,worker_doc}=await import('data:text/javascript;base64,'+bindings)
  if(!worker_doc)throw Error('Dead Shift needs the worker bindings in qq 0.8.15 or later.')
  const wasm=readFileSync(join(web,'app.wasm'))
  if(!WebAssembly.validate(wasm))throw Error('Invalid renderer module')
  return {bindings:[createWebImports,worker_doc].join('\n'),wasm}
 }finally{
  rmSync(stage,{recursive:true,force:true})
 }
}

export function playerHTML(template,bindings){
 const slot='/* QQ_RENDERER */'
 if(!template.includes(slot))throw Error('Missing renderer in player.html')
 return template.replace(slot,()=>bindings)
}
