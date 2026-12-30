const assert = require('node:assert/strict')

async function installPlayerScript(page,script) {
  // Chromium can run an iframe's own script before Playwright's child hook.
  await page.addInitScript(hooks => {
    if (self!==top) return
    // Give the harness time to inspect deliberately stalled frames.
    const schedule = window.setTimeout
    let phase
    window.deadlines=[]
    addEventListener('message',event=>{ phase=event.data?.game },true)
    window.setTimeout = (run,delay,...args) => {
      if (delay!==10_000) return schedule(run,delay,...args)
      if (phase) window.deadlines.push(phase)
      return schedule(run,30_000,...args)
    }
    const proto = HTMLIFrameElement.prototype
    const srcdoc = Object.getOwnPropertyDescriptor(proto,'srcdoc')
    Object.defineProperty(proto,'srcdoc',{
      ...srcdoc,
      set(source) {
        if (this.title==='Dead Shift game') {
          const firstScript = source.search(/<script\b/i)
          if (firstScript<0) throw Error('Missing Dead Shift player script')
          source = source.slice(0,firstScript)+'<script>'+hooks+'</script>'+source.slice(firstScript)
        }
        srcdoc.set.call(this,source)
      }
    })
  },`(${script})()`)
}

async function playerFrame(iframe) {
  const player = await iframe.contentFrame()
  assert(player,'The player iframe has a browsing context')
  // The iframe attaches before its srcdoc replaces the blank document.
  await player.waitForURL('about:srcdoc',{waitUntil:'domcontentloaded'})
  return player
}

