import {pocketPrize} from './pocket-prize.js'
import {handPlay} from './hand-play.js'
import {mousePlayer} from './mouse.js'
import {alarmZoom,previewLayout} from './alarm-zoom.js'
import {motionClock} from './cadence.js'
import {flightDirector} from './flight.js'
import {playSound,prepareSound,stopSound} from './sounds.js'
import {sceneScore,soundtrack} from './score.js'
import {aiChimes,activityMonitor,agents,sources,selectedSources,waiting} from './activity.js'
import {sourceLabel,activityLabel} from './activity-labels.js'
import {monitor} from './world.js'
import {alarmSound,timerStep,restoreTimer,plan} from './timers.js'
import {message} from './clock-panel.js'
import {lang,t} from './locale.js'
import {preference,resolveLanguage,translate} from './i18n.js'
import {companion,preferences,selectedWidth} from './behavior.js'
import {desktop,native,on,pocket,publish,showActivity,publishProgress,readJSON,restartUpdate,writeJSON} from './bridge.js'
import {musicMouth} from './music-mouth.js'
import {stage} from './stage.js'

const $=selector=>document.querySelector(selector)
const pet=$('#pet'), canvas=$('canvas'), hint=$('.hint'), quick=$('#quick')
const later=$('#play-later'), praise=$('#praise-hint')
const updateNotice=$('#update-notice'), noticeStatus=updateNotice.querySelector('strong')
const activityNotice=$('#activity-notice')
const musicMark=$('#now-playing'), wechatMark=$('#wechat-unread')
const alarm=$('#alarm'), alarmTitle=alarm.querySelector('strong')
const confirmBtn=$('#confirm-time'), snoozeBtn=$('#snooze-time')
const ack=$('#ack'), ackThumb=ack.querySelector('.thumb'), ackBadge=ack.querySelector('b')
const effectsLayer=$('#effects'), notes=$('#rhythm')

const EFFECT_KIND={
  Kiss:'heart',Bashful:'heart',Moved:'heart',Wink:'heart',
  Dance:'note',Whistle:'note',Cheer:'spark',Jump:'spark',Proud:'spark',Spin:'spark'
}
const EFFECT_ART={
  heart:'<svg viewBox="0 0 24 24"><path fill="#ff5a70" d="M12 21C-8 9 5-2 12 6 19-2 32 9 12 21Z"/></svg>',
  spark:'<svg viewBox="0 0 24 24"><path fill="#ffbf24" d="M12 1Q13 11 22 12 13 13 12 23 11 13 2 12 11 11 12 1Z"/></svg>',
  note:'<svg viewBox="0 0 24 24"><path fill="#149fef" d="M9 4 21 1v14a4 3.5 0 1 1-3-3V6l-6 1.5V17a4 3.5 0 1 1-3-3Z"/></svg>',
  sleep:'<svg viewBox="0 0 24 24"><path d="M5 5h14L5 19h14" stroke="#3299ea" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'
}
const MENU_LABELS=['打开动作面板','随机做个动作','睡觉 / 叫醒','隐藏 / 显示桌宠','回到右下角','退出哆啦 A 梦','结束计时','圆手指针 · 开启 / 退出','跟随伙伴 · 开启 / 退出']
const SETTINGS_KEY='dora-settings-v1', STORY_KEY='dora-stories-v1', TIMER_KEY='dora-timer-v1'
const canvasLabel=canvas.getAttribute('aria-label')

let updateVersion=null, language=lang
function localize(code) {
  language=code
  const tr=key=>translate(code,key)
  document.documentElement.lang=code==='zh'?'zh-CN':code
  document.title=tr('哆啦 A 梦')
  pet.setAttribute('aria-label',document.title)
  canvas.setAttribute('aria-label',tr(canvasLabel))
  later.textContent=tr('下次再玩')
  praise.textContent=tr('点铃铛夸夸它')
  quick.title=tr('打开动作面板')
  quick.setAttribute('aria-label',quick.title)
  $('#notice-later').textContent=tr('稍后再说')
  $('#notice-restart').textContent=tr('立即重启')
  if(updateVersion || !activityNotice.hidden || !musicMark.hidden || !wechatMark.hidden) renderUpdateNotice()
  $('#error').firstChild.textContent=tr('模型加载失败')
  $('#error button').textContent=tr('重新载入')
  native('localize_menu',{title:document.title,labels:MENU_LABELS.map(tr)})
}
localize(lang)
window.addEventListener('storage',e=>{
  if(e.key===preference) {localize(resolveLanguage(e.newValue,navigator.language));renderAlarm()}
})

const petLife=companion(__CATALOG__,readJSON(SETTINGS_KEY),Math.random,{
  read:()=>readJSON(STORY_KEY),
  write:data=>writeJSON(STORY_KEY,data),
  readGrowth:()=>readJSON('dora-growth-v1'),
  writeGrowth:data=>writeJSON('dora-growth-v1',data),
  readMoments:()=>readJSON('dora-moments-v1'),
  writeMoments:data=>writeJSON('dora-moments-v1',data)
})
const takes=new Map([...__CATALOG__.scenes,...__CATALOG__.affect].map(row=>[row.id,row]))
const {state}=petLife
const lips=musicMouth(player=>native('music_levels',{player}))
const foley=soundtrack(name=>playSound(name,'action'),()=>stopSound('action'))
let panelOpen=!desktop, reportGrowth=false, reportProgress=false, visible=true, ready=false, press=null, lastHit=false
let hiddenAt=0, hintTimer, clickTimer, pendingTap=null, pendingReply=null, previousTap=null, frameToken
let lastReport=0, lastSerial=-1, lastPaint=0, lastTick=0, seconds=0, stillFrames=0
let view, lastDraw=-1, reading=false, nextRead=0, localMotion=0, lastPointer=null
let petW=0, petH=0
const cadence=motionClock()
const canPlayAction=()=>state.sound && !state.world?.quiet && state.timer?.status!=='due'

