// Real WebGL + built WebViews, controlled native samples. Never move the OS cursor.
import assert from 'node:assert/strict'
import {displayClock} from './frame-clock.mjs'
import {browser,page,errors,open,snap} from '../test/view.mjs'

try {
  await page.setViewportSize({width:320,height:360})
  // A screenshot on a busy host can take longer than a valid hand grip.
  // Advance synthetic pointer samples explicitly, keeping a real-time mode
  // for integration runs on an interactive desktop.
  const realtime=process.env.PET_REALTIME==='1'
  if(!realtime)await page.addInitScript(displayClock)
  await page.addInitScript(()=>{
    window.isTauri=true
    Object.defineProperty(navigator,'platform',{value:'Win32'})
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-settings-v1',JSON.stringify({size:320,sensing:false,sound:false,autonomous:false}))
    const events={}
    window.calls=[]
    window.send=(name,payload)=>{for(const cb of events[name]??[])cb({payload})}
    window.point={x:-200,y:250,buttons:0}
    window.motion={flight:0,landing:false,direction:1,speed:0,lean:0,returning:false,done:false}
    window.__TAURI_INTERNALS__={
      transformCallback:cb=>cb,
      invoke:async(command,args)=>{
        if(command==='plugin:event|listen'){(events[args.event]??=[]).push(args.handler);return 1}
        if(command==='pointer')return {...point}
        if(command==='mouse_step')return {motion:{...motion},point:{...point},buttons:0}
        if(command==='plugin:event|emit_to'){
          calls.push({event:args.event,payload:args.payload});return
        }
        calls.push({command,args})
        if(command==='toggle_hand')send('hand-state',1)
        if(command==='resize_pet')return {limit:960,width:args.display,offset:{x:0,y:0}}
        if(command==='login_item')return 'off'
        if(command==='ready_update')return null
      }
    }
  })
  const point=(x,y,buttons=0)=>page.evaluate(p=>window.point=p,{x,y,buttons})
  const step=values=>page.evaluate(values=>Object.assign(motion,values),values)
  const advance=ms=>realtime?page.waitForTimeout(ms):page.evaluate(n=>runFrames(n),Math.round(ms*.06))
  const wait=async selector=>{
    if(!realtime)await page.evaluate(async selector=>{
      if(!window.runFrames)return
      for(let i=0;i<100 && !document.querySelector(selector);i++)await runFrames(3)
    },selector)
    await page.waitForSelector(selector,{timeout:5000})
  }
  const commands=()=>page.evaluate(()=>calls.filter(c=>c.command==='mouse_mode').map(c=>c.args))
  const waitForMode=async source=>{
    await wait('[data-mouse=true]')
    if(!realtime)await page.evaluate(()=>{
      for(const a of document.querySelector('canvas').getAnimations())a.finish()
    })
    await page.waitForFunction(s=>calls.some(c=>c.command==='mouse_mode' && c.args.source===s),source,{polling:50})
  }
  await open()
  await page.evaluate(()=>{
    document.body.style.background='#b4e1fa'
    send('pet-command',{type:'stop'})
  })
  await wait('#pet[data-mode=idle]')
  await advance(400)
  await snap('follow-idle')
  await point(81,279,1)
  await advance(650)
  assert.equal(await page.locator('[data-gesture]').count(),0)
  await point(81,279)
  await wait('[data-gesture=slap]')
  await point(-80,255)
  await advance(1450)
  assert.deepEqual(await commands(),[])
  await point(81,279)
  await wait('[data-gesture=hold]')
  await advance(250)
  // In real time, capture can stall sampling past the 250 ms suspension
  // threshold. Keep the screenshots on the controlled-clock run.
  if(!realtime)await snap('follow-hold')
  assert.deepEqual(await commands(),[])
  await point(-80,250)
  await waitForMode('hand')
  assert.deepEqual(await commands(),[{enabled:true,source:'hand'}])
  await step({speed:5})
  await wait('[data-chase=Run]')
  await step({flight:1,speed:13,lean:1})
  await wait('[data-chase=FlyOut]')
  await advance(540)
  await snap('follow-fly')
  await step({landing:true,flight:.51,speed:0,lean:0})
  await wait('[data-chase=FlyIn]')
  await step({flight:0,returning:true})
  await wait('[data-chase=return]')
  await step({done:true})
  await wait('#pet:not([data-mouse])')
  assert.equal((await commands()).at(-1).enabled,false)
  await advance(450)
  await point(160,277)
  await wait('[data-prize=snack]:not([hidden])')
  await advance(570)
  await snap('follow-snack')
  await point(-100,230)
  await advance(1500)
  await step({done:false,returning:false,landing:false,flight:.3})
  await page.evaluate(()=>{Math.random=()=>0})
  await point(160,277)
  await wait('[data-prize=copter]:not([hidden])')
  await advance(540)
  await snap('follow-copter')
  await waitForMode('copter')
  assert.deepEqual((await commands()).at(-1),{enabled:true,source:'copter'})
  await page.evaluate(()=>send('pocket-visible',true))
  await wait('#pet:not([data-mouse])')
  assert.equal((await commands()).at(-1).enabled,false)
  await point(-100,0)
  await page.evaluate(()=>send('pocket-visible',false))
  await advance(750)
  for(const [prize,roll] of [['lens',.2],['grow',.4],['shrink',.55],['pencil',.7],['empty',.95]]){
    await page.evaluate(roll=>{Math.random=()=>roll},roll)
    await point(160,277)
    await wait('[data-prize='+prize+']:not([hidden])')
    await advance(480)
    await snap('follow-'+prize)
    await point(-100,230)
    await advance(1510)
    assert.equal((await commands()).length,4,'non-flight prize stays at home')
  }
  for(const [width,side] of [[192,.746],[640,.254]]){
    const height=width*1.125
    await page.setViewportSize({width,height})
    await page.waitForFunction(w=>document.querySelector('canvas').width===w*devicePixelRatio,width,{polling:50})
    await advance(300)
    await point(width*side,height*.775)
    await wait('[data-gesture=hold]')
    await advance(250)
    if(!realtime)await snap('follow-'+width)
    assert.ok(await page.locator('.hint').evaluate(el=>el.offsetHeight<36),'hold hint fits above the head')
    await point(width*side,height*.775,1)
    await wait('#pet:not([data-gesture])')
    await point(-100,0)
    await advance(400)
    assert.equal((await commands()).length,4,'click cancels the hold')
  }
  await page.setViewportSize({width:412,height:492})
  await page.goto('http://pet.test/panel.html')
  await wait('#mouse-play')
  await page.locator('#mouse-play').click()
  await wait('#mouse-play[aria-pressed=true]')
  await page.locator('#mouse-play').click({button:'right'})
  const panel=await page.evaluate(()=>calls)
  assert.equal(panel.filter(c=>c.command==='toggle_hand').length,1)
  assert.ok(panel.some(c=>c.event==='pet-command' && c.payload.type==='mouse'))
  assert.deepEqual(errors,[])
  console.log('PASS normal pointer, high five, held hand, takeoff, return, prizes and Windows controls')
}finally{
  if(!page.isClosed())await snap('follow-last').catch(()=>{})
  await browser.close()
}
