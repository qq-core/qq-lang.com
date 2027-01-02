async function drawMap() {
  const canvas=document.getElementById('terrain-map')
  if (!canvas || !window.DecompressionStream) return
  const bytes=decodeBytes('@@GRID@@')
  // A Blob read can stop with the page load even though the bytes are already here.
  const stream=new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
  const grid=new Uint8Array(await new Response(stream).arrayBuffer())
  const {width,height}=canvas
  const ctx=canvas.getContext('2d',{alpha:false})
  const base=ctx.createImageData(width,height)
  const palette=[0x266886,0x50a184,0x80bc8c,0xabcd89,0xd4da92,0xf0dc96,0xe3bd77,0xc79266,0xb37459,0x884b43]
  for(let i=0;i<grid.length;i++){
    const weight=grid[i]>>3
    const rgb=palette[weight]
    const above=grid[i-width]>>3, left=grid[i-1]>>3
    const shade=weight && i>=width && i%width ? Math.sign(2*weight-above-left)*18 : 0
    base.data[4*i]=(rgb>>16)+shade
    base.data[4*i+1]=((rgb>>8)&255)+shade
    base.data[4*i+2]=(rgb&255)+shade
    base.data[4*i+3]=255
  }
  const output=document.getElementById('route')
  const steps=[-1,1,-width,width]
  let x=width-1,y=height-1
  ctx.lineCap=ctx.lineJoin='round'
  function route() {
    ctx.putImageData(base,0,0)
    const path=new Path2D()
    const dest=y*width+x
    let i=dest,cost=0,moves=0
    path.moveTo(x+.5,y+.5)
    while(i && (grid[i]&7)<4) {
      moves++
      cost+=grid[i]>>3
      i+=steps[grid[i]&7]
      path.lineTo(i%width+.5,Math.floor(i/width)+.5)
    }
    for(const [thickness,color] of [[9,'#12342d'],[4,'#fff9c4']]) {
      ctx.lineWidth=thickness
      ctx.strokeStyle=color
      ctx.stroke(path)
    }
    for(const [cx,cy] of [[0,0],[x,y]]) {
      ctx.beginPath()
      ctx.arc(cx+.5,cy+.5,10,0,2*Math.PI)
      ctx.fillStyle='#ffca46'
      ctx.fill()
      ctx.lineWidth=4
      ctx.strokeStyle='#12342d'
      ctx.stroke()
    }
    const distance=moves===1 ? '1 step' : moves.toLocaleString('en-US')+' steps'
    const message=!i ? distance+' · cost '+cost.toLocaleString('en-US') : grid[dest]>>3 ? 'No route to this island' : 'Water'
    output.textContent='('+x+', '+y+') · '+message
  }
  route()
  canvas.hidden=false
  document.getElementById('route-help').hidden=false
  function pick(a,b){
    x=Math.max(0,Math.min(width-1,Math.floor(a)))
    y=Math.max(0,Math.min(height-1,Math.floor(b)))
    route()
  }
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect()
    pick((e.clientX-r.left)*width/r.width,(e.clientY-r.top)*height/r.height)
  }
  canvas.onkeydown=e=>{
    const step=e.shiftKey?16:1
    const dest={
      ArrowLeft:[x-step,y],ArrowRight:[x+step,y],ArrowUp:[x,y-step],ArrowDown:[x,y+step],
      Home:[0,0],End:[width-1,height-1]
    }[e.key]
    if(!dest)return
    e.preventDefault()
    pick(...dest)
  }
}
drawMap()
