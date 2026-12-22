// Replay the release Wasm with a headless host. Only use the browser-facing ABI.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const {sin,cos,sqrt,atan2,PI,abs,hypot}=Math
const clips=new Set(),passes=new Set(),sounds=[]
let keys,tick,camera,hud,rebuild
const bytes=readFileSync(process.argv[2]||new URL('game.wasm',import.meta.url))
const {instance:{exports:game}}=await WebAssembly.instantiate(bytes,{env:{
 sin,cos,sqrt,atan2,
 trap(n){assert.fail('qq trap '+n)},
 attach(ptr,callback,font,fort){
  keys=new Float32Array(game.memory.buffer,ptr,10)
  tick=game.__qq_tbl.get(callback)
  rebuild=game.__qq_tbl.get(fort)
  assert(new BigUint64Array(game.memory.buffer,font,96).some(Boolean))
 },
 view(...args){
  camera=args
  assert(args.every(Number.isFinite))
  const [x,,z]=args.map(abs),r=Math.max(x,z)
  assert(r<=21.501&&(r<=11.021||r>=14.049||Math.min(x,z)<=1.961))
  assert(hypot(x-5.5,z-5.5)>=1.459)
 },
 hud(...args){
  hud=args
  assert(args.every(Number.isFinite))
  assert(hud[0]<=100&&hud[1]<=6&&hud[12]<=480)
 },
 sound(id,pan){
  assert(clips.has(id)&&abs(pan)<=1)
  sounds.push(id)
 },
 samples(id,p,n){
  const pcm=new Float32Array(game.memory.buffer,p,n)
  assert(pcm.some(x=>abs(x)>.01)&&pcm.every(x=>abs(x)<=1))
  clips.add(id)
 },
 submit(pass,p,n){
  assert(n>0&&n<=2048)
  if(passes.has(pass))return
  assert(new Float32Array(game.memory.buffer,p,n*16).every(Number.isFinite))
  passes.add(pass)
 }
}})
game._start()
const buffer=game.memory.buffer
function frame(mode=2,forward=0,strafe=0,dx=0,fire=0,reload=0,jump=0,hz=30){
 keys.set([1/hz,mode,forward,strafe,dx,0,fire,reload,16/9,jump])
 tick()
}
frame(0)
assert.equal(hud,undefined)

// Three approaching targets, then the east, north and west gates.
const shots=new Map([[0,0],[19,-.35],[39,.41],[83,1.218],[128,0],[173,-1.218]])
for(let i=0;i<=173;i++){
 const target=shots.get(i)
 frame(i?2:1,0,0,target===undefined?0:target-camera[3],+shots.has(i))
}
assert.deepEqual(hud.slice(0,5),[100,0,6,1,0])
assert(camera[9]<1)
// Exit south, grab the southeast crystal and run along the outer wall.
sounds.length=0
for(let i=0;i<430;i++){
 const yaw=i<96?PI:i<222?PI/2:0
 frame(2,+(i<75||i>=96&&i<205||i>=222),0,yaw-camera[3],+(i>=200&&i<275))
 if(i===37)assert.equal(hud[5],1)
 if(i===95){
  assert.equal(camera[9],1)
  assert(camera[2]<-17)
  assert.deepEqual(hud.slice(0,5),[100,6,6,2,8])
  // Facing back through the south arch, catch the attacker coming from the yard.
  frame(2,0,0,-camera[3],2)
  assert.equal(hud[2],7)
 }
 if(i===200)assert(hud[13]>5)
 if(i===275)assert.equal(hud[1],6)
}
assert(camera[0]>19&&camera[2]>17)
assert.equal(sounds.filter(n=>n===11).length,1)
assert(sounds.filter(n=>n===0).length>=9)
assert.equal(hud[13],0)
rebuild()
for(let i=0;i<1600&&hud[0];i++)frame()
assert.equal(hud[0],0)

frame(1)
assert.deepEqual(hud.slice(0,5),[100,6,0,1,6])
assert.equal(camera[9],0)
frame(2,0,0,0,1)
frame(2,0,0,0,0,1)
for(let i=0;i<22;i++)frame(2,1,1)
assert(camera[0]>2&&camera[2]>-2)
assert.equal(hud[5],1)
for(let i=0;i<70;i++)frame(2,0,-1)
assert.equal(hud[1],6)
assert(camera[0]>=-11.03&&camera[0]<-8)
// Holding fire through the pump and buffering a short tap.
frame(1)
for(let i=0;i<15;i++)frame(2,0,0,0,1)
for(let i=0;i<5;i++)frame()
assert.equal(hud[1],5)
frame(2,0,0,0,2)
for(let i=0;i<13;i++)frame()
frame(2,0,0,0,2)
for(let i=0;i<4;i++)frame()
assert.equal(hud[1],3)

// A/D alone cannot build speed. A matching turn gains it, an opposing turn loses it.
function strafe(hz,turn){
 sounds.length=0
 let apex=0
 for(let i=0;i<2.25*hz;i++){
  const side=i<hz/4?0:Math.floor(i*4/hz)%2?1:-1
  frame(i?2:1,+!side,side,side*turn/hz,0,0,+!!side,hz)
  apex=Math.max(apex,camera[1])
 }
 assert(apex>2.62&&apex<2.66)
 assert.equal(sounds.filter(n=>n===10).length,3)
 const speed=hud[12]
 for(let i=0;i<35;i++)frame()
 assert(abs(camera[1]-1.51)<.001)
 assert.equal(hud[12],0)
 assert.equal(sounds.filter(n=>n===12).length,1)
 return speed
}
for(const hz of [20,30,60,128,144,240]){
 assert(strafe(hz,0)<=217)
 assert(strafe(hz,-1.5)<140)
 assert(abs(strafe(hz,1.5)-286)<8)
}
assert.equal(passes.size,3)
assert.equal(buffer,game.memory.buffer)
console.log('Passed title, controls, combat, gates, crystal, pursuit, restart, bounded movement and timed strafes at 20–240 fps.')
