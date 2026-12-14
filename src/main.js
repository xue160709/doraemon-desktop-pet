import {lang,t} from './locale.js'
import {preference,resolveLanguage,translate} from './i18n.js'
import { companion, preferences, selectedWidth } from './behavior.js'
import { desktop, native, on, pocket, publish } from './bridge.js'
import { stage } from './stage.js'

const $=selector=>document.querySelector(selector)
const pet=$('#pet'), canvas=$('canvas'), hint=$('.hint'), quick=$('#quick')
function localize(code) {
  const tr=key=>translate(code,key)
  document.documentElement.lang=code==='zh'?'zh-CN':code
  document.title=tr('哆啦 A 梦')
  pet.setAttribute('aria-label',document.title)
  canvas.setAttribute('aria-label',tr(canvasLabel))
  quick.title=tr('打开动作面板')
  quick.setAttribute('aria-label',quick.title)
  $('#error').firstChild.textContent=tr('模型加载失败')
  $('#error button').textContent=tr('重新载入')
  native('localize_menu',{title:document.title,labels:['打开动作面板','随机做个动作','睡觉 / 叫醒','隐藏 / 显示桌宠','回到右下角','退出哆啦 A 梦'].map(tr)})
}
const canvasLabel=canvas.getAttribute('aria-label')
localize(lang)
window.addEventListener('storage',e=>{
  if(e.key===preference) localize(resolveLanguage(e.newValue,navigator.language))
})
const key='dora-settings-v1'
let saved
try { saved=JSON.parse(localStorage.getItem(key)) } catch {}
const petLife=companion(__CATALOG__,saved)
const {state}=petLife
let panelOpen=!desktop, visible=true, ready=false, point=null, press=null, lastHit=false
let hintTimer, clickTimer, audio, frameToken, pollToken
let lastReport=0, lastSerial=-1, lastPaint=0, lastTick=0, seconds=0, stillFrames=0
let view