async function checkFirstFrame(browser,origin) {
  const page = await browser.newPage({viewport:{width:932,height:600}})
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.addInitScript(() => {
      if (self!==top) return
      // Hold the swap so a pending resize can run before the parent reacts.
      addEventListener('message', function holdReady(event) {
        if (event.data?.game!=='ready') return
        event.stopImmediatePropagation()
        removeEventListener('message',holdReady)
        window.finishSwap=()=>dispatchEvent(new MessageEvent('message',{source:event.source,data:event.data}))
      })
    })
    await installPlayerScript(page,() => {
      // Hold the page renderer's first fence without changing the game worker.
      Object.defineProperty(HTMLCanvasElement.prototype,'transferControlToOffscreen',{value:undefined})
      const gl = WebGL2RenderingContext.prototype
      const fenceSync = gl.fenceSync, clientWaitSync = gl.clientWaitSync
      const schedule = window.setTimeout
      const gate = window.frameGate = {hold:true,polls:0}
      const frame=window.requestAnimationFrame, cancel=window.cancelAnimationFrame
      let heldFrames=0, frameId=2**30
      addEventListener('message',event=>{
        if (event.source!==parent || typeof event.data?.pauseDemo!=='boolean') return
        if (event.data.pauseProbe) {
          if (!event.data.pauseDemo) heldFrames=2
          schedule(()=>{ gate.pauseSeen=event.data.pauseProbe },0)
        } else if (gate.controlPause) {
          event.stopImmediatePropagation()
        }
      },true)
      window.requestAnimationFrame=callback=>{
        if (!heldFrames) return frame(callback)
        if (gate.paint) throw Error('Overlapping held frames')
        heldFrames--
        gate.paint=callback
        return ++frameId
      }
      window.cancelAnimationFrame=id=>{
        if (gate.paint && id===frameId) gate.paint=null
        else cancel(id)
      }
      gate.releasePaint=()=>{
        const callback=gate.paint
        gate.paint=null
        if (callback) return new Promise(resolve=>frame(time=>{ callback(time); resolve() }))
      }
      let first
      gl.fenceSync = function(...args) {
        const fence = fenceSync.apply(this,args)
        first ??= fence
        return fence
      }
      gl.clientWaitSync = function(fence,...args) {
        if (fence!==first || !gate.hold) return clientWaitSync.call(this,fence,...args)
        gate.polls++
        return gate.fail ? this.WAIT_FAILED : this.TIMEOUT_EXPIRED
      }
      window.setTimeout = function(run,delay,...args) {
        const id = schedule(run,delay===10_000 ? 30_000 : delay,...args)
        if (delay===10_000) gate.expire = () => { clearTimeout(id); run(...args) }
        return id
      }
    })
    await page.goto(origin+'/?example=dead-shift')
    const game = page.locator('qq-game')
    const frame = await game.locator('iframe').elementHandle()
    const content = await playerFrame(frame)
    const hold = player => player.waitForFunction(() => window.frameGate?.polls>0,undefined,{polling:50})
    const release = player => player.evaluate(() => { window.frameGate.hold=false })
    const pending = handle => handle.evaluate(iframe => iframe.classList.contains('pending'))
    await hold(content)
    assert(await pending(frame),'The first frame is still waiting for graphics')
    const size = () => {
      const canvas = document.querySelector('#screen')
      return [innerWidth,canvas.width,canvas.height]
    }
    const [viewport,...originalSize] = await content.evaluate(size)
    await page.setViewportSize({width:810,height:600})
    await content.waitForFunction(width => innerWidth!==width,viewport,{polling:50})
    await content.evaluate(() => dispatchEvent(new Event('resize')))
    await release(content)
    await page.waitForFunction(() => Boolean(window.finishSwap),undefined,{polling:50})
    assert.deepEqual(await page.evaluate(()=>window.deadlines.slice(-3)),['resizing','drawing','submitted'],
      'The first fence needs its own deadline after the resize and game tick')
    assert(await pending(frame),'The swap must still be pending')
    assert.deepEqual((await content.evaluate(size)).slice(1),originalSize,'Keep the completed backing buffer until the parent swaps the frame')
    await content.evaluate(() => { window.frameGate.controlPause=true })
    await page.evaluate(() => window.finishSwap())
    await game.locator('#status[data-state=ready]').waitFor()
    const waitForPaint = () => content.waitForFunction(() => Boolean(window.frameGate.paint),undefined,{polling:50})
    const releasePaint = () => content.evaluate(() => window.frameGate.releasePaint())
    async function changePause(pauseDemo,pauseProbe) {
      await frame.evaluate((iframe,message)=>iframe.contentWindow.postMessage(message,'*'),{pauseDemo,pauseProbe})
      await content.waitForFunction(probe => window.frameGate.pauseSeen===probe,pauseProbe,{polling:50})
    }
    await changePause(false,'visible')
    await waitForPaint()
    assert.deepEqual((await content.evaluate(size)).slice(1),originalSize,'Keep the completed backing buffer until the visible player can paint')
    await releasePaint()
    await waitForPaint()
    // Pause after the first animation frame, while the second is pending.
    await changePause(true,'pause')
    assert.equal(await content.evaluate(() => window.frameGate.paint),null,'Pausing cancels the second paint callback')
    assert.deepEqual((await content.evaluate(size)).slice(1),originalSize,'Pausing before the first visible paint keeps the backing buffer')
    await changePause(false,'resume')
    assert.deepEqual((await content.evaluate(size)).slice(1),originalSize,'A resumed player must still paint before resizing')
    await waitForPaint()
    await releasePaint()
    await waitForPaint()
    await releasePaint()
    await content.waitForFunction(([width,height])=>{
      const canvas=document.querySelector('#screen')
      return canvas.width!==width || canvas.height!==height
    },originalSize,{polling:50})

    const rebuild = game.locator('#rebuild')
    async function replacement() {
      await rebuild.click()
      const candidate = await game.locator('iframe.pending').elementHandle()
      const player = await playerFrame(candidate)
      await hold(player)
      assert(await pending(candidate),'A pending frame must wait for graphics')
      assert(await frame.evaluate(iframe => iframe.isConnected),'Keep the previous game while graphics are pending')
      return player
    }
    await (await replacement()).evaluate(() => window.frameGate.expire())
    const diagnostic = game.locator('#diagnostic')
    await diagnostic.waitFor()
    assert.equal(await diagnostic.textContent(),'Graphics stopped responding.')
    assert(await frame.evaluate(iframe => iframe.isConnected),'Keep the previous game after a failed first draw')

    await (await replacement()).evaluate(() => { window.frameGate.fail=true })
    await diagnostic.waitFor()
    assert.equal(await diagnostic.textContent(),'Cannot finish the graphics frame.')
    assert(await frame.evaluate(iframe => iframe.isConnected),'Keep the previous game after a failed fence')

    await release(await replacement())
    await game.locator('#status[data-state=ready]').waitFor()
    assert(!(await frame.evaluate(iframe => iframe.isConnected)))
    assert.deepEqual(errors,[])
    console.log('SITE_DEAD_SHIFT_FIRST_FRAME_OK previous game kept until graphics complete')
  } finally {
    await page.close()
  }
}