const travelPose={serial:'travel',mode:'playing',scene:null,elapsed:0,face:-1,storyFace:-1}
const flight=flightDirector({
  doors:{DoorIn:takes.get('DoorIn'),DoorOut:takes.get('DoorOut')},
  scores:Object.fromEntries([...takes].filter(([,s])=>s.flight || s.portal).map(([id,s])=>[id,sceneScore(s)])),
  draw(frame,dt,rotor) {
    if(pet.dataset.flight!==frame.id) pet.dataset.flight=frame.id
    travelPose.scene=frame.id
    travelPose.elapsed=frame.time
    view.draw(travelPose,seconds,dt,null,rotor)
  },
  commit:(generation,immediate)=>native('visibility_frame',{generation,immediate}).catch(console.warn),
  cue(name) { if(canPlayAction()) playSound(name,'action') },
  leave:()=>petLife.depart(),
  land(returned) {
    if(returned) petLife.arrive()
    finishFlight()
    if(state.story==='delivered') interactionSound()
  }
})
function finishFlight() {
  delete pet.dataset.flight
  lastDraw=-1; stillFrames=0; nextRead=0
  lastPaint=performance.now()
  petLife.rest()
  renderAlarm()
  update()
}
function requestFlight(message) {
  if(mouse) stopMouse()
  clearGesture()
  if(message.generation<=flight.ticket()) return
  clearTimeout(press?.hold)
  if(press?.stroking) petLife.endStroke(false)
  if(press?.dragging) petLife.drop(false)
  if(press && canvas.hasPointerCapture(press.id)) canvas.releasePointerCapture(press.id)
  press=lastPointer=previousTap=null
  cancelTap(); dismissAck(); showHint('')
  if(!message.visible) petLife.finishSong()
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
  if(!visible) { lips.stop(); cancelTap(); dismissAck(); stopSound('action') }
  if(changed && !visible) hiddenAt=Date.now()
  if(changed && visible && hiddenAt) {
    petLife.elapse(Math.max(0,(Date.now()-hiddenAt)/1000))
    hiddenAt=0
  }
  if(message.immediate && ready) {
    if(changed && !visible) petLife.depart()
    if(state.note==='away' && visible) petLife.arrive(changed)
    finishFlight()
  }
  if(changed) { sense(); renderAlarm() }
  if(visible && state.timer?.status==='running') changeTimer({op:'tick'})
  cancelAnimationFrame(frameToken)
  if(visible && ready) {
    lastTick=0; nextRead=0
    frameToken=requestAnimationFrame(frame)
  }
}

const stored=readJSON(TIMER_KEY)
state.plan=plan(stored?.plan)
petLife.timing(restoreTimer(stored?.timer,Date.now()),false)

