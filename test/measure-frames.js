// Runs only inside the test application's own WKWebView / WebView2.
// Count submitted WebGL frames, independently of requestAnimationFrame callbacks.
;(async()=>{
  const canvas=$('canvas'), pet=$('#pet'), gl=canvas.getContext('webgl2')
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const send=(type,value)=>window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to',{
    target:{kind:'AnyLabel',label:'pet'},event:'pet-command',payload:{type,value}
  })
  const prefs=JSON.parse(localStorage.getItem('dora-settings-v1'))||{}
  const {sensing=true,autonomous=true,sound=true,gaze=true,size=256,xlWidth=640}=prefs
  await send('set',{sensing:false,autonomous:false,sound:true,gaze:true,size:256})
  await send('timer',{op:'cancel'})
  await send('stop')
  const clear=gl.clear.bind(gl),read=gl.readPixels.bind(gl)
  let frames=[],reads=[],callbacks=0,pressAt,action,first,webUpdate
  new MutationObserver(()=>{if(pressAt!=null && action!==pet.dataset.action && webUpdate==null) webUpdate=performance.now()-pressAt}).observe(pet,{attributes:true,attributeFilter:["data-action"]})
  gl.clear=(...args)=>{
    const start=performance.now()
    if(pressAt!=null && action!==pet.dataset.action && !first) first=start-pressAt
    frames.push(start)
    return clear(...args)
  }
  gl.readPixels=(...args)=>{
    const start=performance.now()
    const out=read(...args)
    reads.push(performance.now()-start)
    return out
  }
  function frame(){callbacks++;requestAnimationFrame(frame)}
  requestAnimationFrame(frame)
  const percentile=(list,p)=>Math.round((list.sort((a,b)=>a-b)[Math.floor(list.length*p)]||0)*10)/10
  const measure=async(label,ms)=>{
    frames=[];callbacks=0;reads=[]
    const start=performance.now()
    await wait(ms)
    const span=performance.now()-start
    if(frames.length<2 || !callbacks) throw Error('No active display during '+label+' ('+document.visibilityState+')')
    const gaps=frames.slice(1).map((t,i)=>t-frames[i])
    report('frames '+JSON.stringify({label,pointWidth:canvas.clientWidth,pixels:canvas.width,fps:+(1000*frames.length/span).toFixed(1),
      raf:+(1000*callbacks/span).toFixed(1),medianMs:percentile(gaps,.5),p95Ms:percentile(gaps,.95),worstMs:percentile(gaps,.9999),
      over50ms:gaps.filter(ms=>ms>50.5).length,reads:reads.length,readP95Ms:percentile(reads,.95)}))
  }
  await wait(550)
  await measure('gaze sweep',3900)
  await send('set',{size:640,xlWidth:640})
  await wait(450)
  await measure('gaze sweep',3900)
  await send('set',{size:256})
  await send('set',{gaze:false})
  await wait(500)
  await measure('gaze disabled',1400)
  await send('set',{gaze:true})
  const click=type=>canvas.dispatchEvent(new PointerEvent(type,{
    bubbles:true,button:0,clientX:innerWidth*.5,clientY:innerHeight*.43,pointerId:50
  }))
  // A synthetic pointer has no OS capture. All app hit tests still execute.
  canvas.setPointerCapture=()=>{}
  const times=[]
  for(let i=0;i<5;i++){
    await send('stop')
    await wait(260)
    first=webUpdate=null;reads=[];action=pet.dataset.action;pressAt=performance.now()
    click('pointerdown');click('pointerup')
    await wait(i?450:1050)
    if(first==null) throw Error('Missing tap response '+JSON.stringify([i,action,pet.dataset.action,frames.length,callbacks,reads.length,innerWidth,pet.dataset.mode]))
    times.push({inputRead:+(reads[0]??0).toFixed(1),event:Math.round(webUpdate),gl:Math.round(first)})
    pressAt=null
  }
  report('tap to first submitted pose (ms) '+JSON.stringify(times))
  for(const w of [256,640]) {
    await send('set',{size:w,xlWidth:640})
    await send('sequence')
    await wait(480)
    await measure('sequence',2800)
    await send('stop')
    await wait(250)
    let n=0
    const change=()=>send('play',[1,2,0,6,16,9,17,18][n++%8])
    await change()
    const switcher=setInterval(change,410)
    await measure('rapid changes',2200)
    clearInterval(switcher)
    await send('stop')
  }
  await send('set',{sensing,autonomous,sound,gaze,size,xlWidth})
  await wait(350)
  report('PASS frame measurements')
})().catch(e=>report('FAIL frame probe '+e))