async function checkWorkerRestore(browser,origin) {
  const page = await browser.newPage({viewport:{width:932,height:600}})
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    await installPlayerScript(page,() => {
      const gate = window.restoreGate = {}
      const NativeBlob = Blob, NativeWorker = Worker
      function arrangeRestore() {
        const gl = WebGL2RenderingContext.prototype
        const fenceSync = gl.fenceSync, clientWaitSync = gl.clientWaitSync
        let canvas, rebuilt=false, released=false, held
        gl.fenceSync = function(...args) {
          const fence = fenceSync.apply(this,args)
          if (rebuilt && !held) {
            held=fence
            postMessage({heldRebuiltFrame:true})
          }
          return fence
        }
        gl.clientWaitSync = function(fence,...args) {
          if (!rebuilt) return this.ALREADY_SIGNALED
          if (fence===held && !released) return this.TIMEOUT_EXPIRED
          return clientWaitSync.call(this,fence,...args)
        }
        addEventListener('message', event => {
          const data=event.data
          if (data?.canvas) canvas=data.canvas
          if (data?.rebuild) rebuilt=true
          if (data?.queuedFrame) {
            // Deliver the queued tick before the worker can handle the rebuild.
            event.stopImmediatePropagation()
            canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))
            canvas.dispatchEvent(new Event('webglcontextrestored'))
            self.onmessage({data:data.queuedFrame})
          }
          if (data?.releaseRebuiltFrame) {
            event.stopImmediatePropagation()
            released=true
          }
        })
      }
      window.Blob = class extends NativeBlob {
        constructor(parts,options) {
          const script=parts?.[0]
          const player=options?.type==='text/javascript' && typeof script==='string' && script.includes('runGame()')
          super(player ? ['('+arrangeRestore.toString()+')()\n',...parts] : parts,options)
        }
      }
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args)
          this.addEventListener('message', event => {
            if (event.data?.active===true) this.workerCanvas=true
            if (event.data?.heldRebuiltFrame) {
              event.stopImmediatePropagation()
              gate.release=()=>this.postMessage({releaseRebuiltFrame:true})
            } else if (gate.release && gate.busy===undefined && event.data?.calls?.some(([name])=>name==='present')) {
              gate.busy=event.data.busy
            }
          })
        }
        postMessage(data,...args) {
          if (data?.code) gate.renderer=this.workerCanvas ? 'worker' : 'page'
          if (this.workerCanvas && ArrayBuffer.isView(data) && !this.sentFrame) {
            this.sentFrame=true
            super.postMessage({queuedFrame:data},...args)
          } else super.postMessage(data,...args)
        }
      }
    })
    await page.goto(origin+'/?example=dead-shift')
    const game = page.locator('qq-game')
    const frame = await game.locator('iframe').elementHandle()
    const content = await playerFrame(frame)
    await content.waitForFunction(() => {
      const gate = window.restoreGate
      return gate?.renderer==='page' || typeof gate?.busy==='boolean'
    },undefined,{polling:50})
    assert.equal(await content.evaluate(() => window.restoreGate.renderer),'worker','The restore check requires worker WebGL2')
    assert(await content.evaluate(() => window.restoreGate.busy),'A queued tick must leave the first fence for the rebuilt scene')
    assert(await frame.evaluate(iframe => iframe.classList.contains('pending')))
    await content.evaluate(() => window.restoreGate.release())
    await game.locator('#status[data-state=ready]').waitFor()
    assert.deepEqual(await page.evaluate(()=>window.deadlines.slice(-4)),['resizing','drawing','submitted','painting'],
      'Restoring the worker canvas must not renew an earlier deadline')
    assert(await frame.evaluate(iframe => iframe.isConnected && !iframe.classList.contains('pending')))
    assert.deepEqual(errors,[])
    console.log('SITE_DEAD_SHIFT_RESTORED_FRAME_OK the rebuilt scene waits for graphics')
  } finally {
    await page.close()
  }
}

module.exports = async function checkGameFrame(browser,origin) {
  await checkFirstFrame(browser,origin)
  await checkWorkerRestore(browser,origin)
}