let ackTimer, deadlineTask, notified=false, waitingForSample=false, lastAlarm=''
function dismissAck() {
  clearTimeout(ackTimer)
  ack.hidden=true
  renderUpdateNotice()
}
function acknowledge(kind) {
  if(!visible || state.world?.quiet) return
  petLife.acknowledge(kind)
  ack.dataset.kind=kind
  ackThumb.setAttribute('aria-label',translate(language,'赞！'))
  ackBadge.textContent=translate(language,'+5 分钟')
  ack.classList.toggle('animated',state.effects)
  ack.hidden=false
  ackTimer=setTimeout(dismissAck,2050)
  if(state.alarmSound) playSound(kind)
}
const ACTIVITY_KEY='dora-sources-v1'
const PREVIEW_KEY='dora-question-previews-v1'
const enabledApps=()=>state.activity?.active??[]
const needsAttention=item=>waiting(item) && !item.snoozed
const nextChime=aiChimes()
let mentioned='',activeSong=null,compactTimer
let songStopped=false,resumeSongAt=0,newSong=false
const activity=activityMonitor((enabled,previews)=>native('read_activity',{enabled,previews}),snapshot=>{
  state.activity=snapshot
  const song=snapshot.items.find(x=>x.kind==='playing')
  if(song?.player!==activeSong){
    if(!state.manual) petLife.finishSong()
    activeSong=song?.player
    newSong=!!activeSong
    songStopped=false
    resumeSongAt=0
  }
  if(!ready) return
  renderUpdateNotice()
  if(panelOpen) publish(state)
})
function renderActivity(){
  const notice=state.activity?.notice
  const focus=state.timer?.stage==='focus' && state.timer.status==='running'
  const blocked=!ready || !visible || waitingForSample || state.world?.quiet || state.world?.passive ||
    focus || state.timer?.status==='due' || !ack.hidden || state.mode==='sleep' || state.mode==='drag' || flight.active()
  // A completion or chat bubble can coexist with music. Only actionable
  // requests, failures and quiet states take the microphone away.
  const urgent=notice && (waiting(notice) || notice.kind==='failed')
  if(urgent) petLife.interruptFeeling()
  if((blocked || urgent) && state.scene==='Sing' && !state.manual) {
    resumeSongAt=state.elapsed
    if(state.paused) songStopped=true
    petLife.finishSong()
  }
  activityNotice.hidden=blocked || !notice
  // Playback is continuous. Keep the indicator independent of idle slots,
  // input activity and higher-priority bubbles, without interrupting a pose.
  const unread=state.activity?.items.find(i=>i.source==='wechat' && i.kind==='unread')
  wechatMark.hidden=blocked || !unread
  if(!wechatMark.hidden) {
    const tr=key=>translate(language,key)
    const label=tr('微信')+' · '+activityLabel(unread,tr)
    const count=unread.count>99?'99+':unread.count>0?String(unread.count):'•'
    if(wechatMark.title!==label) {
      wechatMark.title=label
      wechatMark.setAttribute('aria-label',label)
      wechatMark.querySelector('b').textContent=count
    }
  }
  musicMark.hidden=blocked || !activeSong
  if(!musicMark.hidden) {
    const tr=key=>translate(language,key)
    const label=activityLabel({kind:'playing',player:activeSong},tr)
    musicMark.setAttribute('aria-label',tr('音乐播放')+' · '+label)
    musicMark.classList.toggle('still',!state.effects || state.paused || !!state.world?.conserve)
  }
  if(!notice && mentioned) {
    mentioned=''
    clearTimeout(compactTimer)
    delete activityNotice.dataset.compact
  }
  if(blocked) return
  const chime=nextChime(state.activity?.items??[],state.aiSound && !state.paused)
  // Use the protected notification channel so the accompanying animation
  // cannot silence the cue when it starts or changes poses.
  if(chime) playSound(chime)
  const free=state.mode==='idle' && !state.paused && !press && !pendingReply && state.autonomous && !state.world?.conserve
  if(activeSong && free && !songStopped && !urgent && !state.beside && !state.canComfort) {
    if(newSong) {petLife.music();newSong=false}
    petLife.act('Sing')
    state.elapsed=resumeSongAt
    resumeSongAt=0
  }
  if(!notice) return
  const tr=key=>translate(language,key)
  const count=state.activity.items.filter(needsAttention).length
  activityNotice.dataset.kind=notice.kind
  activityNotice.querySelector('strong').textContent=sourceLabel(notice.source,tr,true)+' · '+activityLabel(notice,tr)
  $('#activity-view').textContent=count===1 && notice.kind==='question'?tr('去回答'):tr('查看')+(count>1?' ('+count+')':'')
  $('#activity-later').textContent=waiting(notice)?tr('暂缓 5 分钟'):tr('知道了')
  const token=notice.key+notice.at
  if(token===mentioned) return
  mentioned=token
  clearTimeout(compactTimer)
  delete activityNotice.dataset.compact
  if(waiting(notice)) compactTimer=setTimeout(()=>activityNotice.dataset.compact='true',9000)
  showHint('')
  if(free && state.mode==='idle') petLife.act(({question:'Curious',approval:'Wave',unread:'LookAround',failed:'Shrug',finished:'Cheer'})[notice.kind])
}
function renderSocialCue() {
  const blocked=state.paused || !visible || flight.active() || state.world?.quiet || state.world?.passive ||
    state.timer?.status==='due' || state.timer?.stage==='focus' && state.timer.status==='running' ||
    !ack.hidden || !activityNotice.hidden || !updateNotice.hidden || !hint.hidden
  later.hidden=blocked || !state.invitation
  praise.hidden=blocked || !state.praise || !state.effects || state.mode!=='idle'
}
function renderUpdateNotice() {
  renderActivity()
  renderSocialCue()
  if(!updateVersion && updateNotice.hidden) return
  const focus=state.timer?.stage==='focus' && state.timer.status==='running'
  updateNotice.hidden=!activityNotice.hidden || !updateVersion || !ready || !visible || waitingForSample || !!state.world?.quiet ||
    focus || state.timer?.status==='due' || !ack.hidden || state.mode==='sleep' || state.mode==='drag'
  renderSocialCue()
  if(!updateNotice.hidden) {
    const title=translate(language,'更新已下载')+' · v'+updateVersion
    if(noticeStatus.textContent!==title) noticeStatus.textContent=title
  }
}
function renderAlarm() {
  if(state.timer?.status==='due' && mouse)stopMouse()
  renderUpdateNotice()
  alarm.hidden=!visible || waitingForSample || !!state.world?.quiet || state.timer?.status!=='due'
  zoom.show(alarm.hidden || flight.active()?null:state.timer)
  if(alarm.hidden) return
  const tr=k=>translate(language,k)
  const [text,confirm]=message(state.timer,tr)
  alarmTitle.textContent=text
  confirmBtn.textContent=confirm
  snoozeBtn.textContent=tr('5 分钟后提醒')
  alarm.classList.toggle('ring',state.effects)
  if(!notified) {
    notified=true
    showHint('')
    if(!desktop && state.alarmSound) playSound(alarmSound(state.timer))
  }
}
function syncAlarm() {
  const timer=state.timer
  const end=timer?.status==='due'?0:timer?.status==='running'?timer.end:null
  const sound=end!=null && state.alarmSound && !waitingForSample && !state.world?.quiet ? alarmSound(timer) : null
  const payload={end,sound,active:!!timer}
  const key=`${end}|${sound}|${payload.active}`
  if(lastAlarm===key) return
  lastAlarm=key
  native('set_alarm',payload).catch(e=>{lastAlarm='';console.warn(e)})
}
function schedule() {
  clearTimeout(deadlineTask)
  const end=state.timer?.status==='running'?state.timer.end:null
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
  if(timer?.status==='due' || op==='start') { cancelTap(); previousTap=null }
  if(previous?.status==='due') stopSound('timer')
  if(timer?.status==='due' || op==='start' || op==='confirm' || op==='snooze') foley.cancel()
  if(timer) state.plan=timer.options
  notified=false
  petLife.timing(timer,timer?.status==='due' || op==='start' || op==='confirm')
  if(previous?.status==='due' && op==='snooze') acknowledge('later')
  else if(previous?.status==='due' && previous.stage==='reminder' && op==='confirm') acknowledge('praise')
  else if(timer?.status==='running' && timer.stage!=='reminder' && state.alarmSound && !state.world?.quiet &&
          (op==='start' || op==='confirm')) playSound(timer.stage==='focus'?'focus':'rest')
  writeJSON(TIMER_KEY,{plan:state.plan,timer})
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
  if(text) hintTimer=setTimeout(()=>{hint.hidden=true;renderSocialCue()},duration)
}
function interactionSound(contact) {
  if(!visible || flight.active() || state.mode!=='playing') {foley.cancel();return}
  const take=takes.get(state.scene)
  if(take) {
    foley.start(state,take.id,contact,sceneScore(take,state.recall))
    if(take.id==='Typing' && !state.paused && canPlayAction()) prepareSound()
  } else foley.start(state,__CATALOG__.moves[state.index].id,contact)
}

