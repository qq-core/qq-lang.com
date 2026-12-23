// Replay the actual Wasm through the same interface as the browser.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const {sin,cos,atan2,PI,abs,hypot}=Math
const clips=new Set(),passes=new Set(),sounds=[],weapons=[]
let keys,tick,camera,hud,rebuild,aimAt,tracking=false
const bytes=readFileSync(process.argv[2]||new URL('game.wasm',import.meta.url))
const {instance:{exports:game}}=await WebAssembly.instantiate(bytes,{env:{
 sin,cos,atan2,
 trap(n){assert.fail('qq trap '+n)},
 attach(ptr,callback,font,fort){
  keys=new Float32Array(game.memory.buffer,ptr,14)
  tick=game.__qq_tbl.get(callback)
  rebuild=game.__qq_tbl.get(fort)
  assert(new BigUint64Array(game.memory.buffer,font,96).some(Boolean))
 },
 stock(id,n,price){weapons[id]={n,price}},
 view(...args){
  camera=args
  assert(args.every(Number.isFinite))
  const [x,,z]=args.map(abs),r=Math.max(x,z)
  assert(r<=33.501&&(r<=11.021||r>=14.049||Math.min(x,z)<=1.961))
  assert(hypot(x-5.5,z-5.5)>=1.459)
  aimAt=null
 },
 hud(...args){
  hud=args
  assert(args.every(Number.isFinite))
  assert(hud[0]<=100&&hud[1]<=weapons[hud[16+hud[15]]].n&&hud[12]<=480)
 },
 sound(id,pan){
  assert(clips.has(id)&&abs(pan)<=1)
  sounds.push(id)
 },
 samples(id,p,n,rate){
  assert.equal(rate,22050)
  const pcm=new Float32Array(game.memory.buffer,p,n)
  assert(pcm.some(x=>abs(x)>.01)&&pcm.every(x=>abs(x)<=1))
  clips.add(id)
 },
 submit(pass,p,n){
  assert(n>0&&n<=2048)
  if(!passes.has(pass)){
   assert(new Float32Array(game.memory.buffer,p,n*16).every(Number.isFinite))
   passes.add(pass)
  }
  if(!tracking||pass!==1)return
  // Aim using the nearest visible pair of glowing eyes, without reading private game state.
  const v=new Float32Array(game.memory.buffer,p,n*16)
  for(let i=0;i<v.length;i+=16){
   if(v[i+7]!==0xff2904||v[i+1]<1.38)continue
   const x=v[i]-camera[0],z=v[i+2]-camera[2],r=hypot(x,z)
   if(!aimAt||r<aimAt.r)aimAt={r,yaw:atan2(x,z),pitch:atan2(v[i+1]-camera[1],r)}
  }
 }
}})
game._start()
const buffer=game.memory.buffer
function frame({mode=2,forward=0,strafe=0,dx=0,dy=0,fire=0,reload=0,jump=0,equip=0,buy=0,aim=0,skip=0,hz=30}={}){
 keys.set([1/hz,mode,forward,strafe,dx,dy,fire,reload,16/9,jump,equip,buy,aim,skip])
 tick()
}
function steps(n,keys){for(let i=0;i<n;i++)frame(keys)}
frame({mode:0})
assert.equal(hud,undefined)

// A low blast changes the target, retains its threat and pays only once.
frame({mode:1,fire:2,dy:-.21})
assert.deepEqual([hud[2],hud[4],hud[6],hud[14]],[0,7,5,25])
steps(17)
frame({buy:2,fire:2})
assert.deepEqual([hud[2],hud[4],hud[14],hud[17]],[1,6,125,0])

// Clear the yard and test purchasing without relying on an exact spawn sequence.
tracking=true
frame({mode:1})
let pitch=0
for(let i=0;i<600&&hud[4]>0;i++){
 if(!aimAt){frame({dx:.16});continue}
 frame({dx:aimAt.yaw-camera[3],dy:aimAt.pitch-pitch,fire:1})
 pitch+=keys[5]
}
tracking=false
assert.equal(hud[4],0)
assert.equal(hud[2],7)
const earned=hud[14],shells=hud[1]
frame({buy:3})
assert.deepEqual(hud.slice(14,19),[earned-weapons[3].price,1,1,3,0])
// The scope replaces the weapon mesh only while looking through it.
steps(15,{aim:1})
passes.delete(2)
frame({aim:1})
const zoom=camera.at(-1)
assert(zoom>1&&hud.at(-1)&&!passes.has(2))
steps(2)
assert(!hud.at(-1)&&passes.has(2)&&camera.at(-1)<zoom)
frame({fire:2})
const magazine=hud[1]
frame({equip:1})
assert.equal(hud[1],shells)
frame({equip:2})
assert.equal(hud[1],magazine)

// Travel through the south gate and along the gallery to a crystal.
steps(25)
assert.equal(camera[9],1)
frame({dx:PI-camera[3]})
steps(77,{forward:1})
frame({dx:PI/2-camera[3]})
steps(101,{forward:1})
assert(hud[13]>5&&camera[0]>16&&camera[2]<-16)
assert.equal(hud[1],weapons[3].n)
rebuild()
for(let i=0;i<1600&&hud[0];i++)frame()
assert.equal(hud[0],0)
frame({mode:1})
assert.deepEqual(hud.slice(0,5),[100,6,0,1,7])
assert.deepEqual(hud.slice(14,19),[0,0,1,0,0])
assert.equal(camera[9],0)

// Buffer a short tap during the pump, then reload while sliding along the wall.
steps(15,{fire:1})
steps(5)
assert.equal(hud[1],5)
frame({fire:2})
steps(13)
frame({fire:2})
steps(4)
assert.equal(hud[1],3)
frame({reload:1})
steps(22,{forward:1,strafe:1})
assert.equal(hud[5],1)
steps(70,{strafe:-1})
assert.equal(hud[1],6)
assert(camera[0]<-8)
// A/D alone cannot build speed. A matching turn gains it, an opposing turn loses it.
function strafe(hz,turn){
 sounds.length=0
 let apex=0
 for(let i=0;i<2.25*hz;i++){
  const side=i<hz/4?0:Math.floor(i*4/hz)%2?1:-1
  frame({mode:i?2:1,forward:+!side,strafe:side,dx:side*turn/hz,jump:+!!side,hz})
  apex=Math.max(apex,camera[1])
 }
 assert(apex>2.62&&apex<2.66)
 assert.equal(sounds.filter(n=>n===10).length,3)
 const speed=hud[12]
 steps(34)
 const [x,,z]=camera
 frame()
 assert(abs(camera[1]-1.51)<.001)
 assert(camera[0]===x&&camera[2]===z)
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
console.log('Passed title, armory, crawlers, gates, crystal, pursuit, restart, bounded movement and timed strafes at 20–240 fps.')
