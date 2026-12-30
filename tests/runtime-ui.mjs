// Run built WebGL in a real browser. Only the Tauri boundary and display clock
// are synthetic, so IPC and GL submission counts don't depend on host load.
import assert from 'node:assert/strict'
import {displayClock} from './frame-clock.mjs'
import {browser,page,errors,open,catalog} from '../test/view.mjs'

// Switch Chrome's viewport density while the pet is paused. A resize must
// redraw the pose even after normal scene rendering has gone to sleep.
async function checkBufferResize() {
  const device=await page.context().newCDPSession(page)
  await page.evaluate(async()=>{
    send('pet-command',{type:'sequence'})
    await runFrames(4)
    send('pet-command',{type:'pause'})
    await runFrames(50)
    if(document.querySelector('#pet').dataset.paused!=='true')throw Error('Expected paused pose')
    const canvas=document.querySelector('canvas')
    window.dimensions=[]
    new MutationObserver(records=>dimensions.push(...records.map(r=>r.attributeName)))
      .observe(canvas,{attributes:true,attributeFilter:['width','height']})
  })
  for(const [width,deviceScaleFactor] of [[256,2],[320,2],[320,1.5],[256,1.5]]){
    const height=width*1.125
    await device.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:false})
    await page.evaluate(()=>runFrames(32))
    await page.waitForFunction(w=>document.querySelector('canvas').width===w,width*deviceScaleFactor,{polling:50})
    const result=await page.evaluate(()=>{
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
      const pixel=new Uint8Array(4)
      gl.readPixels(canvas.width/2,canvas.height/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      return {height:canvas.height,writes:dimensions.splice(0),opaque:pixel[3]>145}
    })
    assert.deepEqual(result,{height:height*deviceScaleFactor,writes:['width','height'],opaque:true})
  }
  await device.send('Emulation.clearDeviceMetricsOverride')
  await device.detach()
  await page.evaluate(()=>send('pet-command',{type:'stop'}))
}