const taps=takes.get('TapWait').markers.filter(m=>m.event==='tap' || m.event==='land')
function drawRhythm() {
  const show=state.effects && state.scene==='TapWait' && state.elapsed>=taps[0].at
  if(!show) {
    if(!notes.hidden) notes.hidden=true
    return
  }
  notes.hidden=false
  let count=0
  for(let i=0;i<taps.length;i++) if(taps[i].at<=state.elapsed) count++
  const filled=String(count)
  if(notes.dataset.filled!==filled) notes.dataset.filled=filled
  const cue=count===2?state.recall??'':''
  if(notes.dataset.cue!==cue) notes.dataset.cue=cue
}
function effects() {
  const id=state.scene??__CATALOG__.moves[state.index].id
  const kind=state.mode==='sleep' ? 'sleep' : state.mode==='playing' ? EFFECT_KIND[id] : null
  if(!kind || !state.effects) {
    if(effectsLayer.childElementCount) effectsLayer.replaceChildren()
    return
  }
  const html=EFFECT_ART[kind]
  const frag=document.createDocumentFragment()
  for(let i=0;i<3;i++) {
    const item=document.createElement('span')
    item.className=kind
    item.innerHTML=html
    frag.append(item)
  }
  effectsLayer.replaceChildren(frag)
}
function setAttr(el,key,val) { if(el.dataset[key]!==val) el.dataset[key]=val }
function update() {
  renderUpdateNotice()
  setAttr(pet,'mode',state.mode)
  setAttr(pet,'action',state.mode==='playing' ? state.scene??__CATALOG__.moves[state.index].id : '')
  setAttr(pet,'story',state.story??'')
  setAttr(pet,'face',String(state.face))
  setAttr(pet,'paused',String(state.paused))
  if(lastSerial!==state.serial) {
    lastSerial=state.serial
    effects()
  }
  drawRhythm()
  effectsLayer.classList.toggle('paused',state.paused)
  if(panelOpen) publish(state)
}
const slot=desktop?null:document.createElement('div')
const zoom=alarmZoom({
  actor:$('#actor'),selected:()=>selectedWidth(state),
  animated:()=>state.effects && visible && !state.world?.quiet && !flight.active() &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches,
  busy:()=>!!press,
  async apply(params) {
    const layout=desktop?await native('resize_pet',params):previewLayout(pet,slot,params)
    alarm.style.setProperty('--normal-width',Math.min(params.width,layout.limit)+'px')
    if(desktop) {
      state.limit=layout.limit
      if(panelOpen) publish(state)
    }
    stillFrames=0; lastDraw=-1; nextRead=0
    petW=pet.clientWidth; petH=pet.clientHeight
    return layout
  }
})
const {resize}=zoom
const savePreferences=()=>writeJSON(SETTINGS_KEY,preferences(state))
function cancelTap() {
  clearTimeout(clickTimer)
  previousTap=pendingReply=pendingTap=null
}
function confirmTap() {
  const apply=pendingTap
  cancelTap()
  apply?.()
}
function deferTap(callback) {
  pendingTap=callback
  clickTimer=setTimeout(confirmTap,280)
}
function nearTap(e,now) {
  return previousTap && now-previousTap.time<280 && Math.hypot(e.screenX-previousTap.x,e.screenY-previousTap.y)<13
}

const macHand=navigator.platform.includes('Mac')
const handCue=(kind,prize)=>{if(macHand)native('hand_cue',{kind,prize}).catch(console.warn)}
const hands=handPlay(handCue,{automatic:desktop})
const drawPrize=pocketPrize($('#actor'))
function clearGesture(){
  if(pet.dataset.gesture==='hold')showHint('')
  delete pet.dataset.gesture
  pet.classList.remove('hand-dizzy')
  drawPrize(null)
  hands.cancel()
}
const handFree=()=>visible && !flight.active() && !state.paused && !state.sequence &&
  !state.chapter && !state.scene && !state.manual && !state.world?.quiet &&
  state.mode!=='sleep' && state.mode!=='drag' && state.timer?.status!=='due' && !press &&
  !mouse && !zoom.moving() && !pendingTap && !pendingReply && !state.affect.conflict
