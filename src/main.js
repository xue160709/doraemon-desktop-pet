import {motionClock} from './cadence.js'
import {flightDirector} from './flight.js'
import {playSound,prepareSound,stopSound} from './sounds.js'
import {sceneScore,soundtrack} from './score.js'
import {monitor} from './world.js'
import {alarmSound,timerStep,restoreTimer,plan} from './timers.js'
import {message} from './clock-panel.js'
import {lang,t} from './locale.js'
import {preference,resolveLanguage,translate} from './i18n.js'
import { companion, preferences, selectedWidth } from './behavior.js'
import { desktop, native, on, pocket, publish, restartUpdate } from './bridge.js'
import { stage } from './stage.js'

const $=selector=>document.querySelector(selector)
const pet=$('#pet'), canvas=$('canvas'), hint=$('.hint'), quick=$('#quick')
const updateNotice=$('#update-notice')
let updateVersion=null
let language=lang
function localize(code) {
  language=code
  const tr=key=>translate(code,key)
  document.documentElement.lang=code==='zh'?'zh-CN':code
  document.title=tr('哆啦 A 梦')
  pet.setAttribute('aria-label',document.title)
  canvas.setAttribute('aria-label',tr(canvasLabel))
  quick.title=tr('打开动作面板')
  quick.setAttribute('aria-label',quick.title)
  $('#notice-later').textContent=tr('稍后再说')
  $('#notice-restart').textContent=tr('立即重启')
  if(updateVersion) renderUpdateNotice()
  $('#error').firstChild.textContent=tr('模型加载失败')
  $('#error button').textContent=tr('重新载入')
  native('localize_menu',{title:document.title,labels:['打开动作面板','随机做个动作','睡觉 / 叫醒','隐藏 / 显示桌宠','回到右下角','退出哆啦 A 梦','结束计时'].map(tr)})
}
const canvasLabel=canvas.getAttribute('aria-label')
localize(lang)
window.addEventListener('storage',e=>{
  if(e.key===preference) {localize(resolveLanguage(e.newValue,navigator.language));renderAlarm()}
})
const key='dora-settings-v1'
let saved
try { saved=JSON.parse(localStorage.getItem(key)) } catch {}
const storyKey='dora-stories-v1'
const petLife=companion(__CATALOG__,saved,Math.random,{
  read(){try{return JSON.parse(localStorage.getItem(storyKey))}catch{return null}},
  write(data){
    try {
      if(data) localStorage.setItem(storyKey,JSON.stringify(data))
      else localStorage.removeItem(storyKey)
    } catch {}
  }
})
const takes=new Map(__CATALOG__.scenes.map(row=>[row.id,row]))
const {state}=petLife
const foley=soundtrack(name=>playSound(name,'action'),()=>stopSound('action'))
let panelOpen=!desktop, visible=true, ready=false, press=null, lastHit=false
let hintTimer, clickTimer, pendingReply=null, previousTap=null, frameToken
let lastReport=0, lastSerial=-1, lastPaint=0, lastTick=0, seconds=0, stillFrames=0
const cadence=motionClock()
let view,lastDraw=-1,reading=false,nextRead=0,localMotion=0,lastPointer=null
const canPlayAction=()=>state.sound && !state.world?.quiet && state.timer?.status!=='due'
// Flight temporarily owns the renderer. Keep the original motion, sleep or
// paused playhead intact, including its last physical contact and timer.
const travelPose={serial:'travel',mode:'playing',scene:null,elapsed:0,face:-1,storyFace:-1}
const flight=flightDirector({
  scores:{FlyIn:sceneScore(takes.get('FlyIn')),FlyOut:sceneScore(takes.get('FlyOut'))},
  draw(frame,dt,rotor) {
    if(pet.dataset.flight!==frame.id) pet.dataset.flight=frame.id
    travelPose.scene=frame.id
    travelPose.elapsed=frame.time
    view.draw(travelPose,seconds,dt,null,rotor)
  },
  commit:(generation,immediate)=>native('visibility_frame',{generation,immediate}).catch(console.warn),
  cue(name) {
    if(canPlayAction()) playSound(name,'action')
  },
  leave:()=>petLife.depart(),
  land(returned) {
    if(returned) petLife.arrive()
    finishFlight()
    if(state.story==='delivered') interactionSound()
  }
})
function finishFlight() {
  delete pet.dataset.flight
  lastDraw=-1
  stillFrames=0
  nextRead=0
  lastPaint=performance.now()
  petLife.rest()
  renderAlarm()
  update()
}
function requestFlight(message) {
  if(message.generation<=flight.ticket()) return
  if(press?.dragging) petLife.drop(false)
  if(press && canvas.hasPointerCapture(press.id)) canvas.releasePointerCapture(press.id)
  press=lastPointer=previousTap=null
  cancelTap()
  dismissAck()
  showHint('')
  foley.advance({...state,paused:true})
  stopSound('action')
  lastHit=false
  native('hit_test',{ignore:true}).catch(console.warn)
  const animate=state.effects && !state.world?.quiet
  if(animate && canPlayAction() && (visible || message.visible)) prepareSound()
  flight.request(message,animate)
}
function windowChanged(message) {
  if(!flight.confirmed(message)) return
  const changed=visible!==message.visible
  visible=message.visible
  if(!visible) {
    cancelTap()
    dismissAck()
    stopSound('action')
  }
  if(message.immediate && ready) {
    // If the OS had to skip a landing, the undelivered note can fly again.
    if(state.note==='away') petLife.arrive(false)
    finishFlight()
  }
  if(changed) sense()
  if(visible && state.timer?.status==='running') changeTimer({op:'tick'})
  cancelAnimationFrame(frameToken)
  if(visible && ready) {
    lastTick=0
    frameToken=requestAnimationFrame(frame)
    nextRead=0
  }
}
const timerKey='dora-timer-v1'
let stored
try { stored=JSON.parse(localStorage.getItem(timerKey)) } catch {}
state.plan=plan(stored?.plan)
petLife.timing(restoreTimer(stored?.timer,Date.now()),false)
const alarm=$('#alarm')
const ack=$('#ack')
let ackTimer
function dismissAck() {
  clearTimeout(ackTimer)
  ack.hidden=true
  renderUpdateNotice()
}
function acknowledge(kind) {
  if(!visible || state.world?.quiet) return
  petLife.acknowledge(kind)
  ack.dataset.kind=kind
  ack.querySelector('.thumb').setAttribute('aria-label',translate(language,'赞！'))
  ack.querySelector('b').textContent=translate(language,'+5 分钟')
  ack.classList.toggle('animated',state.effects)
  ack.hidden=false
  ackTimer=setTimeout(dismissAck,2050)
  if(state.alarmSound) playSound(kind)
}
let deadlineTask,notified=false,waitingForSample=false
function renderUpdateNotice() {
  if(!updateVersion && updateNotice.hidden) return
  const focus=state.timer?.stage==='focus' && state.timer.status==='running'
  updateNotice.hidden=!updateVersion || !ready || !visible || waitingForSample || !!state.world?.quiet ||
    focus || state.timer?.status==='due' || !ack.hidden || state.mode==='sleep' || state.mode==='drag'
  if(!updateNotice.hidden) {
    const title=translate(language,'更新已下载')+' · v'+updateVersion
    const status=updateNotice.querySelector('strong')
    if(status.textContent!==title) status.textContent=title
  }
}
function renderAlarm() {
  renderUpdateNotice()
  alarm.hidden=!visible || waitingForSample || !!state.world?.quiet || state.timer?.status!=='due'
  if(alarm.hidden) return
  const tr=k=>translate(language,k)
  const [text,confirm]=message(state.timer,tr)
  alarm.querySelector('strong').textContent=text
  $('#confirm-time').textContent=confirm
  $('#snooze-time').textContent=tr('5 分钟后提醒')
  alarm.classList.toggle('ring',state.effects)
  if(!notified) {
    notified=true
    showHint('')
    if(!desktop && state.alarmSound) playSound(alarmSound(state.timer))
  }
}
let lastAlarm=''
function syncAlarm() {
  const timer=state.timer
  const end=timer?.status==='due'?0:timer?.status==='running'?timer.end:null
  const sound=end!=null && state.alarmSound && !waitingForSample && !state.world?.quiet ? alarmSound(timer) : null
  const payload={end,sound,active:!!timer}
  const key=JSON.stringify(payload)
  if(lastAlarm===key) return
  lastAlarm=key
  native('set_alarm',payload).catch(e=>{lastAlarm='';console.warn(e)})
}
function schedule() {
  const timer=state.timer
  clearTimeout(deadlineTask)
  const end=timer?.status==='running'?timer.end:null
  if(end!=null) deadlineTask=setTimeout(()=>changeTimer({op:'tick'}),Math.max(0,end-Date.now()))
  syncAlarm()
  renderAlarm()
}
function changeTimer({op,options}) {
  const previous=state.timer
  const timer=timerStep(previous,op,Date.now(),options)
  if(timer===previous) {
    if(op==='tick' && timer?.status==='running') schedule()
    return
  }
  dismissAck()
  if(timer?.status==='due' || op==='start') {
    cancelTap()
    previousTap=null
  }
  if(previous?.status==='due') stopSound('timer')
  if(timer?.status==='due' || op==='start' || op==='confirm' || op==='snooze') foley.cancel()
  if(timer) state.plan=timer.options
  notified=false
  petLife.timing(timer,timer?.status==='due' || op==='start' || op==='confirm')
  if(previous?.status==='due' && op==='snooze') acknowledge('later')
  else if(previous?.status==='due' && previous.stage==='reminder' && op==='confirm') acknowledge('praise')
  else if(timer?.status==='running' && timer.stage!=='reminder' && state.alarmSound && !state.world?.quiet &&
          (op==='start' || op==='confirm')) playSound(timer.stage==='focus'?'focus':'rest')
  try {localStorage.setItem(timerKey,JSON.stringify({plan:state.plan,timer}))} catch {}
  schedule()
  update()
}
const watch=monitor(applications=>native('computer_state',{applications}),world=>{
  if(world?.quiet && !state.world?.quiet) {stopSound('timer');dismissAck();cancelTap();previousTap=null}
  petLife.observe(world)
  foley.advance(state)
  if(world || !waitingForSample) {
    waitingForSample=false
    syncAlarm()
    renderAlarm()
  }
  if(ready) update()
})
let sampleTimeout
function sense() {
  clearTimeout(sampleTimeout)
  waitingForSample=visible && desktop && state.sensing
  if(waitingForSample) sampleTimeout=setTimeout(()=>{waitingForSample=false;syncAlarm();renderAlarm()},1500)
  watch(waitingForSample,state.applications)
}