function showHint(text,duration) {
  clearTimeout(hintTimer)
  hint.hidden=!text
  hint.textContent=text
  if(text) hintTimer=setTimeout(()=>hint.hidden=true,duration)
}
function chime() {
  if(!state.sound || !window.AudioContext) return
  audio ??= new AudioContext()
  audio.resume()
  for(const [freq,volume,delay] of [[1175,.048,0],[1760,.027,.065],[2350,.015,0]]) {
    const at=audio.currentTime+delay, osc=audio.createOscillator(), gain=audio.createGain()
    osc.frequency.value=freq
    gain.gain.setValueAtTime(0,at)
    gain.gain.linearRampToValueAtTime(volume,at+.008)
    gain.gain.exponentialRampToValueAtTime(.0001,at+.89)
    osc.connect(gain).connect(audio.destination)
    osc.start(at)
    osc.stop(at+.9)
  }
}
function effects() {
  const id=__CATALOG__.moves[state.index].id
  const kind=state.mode==='sleep' ? 'sleep' : state.mode==='playing' ?
    ({Kiss:'heart',Bashful:'heart',Moved:'heart',Wink:'heart',Dance:'note',Whistle:'note',
      Cheer:'spark',Jump:'spark',Proud:'spark',Spin:'spark'})[id] : null
  const layer=$('#effects')
  layer.replaceChildren()
  if(!kind || !state.effects) return
  const art={
    heart:'<path fill="#ff5a70" d="M12 21C-8 9 5-2 12 6 19-2 32 9 12 21Z"/>',
    spark:'<path fill="#ffbf24" d="M12 1Q13 11 22 12 13 13 12 23 11 13 2 12 11 11 12 1Z"/>',
    note:'<path fill="#149fef" d="M9 4 21 1v14a4 3.5 0 1 1-3-3V6l-6 1.5V17a4 3.5 0 1 1-3-3Z"/>',
    sleep:'<path d="M5 5h14L5 19h14" stroke="#3299ea" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
  }
  for(let i=0;i<3;i++) {
    const item=document.createElement('span')
    item.className=kind
    item.innerHTML='<svg viewBox="0 0 24 24">'+art[kind]+'</svg>'
    layer.append(item)
  }
}
function update() {
  pet.dataset.mode=state.mode
  pet.dataset.action=state.mode==='playing' ? __CATALOG__.moves[state.index].id : ''
  pet.dataset.face=String(state.face)
  pet.dataset.paused=String(state.paused)
  if(lastSerial!==state.serial) {
    lastSerial=state.serial
    effects()
  }
  $('#effects').classList.toggle('paused',state.paused)
  if(panelOpen) publish(state)
}
async function resize(initial=false) {
  const width=selectedWidth(state)
  if(desktop) {
    state.limit=await native('resize_pet',{width,initial})
    if(panelOpen) publish(state)
  } else {
    pet.style.width=width+'px'
    pet.style.height=width*1.125+'px'
  }
}
function savePreferences() {
  try { localStorage.setItem(key,JSON.stringify(preferences(state))) } catch {}
}
function action(msg) {
  if(msg.type==='sync') { publish(state); return }
  if(press?.dragging) return
  showHint('')
  clearTimeout(clickTimer)
  const size=selectedWidth(state), fx=state.effects
  petLife.command(msg)
  stillFrames=0
  if(size!==selectedWidth(state)) resize()
  if(fx!==state.effects) effects()
  if(msg.type==='set') savePreferences()
  update()
}
function frame(now) {
  if(!visible) return
  const dt=lastTick ? Math.max(0,Math.min(.15,(now-lastTick)/1000)) : 0
  lastTick=now
  const moving=state.mode==='playing' || state.mode==='drag'
  const fps=moving ? 30 : state.mode==='sleep' ? 8 : pet.classList.contains('hover') ? 24 : 14
  const dirty=lastSerial!==state.serial
  if(!state.paused) {
    seconds+=dt
    petLife.tick(dt,panelOpen)
  }
  if(!state.paused || dirty) stillFrames=0
  if((now-lastPaint>=1000/fps-1 || dirty) && stillFrames<10) {
    if(state.paused) stillFrames++
    view.draw(state,seconds,Math.min(.12,(now-lastPaint)/1000),point)
    lastPaint=now
    if(lastSerial!==state.serial || (panelOpen && moving && now-lastReport>100)) {
      lastReport=now
      update()
    }
  }
  frameToken=requestAnimationFrame(frame)
}
function track(x,y) {
  point={x,y}
  const w=pet.clientWidth, h=pet.clientHeight
  const hover=x>0 && x<w && y>h*.1 && y<h
  pet.classList.toggle('hover',hover && !press)
  if(press || !desktop) return
  const inQuick=hover && Math.hypot(x-w*.85,y-h*.8)<quick.offsetWidth/2+1
  const hit=inQuick || (hover && view.opaque(x,y))
  if(hit!==lastHit) {
    lastHit=hit
    native('hit_test',{ignore:!hit}).catch(()=>{lastHit=!hit})
  }
}
// Ignored windows receive no pointermove. Poll locally so the transparent
// corners let clicks through and a sleeping pet can still be woken.
async function poll() {
  if(!visible) return
  let delay=42
  try {
    const p=await native('pointer')
    track(p.x,p.y)
    if(press || pet.classList.contains('hover')) delay=24
    else if(Math.hypot(p.x-pet.clientWidth/2,p.y-pet.clientHeight/2)>600) delay=112
  } catch {
    await native('hit_test',{ignore:false})
    lastHit=true
    delay=400
  }
  if(visible) pollToken=setTimeout(poll,delay)
}
function wire() {
  quick.onclick=()=>pocket(!panelOpen)
  // Some WebKit builds consume the native context menu before a DOM
  // contextmenu event fires. Accept secondary pointer-down and deduplicate.
  let secondaryAt=-Infinity
  pet.addEventListener('pointerdown',e=>{
    if(e.button!==2 && !(e.button===0 && e.ctrlKey)) return
    e.preventDefault()
    secondaryAt=performance.now()
    clearTimeout(clickTimer)
    if(!press) pocket(!panelOpen)
  })
  pet.oncontextmenu=e=>{
    e.preventDefault()
    clearTimeout(clickTimer)
    if(!press && performance.now()-secondaryAt>800) pocket(true)
  }
  document.addEventListener('keydown',e=>{
    if(e.repeat || (e.target===quick && e.key!=='Escape')) return
    if(e.key==='Escape') panelOpen ? pocket(false) : action({type:'stop'})
    else if(e.key==='Enter') pocket(!panelOpen)
    else if(e.key===' ') { e.preventDefault(); action({type:'random'}) }
  })
  if(!desktop) window.addEventListener('pointermove',e=>{
    const rect=canvas.getBoundingClientRect()
    track(e.clientX-rect.left,e.clientY-rect.top)
  })
  canvas.onpointerdown=e=>{
    if(e.button!==0 || e.ctrlKey || press || !view.opaque(e.offsetX,e.offsetY)) return
    e.preventDefault()
    showHint('')
    clearTimeout(clickTimer)
    const zone=view.zone(e.offsetX,e.offsetY)
    if(zone==='bell' && state.mode!=='sleep') chime()
    press={id:e.pointerId,x:e.screenX,y:e.screenY,zone,grab:{x:e.offsetX,y:e.offsetY},dragging:false}
    canvas.setPointerCapture(e.pointerId)
    petLife.rest()
  }
  canvas.onpointermove=e=>{
    if(!press || e.pointerId!==press.id) return
    const dx=e.screenX-press.x, dy=e.screenY-press.y
    if(!press.dragging && Math.hypot(dx,dy)>5) {
      press.dragging=true
      petLife.drag()
      update()
    }
    if(press.dragging) {
      if(desktop) native('drag_pet',{grab:press.grab,finish:false})
      else {
        const x=Math.max(0,Math.min(innerWidth-pet.clientWidth,e.clientX-press.grab.x))
        const y=Math.max(0,Math.min(innerHeight-pet.clientHeight,e.clientY-press.grab.y))
        Object.assign(pet.style,{position:'fixed',left:x+'px',top:y+'px',margin:'0'})
      }
    }
  }
  let previousTap=null
  function release(e) {
    if(!press || (e.pointerId!==undefined && e.pointerId!==press.id)) return
    const current=press
    press=null
    if(current.dragging) {
      if(desktop) native('drag_pet',{grab:current.grab,finish:true}).then(()=>{
        if(state.size===640) resize()
      })
      petLife.drop()
      previousTap=null
      update()
      return
    }
    if(e.type!=='pointerup') return
    const now=performance.now()
    if(previousTap && now-previousTap.time<280 && Math.hypot(e.screenX-previousTap.x,e.screenY-previousTap.y)<13) {
      previousTap=null
      petLife.act('Jump')
      update()
    } else {
      previousTap={x:e.screenX,y:e.screenY,time:now}
      clickTimer=setTimeout(()=>{ petLife.touch(current.zone,now); update() },245)
    }
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name,release)
  window.addEventListener('blur',release)
  window.addEventListener('resize',()=>{ stillFrames=0 })
  canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault(); fail(Error('WebGL context lost')) })
  canvas.addEventListener('webglcontextrestored',()=>location.reload())
}
function fail(error) {
  console.error(error)
  $('#error').hidden=false
  $('#error button').onclick=()=>location.reload()
  native('hit_test',{ignore:false})
  native('ready')
}
async function start() {
  if(!desktop) {
    document.body.classList.add('preview')
    await import('./panel.js')
  } else {
    const requested=await native('launch_size')
    if(requested) {
      state.size=requested
      savePreferences()
    }
  }
  await resize(true)
  view=await stage(canvas)
  wire()
  await on('pet-command',action)
  await on('monitor-changed',()=>resize())
  await on('pocket-visible',open=>{
    panelOpen=open
    petLife.rest()
    showHint('')
    update()
  })
  await on('pet-visible',v=>{
    if(visible===v) return
    visible=v
    cancelAnimationFrame(frameToken)
    clearTimeout(pollToken)
    if(visible && ready) {
      lastTick=0
      frameToken=requestAnimationFrame(frame)
      poll()
    }
  })
  petLife.act('Wave')
  view.draw(state,0,0,null)
  update()
  if(desktop) {
    await native('hit_test',{ignore:true})
    await native('ready')
    poll()
  }
  ready=true
  pet.dataset.ready='true'
  if(!localStorage.getItem('dora-welcome')) {
    showHint(t('摸摸头，右键打开面板'),5200)
    localStorage.setItem('dora-welcome','1')
  }
  frameToken=requestAnimationFrame(frame)
}
start().catch(fail)