let mouse=null
function miniTransition(scale,leaving){
  const small={transform:'scale('+scale+')',transformOrigin:'50% 95%'}
  const full={transform:'scale(1)',transformOrigin:'50% 95%'}
  return canvas.animate(leaving?[full,small]:[small,full],{
    duration:leaving?165:230,easing:'cubic-bezier(.22,.72,.25,1)',fill:leaving?'forwards':'none'
  })
}
function stopMouse(returned=false) {
  if(!mouse)return
  stopSound('action')
  const run=mouse
  run.shrink?.cancel()
  mouse=null
  delete pet.dataset.mouse
  delete pet.dataset.chase
  lastPointer=null
  lastHit=false; nextRead=0; lastDraw=-1; stillFrames=0
  native('mouse_mode',{enabled:false}).then(()=>{
    if(returned && run.scale<1 && !mouse && visible && !flight.active())miniTransition(run.scale,false)
  }).catch(console.warn)
  petLife.rest()
}
async function startMouse(source="manual"){
  if(mouse || !desktop || !ready || !visible || press || flight.active() || zoom.moving() || state.timer?.status==='due')return
  clearGesture()
  hands.depart()
  cancelTap(); showHint(''); dismissAck(); stopSound('action'); lips.stop()
  pet.classList.remove('hover')
  lastPointer=null; lastHit=false
  const animate=source!=='manual' && state.effects && !matchMedia('(prefers-reduced-motion: reduce)').matches
  const run=mouse={player:mousePlayer(__CATALOG__.moves),busy:true,next:0,angle:0,source,scale:animate?96/pet.clientWidth:1}
  pet.dataset.mouse='true'
  try {
    if(panelOpen)await pocket(false)
    if(mouse!==run)return
    if(run.scale<1){
      await native('hit_test',{ignore:true})
      if(mouse!==run)return
      run.shrink=miniTransition(run.scale,true)
      await run.shrink.finished
      if(mouse!==run)return
    }
    await native('mouse_mode',{enabled:true,source})
    run.shrink?.cancel()
    run.busy=false
  }catch(e){if(mouse===run){console.warn(e);stopMouse()}}
}
function mouseFrame(now,dt){
  const run=mouse
  if(!run.busy && now>=run.next){
    run.busy=true
    run.next=now+16
    native('mouse_step').then(data=>{
      if(mouse!==run)return
      if(data.motion?.done){stopMouse(true);return}
      run.player.sample(data,performance.now())
    }).catch(e=>{if(mouse===run){console.warn(e);stopMouse()}})
      .finally(()=>{run.busy=false})
  }
  petLife.elapse(dt)
  seconds+=dt
  if(now-lastPaint>=16 && run.shrink?.playState!=='running'){
    const pose=run.player.pose(now)
    const paintDt=Math.min(.12,(now-lastPaint)/1000)
    const chase=pose.returning?'return':pose.serial.slice(6)
    if(pet.dataset.chase!==chase){
      if(chase==='FlyOut' && canPlayAction())playSound('takeoff','action')
      if(chase==='FlyIn' && canPlayAction())playSound('land','action')
      pet.dataset.chase=chase
    }
    run.angle+=29.85*paintDt*Math.min(1,(pose.mouseFlight?.flight??1)*1.8)
    view.draw(pose,seconds,paintDt,null,pose.scene?rotor=>{rotor.rotation.y=run.angle}:null)
    lastPaint=now
  }
}
function action(msg) {
  if(msg.type==='mouse'){if(mouse)stopMouse();else startMouse();return}
  if(mouse && !['timer','sync'].includes(msg.type))stopMouse()
  if(msg.type==='source' && desktop && sources.includes(msg.value)) {
    const list=enabledApps(),next=list.includes(msg.value)?list.filter(s=>s!==msg.value):[...list,msg.value]
    writeJSON(ACTIVITY_KEY,next)
    const previews=!!state.activity?.previews && next.some(s=>agents.includes(s))
    if(!previews) writeJSON(PREVIEW_KEY,null)
    if(!next.includes('music') && state.musicMouth) {
      state.musicMouth=false
      lips.stop()
      savePreferences()
    }
    activity.select(next,previews)
    return
  }
  if(msg.type==='questionPreviews' && desktop && enabledApps().some(s=>agents.includes(s))) {
    const previews=msg.value===true
    writeJSON(PREVIEW_KEY,previews||null)
    activity.select(enabledApps(),previews)
    return
  }
  if(msg.type==='clearActivity') {activity.dismiss(msg.value,false);return}
  if(msg.type==='dismissUpdate') {
    if(msg.value===updateVersion) { updateVersion=null; renderUpdateNotice() }
    return
  }
  if(msg.type==='watchGrowth') {
    reportGrowth=msg.value===true
    if(reportGrowth) publish(state)
    return
  }
  if(msg.type==='sync') {
    reportProgress=!!msg.value
    publish(state)
    return
  }
  if(msg.type==='timer') { changeTimer(msg.value); return }
  if(msg.type==='previewSound') {
    if(!state.world?.quiet && state.timer?.status!=='due') { foley.cancel(); playSound(msg.value) }
    return
  }
  if(press?.dragging) return
  showHint(''); cancelTap();previousTap=null
  const size=selectedWidth(state), fx=state.effects
  const previous=state.serial, waking=state.mode==='sleep'
  if(activeSong) {
    if((msg.type==='stop' && state.scene==='Sing') || (msg.type==='face' && msg.value>=0 && msg.value!==state.face)) {
      songStopped=true
      resumeSongAt=0
    } else if(msg.type==='sing' || msg.type==='face' || (msg.type==='set' && msg.value?.autonomous===true)) {
      songStopped=false
      resumeSongAt=0
    }
  }
  // With a player running, the Sing button resumes continuous mode directly.
  if(msg.type==='sing' && activeSong && state.autonomous && !musicMark.hidden &&
     !waiting(state.activity?.notice??{}) && state.activity?.notice?.kind!=='failed') {
    if(state.scene!=='Sing' || state.manual) petLife.act('Sing')
    state.paused=false
  } else petLife.command(msg)
  if(state.serial!==previous) interactionSound(waking && (msg.type==='sleep' || msg.type==='pause')?'wake':undefined)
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
  const oldMood=state.affect, oldPraise=state.praise, oldBeside=state.beside
  const elapsed=lastTick?Math.max(0,(now-lastTick)/1000):0
  const dt=Math.min(.15,elapsed)
  // Story contacts run on the playhead. Affect also rests during a long
  // system sleep, without fast-forwarding the performance or its rewards.
  if(elapsed>dt) petLife.elapse(elapsed-dt)
  lastTick=now
  if(flight.active()) {
    lips.stop()
    flight.step(dt)
    if(!flight.current().hidden) frameToken=requestAnimationFrame(frame)
    return
  }
  if(mouse && mouse.source!=='manual' && (state.world?.quiet || state.paused))stopMouse()
  if(mouse){
    mouseFrame(now,dt)
    frameToken=requestAnimationFrame(frame)
    return
  }
  if(desktop) {
    if(lastPointer) {
      if(!press) track(lastPointer.x,lastPointer.y,lastPointer.buttons)
      lastPointer=null
    }
    if(press?.dragging && press.moved && !press.sending) moveWindow(press)
    else if(!press && !reading && now>=nextRead) poll(now)
  }
  if(mouse){frameToken=requestAnimationFrame(frame);return}
  if(desktop && state.autonomous && state.mode==='idle' && handFree() && !state.world?.conserve &&
      !panelOpen && !state.beside && !state.activity?.notice && !state.timer && !pet.classList.contains('hover')){
    hands.invite(now)
  }
  const gesture=hands.frame(now,handFree())
  if(state.paused || gesture) petLife.elapse(dt)
  else {
    seconds+=dt
    const {serial,snackReady,ending,snack,canWatch,canGive,note,hasMoments}=state
    petLife.tick(dt,panelOpen,press?.reply??press?.comfort??pendingReply)
    // A story can change the saved parcel or letter in the middle of a clip.
    // Send those events immediately, even when the playhead is collapsed.
    if(panelOpen && serial===state.serial && (snackReady!==state.snackReady || ending!==state.ending ||
       snack!==state.snack || canWatch!==state.canWatch || canGive!==state.canGive || note!==state.note ||
       hasMoments!==state.hasMoments)) publish(state)
    if(serial!==state.serial && (state.sequence || state.scene ||
       ['typing','watch','map','show','choice'].includes(state.story))) interactionSound()
    else foley.advance(state)
  }
  if(oldPraise!==state.praise || oldBeside!==state.beside) renderSocialCue()
  if(panelOpen && reportGrowth && oldMood!==state.affect && (oldMood.v!==state.affect.v || oldMood.a!==state.affect.a || oldMood.mood!==state.affect.mood ||
     oldMood.changed!==state.affect.changed || oldMood.settling!==state.affect.settling ||
     oldMood.cause!==state.affect.cause || oldBeside!==state.beside ||
     oldMood.bond.some((v,i)=>v!==state.affect.bond[i]))) publish(state)
  const singing=desktop && state.musicMouth && activeSong && state.scene==='Sing' && !state.paused && !musicMark.hidden
  const mouth=lips.sample(singing?activeSong:'',now)
  if(gesture?.launch){
    startMouse('copter')
    frameToken=requestAnimationFrame(frame)
    return
  }
  if(pet.dataset.gesture!==gesture?.type){
    if(pet.dataset.gesture==='hold')showHint('')
    if(gesture)pet.dataset.gesture=gesture.type
    else delete pet.dataset.gesture
    if(canPlayAction() && gesture?.type==='slap')playSound('hand','action')
    if(canPlayAction() && gesture?.type==='pocket')playSound('rustle','action')
    if(gesture?.type==='hold')showHint(translate(language,'移开鼠标，带我走！'),2200)
  }
  drawPrize(gesture,gesture?.type==='pocket'?view.pocketOrigin():null,macHand && hands.active())
  const dirty=lastDraw!==state.serial || !!gesture
  const dizzy=gesture?.type==='dizzy' && gesture.t>1.12
  if(pet.classList.contains('hand-dizzy')!==dizzy)pet.classList.toggle('hand-dizzy',dizzy)
  if(!state.paused || dirty) stillFrames=0
  if(stillFrames<10 && cadence.paint(state,now,dirty)) {
    lastDraw=state.serial
    if(state.paused) stillFrames++
    view.draw(state,seconds,Math.min(.12,(now-lastPaint)/1000),cadence.aim,null,mouth,gesture)
    if(state.scene) drawRhythm()
    lastPaint=now
    if(lastSerial!==state.serial) {
      lastReport=now
      update()
    } else if(panelOpen && reportProgress && state.mode==='playing' && !state.paused && now-lastReport>100) {
      lastReport=now
      publishProgress(state)
    }
  }
  frameToken=requestAnimationFrame(frame)
}