function showHint(text,duration) {
  clearTimeout(hintTimer)
  hint.hidden=!text
  hint.textContent=text
  if(text) hintTimer=setTimeout(()=>hint.hidden=true,duration)
}
function interactionSound(contact) {
  if(!visible || flight.active() || state.mode!=='playing') {foley.cancel();return}
  const take=takes.get(state.scene)
  if(take) {
    foley.start(state,take.id,contact,sceneScore(take,state.recall))
    // Start the device silently before the first key lands at 0.367 s.
    if(take.id==='Typing' && !state.paused && canPlayAction()) prepareSound()
  } else foley.start(state,__CATALOG__.moves[state.index].id,contact)
}
// The two notes fill on the same authored contacts used by the audio.
// The open third note is legible with the interaction sound switched off.
const notes=$('#rhythm'), taps=takes.get('TapWait').markers.filter(m=>['tap','land'].includes(m.event))
function drawRhythm() {
  const visible=state.effects && state.scene==='TapWait' && state.elapsed>=taps[0].at
  if(!visible) {
    if(!notes.hidden) notes.hidden=true
    return
  }
  notes.hidden=false
  const filled=String(taps.filter(m=>m.at<=state.elapsed).length)
  if(notes.dataset.filled!==filled) notes.dataset.filled=filled
  const cue=filled==='2'?state.recall??'':''
  if(notes.dataset.cue!==cue) notes.dataset.cue=cue
}
function effects() {
  const id=state.scene??__CATALOG__.moves[state.index].id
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
  renderUpdateNotice()
  pet.dataset.mode=state.mode
  pet.dataset.action=state.mode==='playing' ? state.scene??__CATALOG__.moves[state.index].id : ''
  pet.dataset.story=state.story??''
  pet.dataset.face=String(state.face)
  pet.dataset.paused=String(state.paused)
  if(lastSerial!==state.serial) {
    lastSerial=state.serial
    effects()
  }
  drawRhythm()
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
function cancelTap() {
  clearTimeout(clickTimer)
  pendingReply=null
}
function action(msg) {
  if(msg.type==='dismissUpdate') {
    if(msg.value===updateVersion) {
      updateVersion=null
      renderUpdateNotice()
    }
    return
  }
  if(msg.type==='sync') { publish(state); return }
  if(msg.type==='timer') { changeTimer(msg.value);return }
  if(msg.type==='previewSound') {
    if(!state.world?.quiet) {
      foley.cancel()
      playSound(msg.value)
    }
    return
  }
  if(press?.dragging) return
  showHint('')
  cancelTap()
  const size=selectedWidth(state), fx=state.effects
  const previous=state.serial, waking=state.mode==='sleep'
  petLife.command(msg)
  if(state.serial!==previous) interactionSound(waking && ['sleep','pause'].includes(msg.type)?'wake':undefined)
  else foley.advance(state)
  stillFrames=0
  if(size!==selectedWidth(state)) resize()
  if(fx!==state.effects) effects()
  if(msg.type==='set') {
    savePreferences()
    if('sensing' in msg.value || 'applications' in msg.value) sense()
    if('alarmSound' in msg.value) {
      if(!state.alarmSound) stopSound('timer')
      syncAlarm()
    }
    if(fx!==state.effects) {
      ack.classList.toggle('animated',state.effects)
      renderAlarm()
    }
  }
  update()
}
function frame(now) {
  if(!visible) return
  const dt=lastTick ? Math.max(0,Math.min(.15,(now-lastTick)/1000)) : 0
  lastTick=now
  if(flight.active()) {
    flight.step(dt)
    if(!flight.current().hidden) frameToken=requestAnimationFrame(frame)
    return
  }
  const moving=state.mode==='playing' || state.mode==='drag'
  if(desktop) {
    if(lastPointer) {
      if(!press) track(lastPointer.x,lastPointer.y)
      lastPointer=null
    }
    if(press?.dragging && press.moved && !press.sending) moveWindow(press)
    else if(!press && !reading && now>=nextRead) poll(now)
  }
  if(!state.paused) {
    seconds+=dt
    const before=state.serial
    const readyBefore=state.snackReady, endingBefore=state.ending
    petLife.tick(dt,panelOpen,press?.reply??pendingReply)
    if(panelOpen && (readyBefore!==state.snackReady || endingBefore!==state.ending)) publish(state)
    if(before!==state.serial && (state.sequence || state.scene ||
       ['typing','watch','map','show'].includes(state.story))) interactionSound()
    else foley.advance(state)
  }
  const dirty=lastDraw!==state.serial
  if(!state.paused || dirty) stillFrames=0
  if(stillFrames<10 && cadence.paint(state,now,dirty)) {
    lastDraw=state.serial
    if(state.paused) stillFrames++
    view.draw(state,seconds,Math.min(.12,(now-lastPaint)/1000),cadence.aim)
    if(state.scene) drawRhythm()
    lastPaint=now
    if(lastSerial!==state.serial || (panelOpen && moving && now-lastReport>100)) {
      lastReport=now
      update()
    }
  }
  frameToken=requestAnimationFrame(frame)
}
function track(x,y) {
  const w=pet.clientWidth, h=pet.clientHeight
  cadence.move(x,y,w,h,performance.now())
  const hover=x>0 && x<w && y>h*.1 && y<h
  pet.classList.toggle('hover',hover && !press)
  if(press || !desktop) return
  const notice=alarm.hidden?updateNotice:alarm
  const inQuick=hover && Math.hypot(x-w*.85,y-h*(notice.hidden ? .8 : .44))<quick.offsetWidth/2+1
  const overNotice=!notice.hidden && x>=notice.offsetLeft && x<=notice.offsetLeft+notice.offsetWidth &&
    y>=notice.offsetTop && y<=notice.offsetTop+notice.offsetHeight
  const hit=inQuick || overNotice || (hover && view.hit(x,y))
  if(hit!==lastHit) {
    lastHit=hit
    native('hit_test',{ignore:!hit}).catch(()=>{lastHit=!hit})
  }
}
// Ignored windows receive no pointermove. Poll locally so the transparent
// corners let clicks through and a sleeping pet can still be woken.
async function poll(now) {
  reading=true
  const before=localMotion
  nextRead=now+cadence.pollDelay(now)
  try {
    const p=await native('pointer')
    if(visible && !flight.active() && !press && before===localMotion) track(p.x,p.y)
  } catch {
    nextRead=now+400
    await native('hit_test',{ignore:false}).catch(()=>{})
    lastHit=true
  } finally {reading=false}
}
// Only the latest pointer position matters to the OS. A fast mouse can send
// hundreds of events per second, while the display only shows one per frame.
async function moveWindow(current) {
  current.moved=false
  current.sending=true
  try {await native('drag_pet',{grab:current.grab,finish:false})}
  finally {current.sending=false}
}
function wire() {
  $('#notice-later').onclick=()=>{updateVersion=null;renderUpdateNotice()}
  $('#notice-restart').onclick=async ()=>{
    const version=updateVersion
    if(!version) return
    updateVersion=null
    renderUpdateNotice()
    try {await pocket(true);await restartUpdate(version)}
    catch {updateVersion=version;renderUpdateNotice()}
  }
  $('#confirm-time').onclick=()=>changeTimer({op:'confirm'})
  $('#snooze-time').onclick=()=>changeTimer({op:'snooze'})
  quick.onclick=()=>pocket(!panelOpen)
  // Some WebKit builds consume the native context menu before a DOM
  // contextmenu event fires. Accept secondary pointer-down and deduplicate.
  let secondaryAt=-Infinity
  pet.addEventListener('pointerdown',e=>{
    if(e.button!==2 && !(e.button===0 && e.ctrlKey)) return
    e.preventDefault()
    secondaryAt=performance.now()
    cancelTap()
    if(!press) pocket(!panelOpen)
  })
  pet.oncontextmenu=e=>{
    e.preventDefault()
    cancelTap()
    if(!press && performance.now()-secondaryAt>800) pocket(true)
  }
  document.addEventListener('keydown',e=>{
    if(e.repeat || (e.target.closest?.('button,input,select,#pocket') && e.key!=='Escape')) return
    if(e.key==='Escape') panelOpen ? pocket(false) : action({type:'stop'})
    else if(e.key==='Enter') pocket(!panelOpen)
    else if(e.key===' ') { e.preventDefault(); action({type:'random'}) }
  })
  window.addEventListener('pointermove',e=>{
    if(press || !visible || flight.active()) return
    localMotion++
    if(desktop) {
      // Inside the native window the newest event beats an older IPC reply.
      lastPointer={x:e.clientX,y:e.clientY}
    } else {
      const rect=canvas.getBoundingClientRect()
      track(e.clientX-rect.left,e.clientY-rect.top)
    }
  })
  canvas.onpointerdown=e=>{
    if(e.button!==0 || e.ctrlKey || press || flight.active() || !view.opaque(e.offsetX,e.offsetY)) return
    e.preventDefault()
    showHint('')
    cancelTap()
    const zone=view.zone(e.offsetX,e.offsetY)
    const side=zone==='hand'?view.handSide(e.offsetX,e.offsetY):undefined
    press={id:e.pointerId,x:e.screenX,y:e.screenY,zone,side,reply:petLife.replyToken(),take:state.scene?state.serial:null,
      grab:{x:e.offsetX,y:e.offsetY},dragging:false}
    canvas.setPointerCapture(e.pointerId)
    petLife.rest()
  }
  canvas.onpointermove=e=>{
    if(!press || e.pointerId!==press.id) return
    const dx=e.screenX-press.x, dy=e.screenY-press.y
    if(!press.dragging && Math.hypot(dx,dy)>5) {
      press.dragging=true
      foley.cancel()
      petLife.drag(press.reply)
      update()
    }
    if(press.dragging) {
      if(desktop) press.moved=true
      else {
        const x=Math.max(0,Math.min(innerWidth-pet.clientWidth,e.clientX-press.grab.x))
        const y=Math.max(0,Math.min(innerHeight-pet.clientHeight,e.clientY-press.grab.y))
        Object.assign(pet.style,{position:'fixed',left:x+'px',top:y+'px',margin:'0'})
      }
    }
  }
  function release(e) {
    if(!press || (e.pointerId!==undefined && e.pointerId!==press.id)) return
    const current=press
    press=null
    if(current.dragging) {
      if(desktop) native('drag_pet',{grab:current.grab,finish:true}).then(()=>{
        if(state.size===640) resize()
      })
      petLife.drop(e.type==='pointerup')
      interactionSound('drop')
      previousTap=null
      update()
      return
    }
    if(e.type!=='pointerup' || (current.take!=null && current.take!==state.serial)) return
    const now=performance.now()
    if(previousTap && now-previousTap.time<280 && Math.hypot(e.screenX-previousTap.x,e.screenY-previousTap.y)<13) {
      previousTap=null
      petLife.act('Jump')
      interactionSound()
      update()
    } else {
      previousTap={x:e.screenX,y:e.screenY,time:now}
      const answer=provisional=>{
        pendingReply=null
        // A timer or a change of scene can take priority while the second
        // click is still pending. Do not replay that tap against a new pose.
        if(current.take!=null && current.take!==state.serial) return
        const waking=state.mode==='sleep'
        const before=state.serial
        const commit=petLife.touch(current.zone,now,current.reply,current.side,provisional)
        if(before===state.serial) return
        if(commit) clickTimer=setTimeout(commit,280)
        const angry=!state.scene && __CATALOG__.moves[state.index].id==='Angry'
        interactionSound(waking?'wake':angry?'angry':current.zone==='snack'?'hand':current.zone)
        update()
      }
      // A double click during an actual invitation must not save a false
      // answer. Only hold those decisions, never an ordinary touch.
      if(current.reply!=null || state.story==='peace') {
        pendingReply=current.reply
        clickTimer=setTimeout(()=>answer(false),280)
      } else answer(true)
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
  await on('update-ready',version=>{
    updateVersion=version
    renderUpdateNotice()
  })
  await on('timer-wake',end=>{
    if(state.timer?.status==='running' && state.timer.end===end) changeTimer({op:'tick'})
  })
  await on('monitor-changed',()=>resize())
  await on('pocket-visible',open=>{
    panelOpen=open
    petLife.rest()
    showHint('')
    update()
  })
  await on('pet-visibility',requestFlight)
  await on('pet-visible',windowChanged)
  petLife.act('Wave')
  view.draw(state,0,0,null)
  update()
  if(desktop) {
    await native('hit_test',{ignore:true})
    await native('ready',{animated:true})
  }
  ready=true
  sense()
  schedule()
  pet.dataset.ready='true'
  if(!state.timer && !localStorage.getItem('dora-welcome')) {
    showHint(t('摸摸头，右键打开面板'),5200)
    localStorage.setItem('dora-welcome','1')
  }
  frameToken=requestAnimationFrame(frame)
}
start().catch(fail)