try {
  await page.setViewportSize({width:256,height:288})
  await page.addInitScript(displayClock)
  await page.addInitScript(()=>{
    window.isTauri=true
    try {
      localStorage.setItem('dora-settings-v1',JSON.stringify({sensing:false,autonomous:false,sound:false}))
      localStorage.setItem('dora-welcome','1')
    } catch {}
    const events={}
    window.send=(name,payload)=>{for(const fn of events[name]??[])fn({payload})}
    window.point={x:-1000,y:-900,buttons:0}
    window.counts={}
    window.motion={flight:0,landing:false,direction:1,speed:0,lean:0,returning:false,done:false}
    window.__TAURI_INTERNALS__={
      transformCallback:cb=>cb,
      invoke:async (name,args)=>{
        counts[name]=(counts[name]||0)+1
        if(name==='plugin:event|listen'){(events[args.event]??=[]).push(args.handler);return 1}
        if(name==='plugin:event|emit_to' && args.event==='pet-command')window.requests?.push(args.payload)
        if(name==='hand_status'){
          if(location.pathname==='/panel.html')return true
          // A toggle can race a snapshot during WebView startup.
          if(window.restoreHand)send('hand-state',1)
          return false
        }
        if(name==='resize_pet')return {limit:960,width:args.display,offset:{x:0,y:0}}
        if(name==='pointer')return {...point}
        if(name==='hit_test')window.ignored=args.ignore
        if(name==='mouse_mode' && args.enabled)window.startedBy=args.source
        if(name==='mouse_step')return {motion:{...motion},point:{...point},buttons:point.buttons}
      }
    }
  })
  const models=[]
  page.on('request',request=>{
    const path=new URL(request.url()).pathname
    if(path.endsWith('.glb'))models.push(path)
  })
  await open()
  const expected=['/pet.glb','/story/'+catalog.takes.file,...catalog.props.map(p=>'/story/'+p.file)]
  assert.deepEqual(models.sort(),expected.sort(),'fetch the shared rig and each prop only once')
  console.log('Startup GLB requests:',models.length)
  const result=await page.evaluate(async()=>{
    const pet=document.querySelector('#pet')
    const gl=document.querySelector('canvas').getContext('webgl2')
    const clear=gl.clear.bind(gl)
    gl.clear=(...args)=>{counts.paint=(counts.paint||0)+1;return clear(...args)}
    const observer=new MutationObserver(rows=>{counts.prize=(counts.prize||0)+rows.length})
    observer.observe(document.querySelector('#pocket-prize'),{attributes:true,attributeFilter:['hidden']})
    const measure=async(n,hz)=>{
      window.counts={}
      await runFrames(n,hz)
      return {...counts}
    }
    send('pet-command',{type:'stop'})
    await runFrames(90)
    const far=await measure(300)
    point={x:128,y:100,buttons:0}
    await runFrames(50)
    const near=await measure(120)
    point={x:65,y:223,buttons:0}
    await runFrames(60,120)
    const gesture=pet.dataset.gesture
    const hold=await measure(120,120)
    point={x:-400,y:120,buttons:0}
    await runFrames(6)
    // Finish the native Web Animation independently of screenshot latency.
    for(const animation of document.querySelector('canvas').getAnimations())animation.finish()
    await runFrames(90)
    const follow=await measure(120)
    motion.speed=6
    await runFrames(15)
    const moving=await measure(120)
    const chase=pet.dataset.chase
    send('pet-command',{type:'mouse'})
    await runFrames(10)
    return {far,near,gesture,hold,startedBy:window.startedBy,follow,moving,chase}
  })
  console.log(JSON.stringify(result))
  assert.deepEqual(errors,[])
  assert.equal(result.gesture,'hold')
  assert.equal(result.startedBy,'hand')
  assert.equal(result.chase,'Run')
  assert.ok(result.far.pointer>=50 && result.far.pointer<=65)
  assert.ok(result.near.pointer>=55 && result.near.pointer<=65)
  assert.equal(result.far.prize??0,0)
  assert.ok(result.far.paint>=69 && result.far.paint<=71)
  assert.ok(result.hold.paint>=59 && result.hold.paint<=61)
  assert.ok(result.follow.paint>=27 && result.follow.paint<=29)
  assert.equal(result.follow.mouse_step,120)
  assert.equal(result.moving.paint,120)
  await checkBufferResize()

  // Replay one delayed first frame, then sample the actual silhouette at
  // 1.12 seconds as in the native reversible-flight check.
  const climb=await page.evaluate(async()=>{
    const random=Math.random
    Math.random=()=>.25
    try {send('pet-visibility',{generation:10,visible:false})}
    finally {Math.random=random}
    const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
    const pixels=new Uint8Array(canvas.width*canvas.height*4)
    const sole=()=>{
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      for(let i=3;i<pixels.length;i+=4)if(pixels[i]>145)return Math.floor(i/(4*canvas.width))/canvas.height
      return 1
    }
    await runFrames(1,1.25)
    const first=sole()
    await runFrames(20,62.5)
    const height=sole()
    send('pet-visibility',{generation:11,visible:true})
    send('pet-visible',{generation:11,visible:true,immediate:false})
    await runFrames(140)
    return {first,height,landed:sole(),moving:!!document.querySelector('#pet').dataset.flight}
  })
  console.log('Delayed outbound and reversed landing',climb)
  assert.ok(climb.first<.12 && climb.height>.12 && climb.height<1)
  assert.ok(!climb.moving && climb.landed<.11)

  // Lose the context during a flight, when the pet is click-through and the
  // normal overlays are suppressed. No late frame may hide the reload button.
  const lost=await page.evaluate(async()=>{
    send('pet-visibility',{generation:12,visible:false})
    await runFrames(4)
    const canvas=document.querySelector('canvas')
    canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))
    window.counts={}
    await runFrames(60)
    return {ignored,reads:counts.pointer??0,paints:counts.paint??0,
      visible:document.querySelector('#error button').getBoundingClientRect().width>0}
  })
  assert.deepEqual(lost,{ignored:false,reads:0,paints:0,visible:true})
  assert.equal(errors.length,1)
  assert.match(errors.pop(),/WebGL context lost/)
  await page.addInitScript(()=>{
    window.restoreHand=true
    for(const area of ['localStorage','sessionStorage'])
      Object.defineProperty(window,area,{get(){throw new DOMException('blocked','SecurityError')}})
  })
  await page.reload()
  await page.waitForSelector('[data-ready=true]')
  assert.ok(await page.locator('#error').isHidden())
  assert.ok(await page.locator('#pet.native-hand').count())
  await page.evaluate(()=>send('hand-state',0))
  assert.equal(await page.locator('#pet.native-hand').count(),0)
  await page.goto('http://pet.test/panel.html')
  await page.waitForSelector('#mouse-play[aria-pressed=true]')
  await page.evaluate(()=>send('hand-state',0))
  assert.equal(await page.locator('#mouse-play').getAttribute('aria-pressed'),'false')
  assert.equal(await page.evaluate(()=>document.querySelector('#auto-check').getAttribute('aria-checked')),'false')
  const subscriptions=await page.evaluate(()=>{
    const reconnect=()=>{
      window.requests=[]
      send('pocket-visible',true)
      return requests.slice()
    }
    const closed=reconnect()
    document.querySelector('#playback').click()
    const progress=reconnect()
    document.querySelector('#options').click()
    document.querySelector('#story-link').click()
    return {closed,progress,story:reconnect()}
  })
  assert.deepEqual(subscriptions,{closed:[],progress:[{type:'sync',value:true}],story:[{type:'watchGrowth',value:true}]})
  assert.deepEqual(errors,[])
  console.log('PASS frame budgets, density and size changes, context loss, unavailable storage and cursor state after reload or sleep')
} finally {await browser.close()}