function track(x,y,buttons=0) {
  const w=petW||pet.clientWidth, h=petH||pet.clientHeight
  cadence.move(x,y,w,h,performance.now())
  const hover=x>0 && x<w && y>h*.1 && y<h
  pet.classList.toggle('hover',hover && !press)
  if(press || !desktop) return
  const notice=!alarm.hidden?alarm:!activityNotice.hidden?activityNotice:updateNotice
  const inQuick=hover && Math.hypot(x-w*.85,y-h*(notice.hidden ? .8 : .44))<quick.offsetWidth/2+1
  const overNotice=!notice.hidden && x>=notice.offsetLeft && x<=notice.offsetLeft+notice.offsetWidth &&
    y>=notice.offsetTop && y<=notice.offsetTop+notice.offsetHeight
  const overWechat=!wechatMark.hidden && x>=wechatMark.offsetLeft && x<=wechatMark.offsetLeft+wechatMark.offsetWidth &&
    y>=wechatMark.offsetTop && y<=wechatMark.offsetTop+wechatMark.offsetHeight
  if(zoom.moving() && hover) {
    const rect=canvas.getBoundingClientRect()
    x=(x-rect.left)*w/rect.width
    y=(y-rect.top)*h/rect.height
  }
  const overLater=!later.hidden && x>=later.offsetLeft && x<=later.offsetLeft+later.offsetWidth &&
    y>=later.offsetTop && y<=later.offsetTop+later.offsetHeight
  const area=hover && !inQuick && !overNotice && !overWechat && !overLater
    ?view.handArea(x,y,hands.active()?8:0):''
  const source=hands.move(x,y,performance.now(),area,handFree() && !buttons,h)
  if(source){startMouse(source);return}
  const hit=overLater || inQuick || overNotice || overWechat || (hover && view.hit(x,y))
  if(hit!==lastHit) {
    lastHit=hit
    native('hit_test',{ignore:!hit}).catch(()=>{lastHit=!hit})
  }
}
async function poll(now) {
  reading=true
  const before=localMotion
  nextRead=now+cadence.pollDelay(now)
  try {
    const p=await native('pointer')
    if(!mouse && visible && !flight.active() && !press && before===localMotion) track(p.x,p.y,p.buttons)
  } catch {
    if(mouse)return
    nextRead=now+400
    await native('hit_test',{ignore:false}).catch(()=>{})
    lastHit=true
  } finally {reading=false}
}
async function moveWindow(current) {
  current.moved=false
  current.sending=true
  try {await native('drag_pet',{grab:current.grab,finish:false})}
  finally {current.sending=false}
}

function wire() {
  const viewActivity=async()=>{await pocket(true);await showActivity()}
  later.onclick=()=>action({type:'later',value:state.serial})
  wechatMark.onclick=async()=>{
    try {await native('open_activity',{source:'wechat',session:''})}
    catch {await viewActivity()}
  }
  $('#activity-view').onclick=async()=>{
    const {notice,items}=state.activity
    if(notice && items.filter(needsAttention).length<=1) {
      try {
        await native('open_activity',{source:notice.source,session:notice.session})
        return
      } catch { /* A CLI may have no desktop window. Keep the notice. */ }
    }
    await viewActivity()
  }
  const heading=activityNotice.querySelector('strong')
  heading.onclick=viewActivity
  heading.onkeydown=e=>{
    if(e.key==='Enter'||e.key===' '){e.stopPropagation();e.preventDefault();viewActivity()}
  }
  $('#activity-later').onclick=()=>{
    const item=state.activity?.notice
    if(item) activity.dismiss(item.key,waiting(item))
  }
  $('#notice-later').onclick=()=>{updateVersion=null;renderUpdateNotice()}
  $('#notice-restart').onclick=async ()=>{
    const version=updateVersion
    if(!version) return
    updateVersion=null; renderUpdateNotice()
    try {await pocket(true);await restartUpdate(version)}
    catch {updateVersion=version;renderUpdateNotice()}
  }
  confirmBtn.onclick=()=>changeTimer({op:'confirm'})
  snoozeBtn.onclick=()=>changeTimer({op:'snooze'})
  quick.onclick=()=>pocket(!panelOpen)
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
    // In the preview the panel and its modal dialogs share this document.
    if(e.repeat || e.target.closest?.('#pocket') || (e.key!=='Escape' && e.target.closest?.('button,input,select'))) return
    if(e.key==='Escape') panelOpen ? pocket(false) : action({type:'stop'})
    else if(e.key==='Enter') pocket(!panelOpen)
    else if(e.key===' ') { e.preventDefault(); action({type:'random'}) }
  })
  window.addEventListener('pointermove',e=>{
    if(mouse || press || !visible || flight.active()) return
    localMotion++
    if(desktop) lastPointer={x:e.clientX,y:e.clientY,buttons:e.buttons}
    else {
      const rect=canvas.getBoundingClientRect()
      track(e.clientX-rect.left,e.clientY-rect.top)
    }
  })
  // A tap or hold begun on the last frame can finish in the follow-through.
  // The serial still prevents it from comforting a newer take of the same kind.
  const stillCurrent=p=>p.comfort!=null?p.comfort===petLife.comfortToken():p.take==null || p.take===state.serial
  canvas.onpointerdown=e=>{
    if(mouse || e.button!==0 || e.ctrlKey || press || flight.active() || !view.hit(e.offsetX,e.offsetY)) return
    e.preventDefault()
    // A second hit elsewhere cannot be a double click. Complete the first
    // gesture before capturing the next one, including cross-zone bursts.
    if(!nearTap(e,performance.now())) confirmTap()
    const praised=praise.hidden?null:state.praise
    showHint('')
    const zone=view.zone(e.offsetX,e.offsetY)
    clearGesture()
    if(hands.active()){
      if(zone==='nose')handCue(6)
    }
    const side=zone==='hand'?view.handSide(e.offsetX,e.offsetY):undefined
    const rect=pet.getBoundingClientRect()
    press={id:e.pointerId,x:e.screenX,y:e.screenY,zone,side,reply:petLife.replyToken(),
      comfort:zone==='head' || zone==='hand'?petLife.comfortToken():null,
      praised:zone==='bell'?praised:null,take:state.scene || (zone==='bell' && praised)?state.serial:null,
      grab:{x:e.clientX-rect.left,y:e.clientY-rect.top},dragging:false}
    if(zone==='head' && press.reply==null && !state.chapter && (!state.scene || state.story==='company' || state.canComfort) && state.mode!=='sleep') {
      const held=press,serial=state.serial
      held.hold=setTimeout(()=>{
        if(press!==held || held.dragging || (state.serial!==serial && (held.comfort==null || !stillCurrent(held))) || !visible || flight.active()) return
        if(petLife.stroke(held.xSide)) {
          held.stroking=true
          if(hands.active())handCue(2)
          previousTap=null
          interactionSound('head')
          update()
        }
      },hands.active()?280:650)
      held.xSide=e.clientX<rect.left+rect.width/2?'L':'R'
    }
    canvas.setPointerCapture(e.pointerId)
    petLife.rest()
  }
  canvas.onpointermove=e=>{
    if(!press || e.pointerId!==press.id) return
    const dx=e.screenX-press.x, dy=e.screenY-press.y
    if(hands.active() && press.zone==='head' && !press.dragging && (press.stroking || press.hold) &&
        Math.abs(dy)<petH*.17 && Math.abs(dx)<petW*.32 && (press.stroking || Math.abs(dx)>5 && Math.abs(dx)>Math.abs(dy)*1.25)){
      if(!press.stroking && petLife.stroke(press.xSide)){
        clearTimeout(press.hold);cancelTap();press.stroking=true;interactionSound('head');update()
      }
      if(press.stroking){
        if(!press.lastRub || performance.now()-press.lastRub>420){handCue(2);press.lastRub=performance.now()}
        return
      }
    }
    if(!press.dragging && Math.hypot(dx,dy)>5) {
      clearTimeout(press.hold)
      cancelTap()
      if(press.stroking) {petLife.endStroke(false);press.stroking=false}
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
        Object.assign(slot.style,{position:'fixed',left:(x-pet.offsetLeft)+'px',top:(y-pet.offsetTop)+'px',margin:'0'})
      }
    }
  }
  function release(e) {
    if(!press || (e.pointerId!==undefined && e.pointerId!==press.id)) return
    const current=press
    press=null
    clearTimeout(current.hold)
    if(current.stroking) {
      petLife.endStroke(e.type==='pointerup')
      foley.advance(state)
      zoom.sync()
      update()
      return
    }
    if(current.dragging) {
      if(desktop) native('drag_pet',{grab:current.grab,finish:true}).then(()=>{
        if(state.size===640 || petW!==selectedWidth(state)) resize()
        else zoom.sync()
      })
      else zoom.sync()
      petLife.drop(e.type==='pointerup')
      interactionSound('drop')
      previousTap=null
      update()
      return
    }
    zoom.sync()
    if(e.type!=='pointerup' || !stillCurrent(current)) return
    const now=performance.now()
    if(nearTap(e,now)) {
      cancelTap()
      petLife.jump()
      interactionSound()
      update()
    } else {
      confirmTap()
      previousTap={x:e.screenX,y:e.screenY,time:now}
      const answer=provisional=>{
        pendingReply=null
        if(!stillCurrent(current)) return
        const waking=state.mode==='sleep', before=state.serial
        const sneeze=hands.active() && current.zone==='nose' && handFree() && current.reply==null && !state.affect.conflict
        const commit=sneeze?petLife.act('Sneeze'):petLife.touch(current.zone,now,current.reply,current.side,provisional,current.praised)
        if(before===state.serial) return
        if(commit) deferTap(()=>{commit();update()})
        const angry=!state.scene && __CATALOG__.moves[state.index].id==='Angry'
        interactionSound(waking?'wake':angry?'angry':current.zone==='snack'?'hand':current.zone)
        update()
      }
      if(current.reply!=null || state.story==='peace' || state.mode==='sleep' || current.praised ||
         (state.affect.conflict || state.canComfort) && ['head','hand'].includes(current.zone)) {
        pendingReply=current.reply??current.comfort
        deferTap(()=>answer(false))
      } else answer(true)
    }
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name,release)
  window.addEventListener('blur',e=>{release(e);cancelTap();previousTap=null})
  window.addEventListener('resize',()=>{
    stillFrames=0; lastDraw=-1; petW=pet.clientWidth; petH=pet.clientHeight
    if(!desktop) resize()
  })
  canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault(); fail(Error('WebGL context lost')) })
  canvas.addEventListener('webglcontextrestored',()=>location.reload())
}
function fail(error) {
  stopMouse()
  console.error(error)
  $('#error').hidden=false
  $('#error button').onclick=()=>location.reload()
  native('hit_test',{ignore:false})
  native('ready')
}
async function start() {
  if(!desktop) {
    document.body.classList.add('preview')
    slot.id='pet-slot'
    pet.before(slot)
    slot.append(pet)
    await import('./panel.js')
  } else {
    const requested=await native('launch_size')
    if(requested) { state.size=requested; savePreferences() }
  }
  await resize(true)
  view=await stage(canvas)
  wire()
  await Promise.all([
    on('pet-command',action),
    on('hand-state',value=>{
      pet.classList.toggle('native-hand',value===1)
      hands.enable(value===1,performance.now(),handFree())
      lastDraw=-1
    }),
    on('update-ready',version=>{ updateVersion=version; renderUpdateNotice() }),
    on('timer-wake',end=>{ if(state.timer?.status==='running' && state.timer.end===end) changeTimer({op:'tick'}) }),
    on('monitor-changed',()=>{stopMouse();resize()}),
    on('pocket-visible',open=>{
      if(open){stopMouse();clearGesture()}
      panelOpen=open; petLife.rest(); showHint(''); update()
    }),
    on('pet-visibility',requestFlight),
    on('pet-visible',windowChanged)
  ])
  petLife.act('Wave')
  view.draw(state,0,0,null)
  update()
  if(desktop) {
    await native('hit_test',{ignore:true})
    await native('ready',{animated:true})
  }
  ready=true
  sense()
  const selected=selectedSources(readJSON(ACTIVITY_KEY))
  if(desktop && selected.length) activity.select(selected,readJSON(PREVIEW_KEY)===true)
  schedule()
  pet.dataset.ready='true'
  if(!state.timer && !localStorage.getItem('dora-welcome')) {
    showHint(t('摸摸头，右键打开面板'),5200)
    localStorage.setItem('dora-welcome','1')
  }
  frameToken=requestAnimationFrame(frame)
}
start().catch(fail)
