import {affect} from './affect.js'
import {moments} from './moments.js'
import {cueWindow,recallCue,presentCue} from './memory-cues.js'
import {feelings,recovery,canStartFeeling} from './feelings.js'
import {sharedScene,nextStep} from './together.js'
import {chapters,canPerform,canJoin} from './chapters.js'
import {deskStory} from './desk.js'
import {snackTakes} from './snack.js'
import { director } from './stories.js'

export const defaults = {
  size:256, xlWidth:640, autonomous:true, gaze:true, sound:true, alarmSound:true, aiSound:true, musicMouth:false, effects:true, sensing:true, applications:false, rememberStories:false, rememberGrowth:false, rememberMoments:false
}
export const widths = [192,256,320,640]
export const selectedWidth = state=>state.size===640 ? state.xlWidth : state.size

export function preferences(saved) {
  const values = {...defaults}
  for(const key in defaults) {
    const valid = key==='size' ? widths.includes(saved?.size) :
      key==='xlWidth' ? saved?.xlWidth>=480 && saved.xlWidth<=960 &&
        Number.isInteger(saved.xlWidth) && saved.xlWidth%16===0 :
      typeof saved?.[key]==='boolean'
    if(valid) {
      values[key] = saved[key]
    }
  }
  if(saved?.alarmSound==null) values.alarmSound=values.sound
  if(saved?.aiSound==null) values.aiSound=values.sound || values.alarmSound
  if(!values.rememberStories) values.rememberGrowth=values.rememberMoments=false
  return values
}

export const zones = {
  head:['Wink','Bashful','Kiss','Moved'],
  nose:['Sneeze','Startle','Sulk'],
  bell:['Cheer','Dance','Spin','Whistle'],
  hand:['Wave','Bow','Nod','Explain'],
  belly:['Laugh','Shrug','Proud','Curious'],
  foot:['March','Kick','Balance','Run']
}
export function companion(catalog, initial, random=Math.random, memory) {
  const {moves,faces,scenes=[]} = catalog
  const byId = new Map(moves.map((m,i)=>[m.id,i]))
  const takes = new Map([...scenes,...(catalog.affect??[])].map(row=>[row.id,row]))
  const state = {
    ...preferences(initial), mode:'idle', index:byId.get('Wave'), elapsed:0,
    serial:0, face:-1, storyFace:-1, story:null, chapter:false, scene:null, recall:null, feedback:null, paused:false, sequence:false, manual:false
  }
  const feel=affect(memory,state.rememberGrowth,random)
  const memories=moments(memory,state.rememberMoments)
  const stories=director(random,feel,memories)
  const encountered=new Set()
  const expressive=new Set(feelings.filter(f=>takes.has(f.id)).map(f=>f.id))
  let restingBeat=null,nextDaydreamFeeling=180,rememberedUntil=0,playedShow=false
  let pendingCue=null
  const comfortWindow=1.3
  let nextMood=0,quietUntil=0,inviteAfter=0,praiseUntil=0,unmanagedUntil=0
  let praisedMove=null,tailUntil=0,tailFace=-1
  function syncMood() {
    state.affect=feel.summary()
    state.beside=feel.clock<quietUntil
    state.canComfort=!!state.affect.feeling && !feel.conflict && (state.story==='feeling' || !!restingBeat)
    state.idleFace=feel.clock<tailUntil?tailFace:state.beside?37:feel.idleFace()
    state.praise=feel.clock<praiseUntil?praisedMove:null
    nextMood=feel.clock+.5
  }
  function experience(id,source,hold) {
    if(expressive.has(id) && feel.feeling(id,source,hold)) syncMood()
  }
  function ease(seconds) {
    feel.calm(seconds)
    syncMood()
  }
  function outcome(name,id) {
    // Sharing yesterday's parcel can already be part of a promised reunion.
    // Let that same return finish its pending rhythm before quieting new asks.
    const reunion=name==='keptShare' && theatre.pendingRecall()
    if(name==='encore') {playedShow=true;memories.record('show','partner')}
    if(name==='soothe' || name==='reconcile') memories.record('peace',name==='soothe'?'head':id)
    if(name==='solve' || name==='comfort') memories.record('clue',name)
    if(name==='familiar' || name==='explore') memories.record('play',name)
    if(['together','beside','planned','improvise'].includes(name)) memories.record('leisure',name)
    // Only a shared ending recalled or played in this sitting may prompt
    // a reminiscence. Loading the save or spending time away never can.
    if(['familiar','recall','beatHead','beatBell','beatDrop','encore','newCode'].includes(name))
      rememberedUntil=feel.clock+600
    if(beat && !beat.manual && !reunion && ['beatHead','beatBell','beatDrop','recall','change','newCode','encore','share','keptShare','feed','keep'].includes(name))
      inviteAfter=feel.clock+1200
    feel.event(name,id)
    syncMood()
  }
  function tail(index,seconds=1.2) {
    tailFace=index
    tailUntil=feel.clock+seconds
    syncMood()
  }
  const hasSnack=snackTakes.every(id=>takes.has(id))
  const theatre=chapters(memory,state.rememberStories,hasSnack,takes,outcome)
  const desk=deskStory(takes.get('Typing'))
  let lastZone='', used=[], taps=[], beat=null, heldReply=null
  const available=()=>canPerform(state.world,state.timer)
  const joinable=()=>canJoin(state.world,state.timer)
  const inScene=()=>beat?.manual?joinable():beat?.story==='typing'?
    joinable() && desk.canPause(state.world):available()
  function syncMemory() {
    state.hasMoments=memories.any
    state.ending=theatre.ending()
    state.snack=theatre.snackPhase()
    state.snackReady=theatre.snackReady()
    state.canWatch=theatre.canWatch()
    state.canGive=theatre.canGive()
    state.gifted=theatre.gifted()
    state.note=desk.note()
  }
  syncMemory()
  syncMood()
  function rest() {
    stories.rest()
    if(theatre.refreshDay()) {feel.refreshDay();memories.refresh();syncMemory()}
  }
  function clearBeat(completed=false) {
    if(beat?.thread==='chapter') theatre.finish(beat,completed)
    else if(beat) stories.release(beat,completed)
    beat=null
    pendingCue=state.memoryCue=state.stageEase=null
    state.chapter=false
    state.storyFace=-1
    state.story=state.scene=state.recall=null
    syncMemory()
  }
  function begin(mode,completed=false) {
    // A different activity cancels any delayed follow-through. It cannot
    // resurrect a reaction after a timer, sleep or a manual performance.
    if(!completed && state.affect.feeling) {
      feel.dismiss()
      syncMood()
    }
    restingBeat=null
    state.canComfort=false
    clearBeat(completed)
    state.serial++
    state.invitation=false
    if(mode!=='idle') {
      tailUntil=praiseUntil=0
      state.praise=null
    }
    state.mode=mode
    state.feedback=null
    state.elapsed=0
    state.paused=false
    state.sequence=false
    state.manual=false
    rest()
  }
  function play(index,sequence=false) {
    if(!Number.isInteger(index) || !moves[index]) return
    begin('playing')
    state.index=index
    state.sequence=sequence
    state.manual=true
  }
  function act(id) {perform({id})}
  function jump() {taps=[];outcome('jump');act('Jump')}
  // Capture the source before changing beats. A replay from the menu can
  // always be comforted but can never teach the real pet a preference.
  function naturalFeeling() {
    const source=restingBeat??beat
    if(state.canComfort && !source?.manual && ['Bored','Lonely'].includes(source?.id)) return source.id
  }
  function stroke(side) {
    if(state.mode==='sleep' || state.mode==='drag' || state.paused || state.sequence ||
       state.chapter || (state.scene && state.story!=='company' && !state.canComfort) || !joinable()) return false
    if(theatre.upsetPending()) {
      const response=theatre.respond(beat,'head',false,side)
      if(response) perform(response)
      return !!response
    }
    taps=[]
    stories.interaction(false,true)
    const soothing=state.canComfort
    perform({id:side==='L'?'NuzzleL':'NuzzleR',story:'stroke',thread:'together',soothing,comfortFor:naturalFeeling()},soothing)
    if(soothing) ease(1.2)
    return state.story==='stroke'
  }
  function endStroke(released) {
    if(state.story!=='stroke') return
    const {soothing,comfortFor}=beat
    if(released && comfortFor) memories.record(comfortFor,'stroke')
    begin('idle')
    if(released) {if(!soothing) outcome('stroke');tail(35)}
  }
  function finishSong() {
    if(state.scene==='Sing') begin('idle')
  }
  function perform(next,completed=false) {
    if(!next) return
    if(takes.has(next.id)) {
      begin('playing',completed)
      state.scene=next.id
      state.recall=next.recall??null
    } else {
      if(!byId.has(next.id)) return
      begin('playing',completed)
      state.index=byId.get(next.id)
      if(!next.thread && !next.praisable) return
    }
    beat=next
    // A delivered note uses manual scheduling rules, but is a reaction to landing.
    state.manual=!!next.manual && next.story!=='delivered'
    state.chapter=next.thread==='chapter'
    state.storyFace=next.face??-1
    state.story=next.story
    state.invitation=!next.self && (!!next.intro || ['TapWait','PatWait','SnackOffer'].includes(next.id))
    const practice=next.story==='show' && !playedShow?memories.read('show'):null
    const move=takes.get(next.id)??moves[state.index]
    pendingCue=cueWindow(next,move,practice)
    if(practice && next.id==='Jump') state.stageEase=practice.strength===1?.8:1.4
    if(next.story==='feeling') {
      nextDaydreamFeeling=feel.clock+1800
      experience(next.id,next.source,takes.get(next.id).duration)
    }
    if(next.story==='show' && next.id==='Jump' && !playedShow) experience('Anxious','stage',moves[state.index].duration)
    if(next.story==='show' && next.id==='Run') ease(1.5)
    // The expression responds as soon as help begins. Its vote still waits
    // until the final movement is actually completed.
    if(next.story==='choice' && next.index===1 && state.affect.cause==='clue') ease(1.5)
  }
  function recover(id,manual,zone=null) {
    const supported=!!zone
    const context=naturalFeeling()
    const preference=!supported && context==='Bored' && !memories.read('Bored')?memories.preference('play'):null
    const move=recovery(id,feel,supported,preference)
    if(!move) return
    if(move===preference?.id) memories.show(preference)
    perform({id:move,thread:'feeling',story:supported?'comforted':'recovering',manual,comfortFor:context,zone},true)
    ease(supported?(feel.bond[1]>=35?.9:1.2):2.6)
  }
  function comfortToken() {
    return state.canComfort?restingBeat?.serial??state.serial:null
  }
  function interruptFeeling() {
    if(beat?.thread==='feeling' || beat?.soothing || restingBeat) begin('idle')
  }
  // Capture eligibility at pointer-down. Waiting for the double-click timeout
  // must neither admit an early touch nor discard a slightly late release.
  function replyToken() {
    const span=takes.get(state.scene)?.window
    if(!span || beat?.self || state.paused || !inScene()) return null
    return state.elapsed>=span[0] && state.elapsed<span[1]?state.serial:null
  }
  function touch(zone,now,token=replyToken(),side='R',provisional=false,praised=state.praise) {
    if(state.mode==='sleep') {outcome('wake');act('Startle');taps=[];return}
    if(!Object.hasOwn(zones,zone) && zone!=='snack') return
    if(state.canComfort && !state.paused && joinable() && (zone==='head' || zone==='hand')) {
      taps=[]
      stories.interaction(false,true)
      recover(state.affect.feeling,false,zone)
      return
    }
    if(zone==='bell' && praised && praised===praisedMove && state.effects && state.mode==='idle' && feel.canPraise(praised)) {
      outcome('praise',praised)
      taps=[]
      act('Proud')
      return
    }
    const managed=takes.has('TapWait')
    const canRespond=managed && (state.autonomous || beat?.manual) && joinable()
    if(canRespond) {
      const response=theatre.respond(beat,zone,token===state.serial,side)
      if(response) {
        taps=[]
        stories.interaction(false,true)
        perform(response)
        return
      }
    }
    if(zone==='snack' || (zone==='hand' && beat?.story==='peace') ||
       (beat?.story==='watch' && state.scene==='SnackOffer' && ['hand','belly'].includes(zone))) return
    // Animate ordinary taps immediately. Only count the tap or schedule a
    // future encounter once the double-click gesture is disambiguated.
    const recent=[...taps.filter(t=>now-t<3700),now]
    const angry=recent.length>=4
    const options=zones[zone]
    const allowed=options.filter(id=>feel.weight(id)>0)
    const played=lastZone===zone && allowed.some(id=>!used.includes(id))?used:[]
    const missed=!!beat?.story && ['duet','show','yesterday','snack','watch','map','peace'].includes(beat.story)
    const alreadyUpset=feel.conflict
    // Leave the first encounters in their original order. The nose is a
    // physical reflex and remains deterministic even for a familiar pet.
    const familiar=feel.bond[0]>=4
    const legal=allowed.filter(id=>!played.includes(id))
    const protest=expressive.has('Irritated')?'Irritated':'Disagree'
    const id=angry?(alreadyUpset?protest:'Angry'):
      !legal.length?'Disagree':
      !encountered.has(zone) || !familiar || zone==='nose'?legal[0]:
      feel.choose(legal,zone==='bell' && state.ending==='bell'?'Whistle':null,true)
    perform({id,thread:'touch'})
    let committed=false
    function commit() {
      if(committed) return
      committed=true
      taps=angry?[]:recent
      if(angry) {
        lastZone='';used=[]
        outcome('boundary')
        if(alreadyUpset) experience('Irritated','poking',takes.get(id)?.duration)
        if(!state.autonomous || !managed) unmanagedUntil=feel.clock+90
      } else {
        encountered.add(zone)
        lastZone=zone;used=[...played,id]
        feel.remember(id)
        feel.tap(zone,now,!missed)
        syncMood()
      }
      if(!state.autonomous) return
      if(canRespond && joinable()) theatre.trigger(zone)
      stories.interaction(angry,managed)
      if(angry && managed && !alreadyUpset) theatre.upset()
    }
    if(provisional) return commit
    commit()
  }
  function drag(token=replyToken()) {
    heldReply=token===state.serial?beat:null
    begin('drag')
  }
  function drop(released=true) {
    let response
    if(released && (heldReply?.manual?joinable():available()) && (state.autonomous || heldReply?.manual) && takes.has('TapWait')) {
      if(heldReply) response=theatre.respond(heldReply,'drop',true)
      if(!response && state.autonomous) theatre.trigger('drop')
    }
    heldReply=null
    if(!response && released) outcome('drop')
    if(response) perform(response)
    else act('Balance')
  }
  function command({type,value}) {
    rest()
    switch(type) {
      case 'feeling':
        if(!expressive.has(value) || !joinable() || !canStartFeeling(state)) break
        stories.quiet()
        perform({id:value,thread:'feeling',story:'feeling',source:'scene',manual:true})
        break
      case 'choice': {
        if(state.mode==='sleep' || state.mode==='drag' || !joinable() || state.paused || state.sequence || state.story==='choice') break
        const next=sharedScene(value,state.ending,random)
        if(!next) break
        quietUntil=0
        stories.quiet()
        perform(next)
        syncMood()
        break
      }
      case 'give':
        if(theatre.canGive() && state.mode!=='sleep' && !state.paused && !state.sequence &&
           !state.chapter && state.story!=='gift' && joinable() && takes.has('ReceiveGift'))
          perform({id:'ReceiveGift',thread:'together',story:'gift',manual:true})
        break
      case 'later':
        if(!state.invitation || state.paused || value!==state.serial) break
        if(state.scene==='SnackOffer') {
          // Finish putting this same half away, without treating a refusal
          // as either the watch's explicit keep choice or a second event.
          perform({...beat,id:'SnackRetract',declined:true})
        } else if(theatre.decline(beat)) act('Nod')
        else break
        inviteAfter=feel.clock+1800
        outcome('later')
        break
      case 'endCompany':
        quietUntil=0
        if(state.story==='company' || beat?.key==='beside') begin('idle')
        syncMood()
        break
      case 'sing':
        if(takes.has('Sing')) perform({id:'Sing',manual:true})
        break
      case 'duet':
        if(state.mode!=='sleep' && joinable() && takes.has('TapWait'))
          {outcome('invite');perform(theatre.invite(true))}
        break
      case 'show':
        if(state.mode!=='sleep' && joinable() && takes.has('TapWait')) {outcome('invite');perform(theatre.show(true))}
        break
      case 'typing':
        if(state.mode!=='sleep' && state.story!=='typing' && joinable()) {const next=desk.start(true);if(next) {outcome('start');perform(next)}}
        break
      case 'watch':
        if(state.mode!=='sleep' && state.story!=='watch' && joinable()) {const next=theatre.watch();if(next) {outcome('start');perform(next)}}
        break
      case 'snack': {
        if(state.mode==='sleep' || ['snack','watch','map'].includes(state.story) || !joinable()) break
        const shot=theatre.startSnack()
        if(shot) {outcome('start');perform(shot)}
        break
      }
      case 'forget':
        feel.clear()
        memories.clear()
        restingBeat=null
        rememberedUntil=0
        playedShow=false
        nextDaydreamFeeling=feel.clock+180
        encountered.clear()
        quietUntil=inviteAfter=praiseUntil=tailUntil=unmanagedUntil=0
        taps=[];lastZone='';used=[]
        stories.reset()
        theatre.clear()
        desk.clear()
        heldReply=null
        if(['chapter','together','leisure','touch','feeling'].includes(beat?.thread)) begin('idle')
        syncMood()
        syncMemory()
        break
      case 'play': play(value); break
      case 'next': play((state.index+1)%moves.length,state.sequence); break
      case 'pause':
        if(state.mode==='playing') state.paused=!state.paused
        else if(state.mode==='sleep') {outcome('wake');act('Startle')}
        else play(state.index)
        break
      case 'stop':
        stories.reset();theatre.reset();desk.reset()
        quietUntil=praiseUntil=tailUntil=0
        feel.resolve();syncMood();begin('idle');break
      case 'sleep':
        if(state.mode==='sleep') {outcome('wake');act('Startle')}
        else {outcome('sleep');begin('sleep')}
        break
      case 'random': play((state.index+1+Math.floor(random()*(moves.length-1)))%moves.length);break
      case 'sequence':
        if(state.sequence) state.sequence=false
        else play(0,true)
        break
      case 'face':
        if(!Number.isInteger(value) || value < -1 || value >= faces.length) break
        if(state.mode==='sleep' || state.scene==='Sing') begin('idle')
        state.face=state.face===value?-1:value
        break
      case 'set': {
        if(value?.autonomous===true && !state.autonomous) stories.reset()
        const prior=state.rememberStories,priorGrowth=state.rememberGrowth,priorMoments=state.rememberMoments
        // A legacy story-only opt-in never grants access to the new record.
        const rememberGrowth=value?.rememberGrowth??(value?.rememberStories===true && !prior?true:priorGrowth)
        Object.assign(state,preferences({...state,...value,rememberGrowth}))
        if(priorMoments!==state.rememberMoments) memories.remember(state.rememberMoments)
        if(priorGrowth!==state.rememberGrowth) feel.rememberGrowth(state.rememberGrowth)
        if(prior!==state.rememberStories) theatre.remember(state.rememberStories)
        if(!state.autonomous && value?.autonomous===false) {
          stories.reset()
          theatre.reset()
          if(feel.conflict) unmanagedUntil=feel.clock+90
          desk.reset()
          if(restingBeat || (beat && !(state.scene==='Sing' && state.manual))) begin('idle')
        }
        break
      }
    }
  }
  function observe(world) {
    desk.observe(state.world,world,state.autonomous && joinable() && state.mode!=='sleep')
    if(world?.woke || world?.returned) {rememberedUntil=0;outcome('hello')}
    else if(world?.screenChanged || (world?.stable==='files' && state.world?.stable!=='files')) outcome('curious')
    state.world=world
    stories.observe(world,state.activity?.active.includes('music'))
    if(!joinable()) heldReply=null
    if(restingBeat && (!joinable() || (!restingBeat.manual && !available()))) interruptFeeling()
    if(beat && (world?.quiet || (beat.thread==='together' && !joinable()) || (['chapter','feeling'].includes(beat.thread) && !inScene()) ||
       (!world && ['interest','environment'].includes(beat.thread)))) begin('idle')
  }
  function timing(timer,signal) {
    const previous=state.timer
    state.timer=timer
    stories.timing(timer,signal && state.autonomous)
    if(!joinable()) {heldReply=null;desk.reset();interruptFeeling()}
    if(signal && previous?.status==='running' && previous.end<=Date.now() && timer?.status==='due' &&
       previous.stage!=='reminder' && !previous.snoozed) {
      outcome(previous.stage==='short'?'resume':previous.stage==='long' ||
        previous.round===previous.options?.rounds?'finish':'focus')
    }
    if(signal && state.autonomous && previous?.status==='running' && previous.stage==='focus' &&
        previous.end<=Date.now() && timer?.status==='due') theatre.lateFocus()
    if(beat && ((beat.thread==='together' && !joinable()) || ['chapter','feeling'].includes(beat.thread) && !inScene() || (!state.paused && (beat.thread==='timer' || signal)))) begin('idle')
  }
  function depart() {rememberedUntil=0;interruptFeeling();finishSong();desk.depart();syncMemory()}
  function arrive(landed=true) {
    const delivered=desk.arrive(landed)
    syncMemory()
    if(delivered) outcome('letter')
    if(!delivered || !joinable() || state.paused || state.sequence ||
       (state.mode!=='idle' && beat?.story!=='typing')) return
    perform({thread:'chapter',story:'delivered',id:'Wink',manual:true})
  }
  function acknowledge(kind) {
    // The icon still answers when the body belongs to a paused/manual
    // performance. Never wake the pet, end a drag or abandon a playlist.
    if(state.world?.quiet || state.paused || state.sequence ||
       (state.mode!=='idle' && beat?.thread!=='timer' && !state.feedback)) return
    act('Nod')
    state.feedback=kind
  }
  function elapse(dt) {
    feel.advance(dt,state.world?.resting===true,state.paused)
    if(feel.clock>=nextMood || (state.praise && feel.clock>=praiseUntil) ||
       (state.beside && feel.clock>=quietUntil)) syncMood()
  }
  function tick(dt,pocketOpen=false,pendingReply=null) {
    elapse(dt)
    if(state.paused) return
    stories.advance(dt)
    desk.advance(dt)
    const dayChanged=theatre.advance(dt,state.autonomous && available() && state.mode!=='sleep' && state.mode!=='drag' && !pocketOpen)
    if(dayChanged) {feel.refreshDay();memories.refresh();syncMemory()}
    if(feel.conflict && !theatre.upsetPending() && feel.clock>=unmanagedUntil) {feel.resolve();syncMood()}
    if(state.mode==='idle') {
      if(restingBeat) {
        const {id,manual,at}=restingBeat
        if(!joinable() || state.activity?.notice || (!manual && (!available() || !state.autonomous || pocketOpen)) ||
           state.affect.feeling!==id || feel.clock>at+1) {
          restingBeat=null;ease(1)
        } else {
          if(feel.clock>=at && pendingReply!==restingBeat.serial) recover(id,manual)
          return
        }
      }
      if(!state.autonomous) return
      const [known,,bond]=feel.bond
      const long=!state.beside && !pocketOpen && available() &&
        theatre.pick(feel.clock<inviteAfter,known>=50 && bond<45,known>=20 && feel.traits[0]>0)
      const note=!long && !state.beside && !pocketOpen && joinable() && desk.canPause(state.world) && desk.start()
      const privatePlay=feel.clock>=nextDaydreamFeeling && feel.clock>=inviteAfter && !state.activity?.notice &&
        !state.affect.feeling && !feel.conflict && !state.praise && expressive.has('Bored') && expressive.has('Lonely')
      const next=long || note || stories.pick(memory?.hour?.()??new Date().getHours(),pocketOpen,state.beside,
        privatePlay && {ending:feel.clock<rememberedUntil && state.ending},!state.activity?.notice && state.face<0)
      if(next) perform(next)
      else if(state.beside && !pocketOpen && available() && !feel.conflict && !state.activity?.notice)
        perform({id:'QuietCompany',thread:'together',story:'company'})
      return
    }
    if(state.mode!=='playing') return
    if(state.story==='company' && beat?.thread==='together' &&
        (!state.beside || !available() || state.activity?.notice)) {begin('idle');return}
    const scene=takes.get(state.scene)
    const previous=state.elapsed
    state.elapsed+=dt
    if(state.stageEase && previous<state.stageEase && state.elapsed>=state.stageEase) ease(.52)
    if(pendingCue && state.elapsed>=pendingCue.from) {
      if(state.elapsed<pendingCue.to && state.face<0 && !state.activity?.notice && joinable() &&
        (!feel.conflict || pendingCue.key==='peace'))
        state.memoryCue=recallCue(pendingCue,beat,scene??moves[state.index],feel.summary(),memories,theatre.giftDay())
      pendingCue=null
    }
    if(state.memoryCue && (state.elapsed>=state.memoryCue.to || state.face>=0 || state.activity?.notice ||
       !presentCue(state.memoryCue,beat,state.elapsed,memories))) state.memoryCue=null
    if(beat?.story==='feeling') {
      const release=scene.markers.at(-1).at
      if(previous<release && release<=state.elapsed) ease(scene.duration-release+comfortWindow+2.6)
    }
    // Listen to authored contacts, never to frame counts or a menu selection.
    // The map in a choice and the real saved map deliberately share no state.
    if(state.scene==='PaperOpen' || state.scene==='PaperSketch' || state.scene==='PointClue') {
      for(const marker of scene.markers) {
        if(marker.at<=previous || marker.at>state.elapsed) continue
        if(state.scene==='PaperOpen' && marker.event==='paper.empty') experience('Disappointed','emptyPaper',3)
        if(state.scene==='PaperSketch' && marker.event==='paper.draw') ease(1.4)
        if(state.scene==='PointClue' && marker.event==='map.ask') experience('Discouraged','clue',5)
      }
    }
    // Both tracks meet at 8 s. Wrap them on the same frame without going
    // through idle or restarting the pose transition on each loop.
    if(state.story==='stroke' || (state.scene==='Sing' && !state.manual && scene.loop)) {
      state.elapsed%=scene.duration
      return
    }
    // A press that began inside the response window owns the last beat until
    // release / double-click resolution. Never sound a second landing under it.
    if(scene?.window && pendingReply===state.serial && previous<scene.window[1])
      state.elapsed=Math.min(state.elapsed,scene.window[1]-.001)
    // He offered his hand first in 04. This time he finishes the rhythm
    // himself, going straight from the held foot to the authored landing.
    if(beat?.self && scene && previous<scene.window[0] && state.elapsed>=scene.window[0])
      state.elapsed+=scene.window[1]-scene.window[0]
    if(state.scene==='ReceiveGift' && previous<scene.contact && state.elapsed>=scene.contact) {
      theatre.give()
      syncMemory()
    }
    if(state.scene==='Typing') {
      desk.contact(previous,state.elapsed)
      state.note=desk.note()
    } else if(scene && ['snack','watch','map'].includes(beat?.story)) {
      theatre.contact(beat,scene,previous,state.elapsed)
      syncMemory()
    }
    if(state.elapsed>=(scene??moves[state.index]).duration) {
      const id=state.scene??moves[state.index].id
      if(beat?.story==='feeling') {
        const manual=!!beat.manual,serial=state.serial
        begin('idle',true)
        if(state.affect.feeling===id) restingBeat={id,manual,serial,at:feel.clock+comfortWindow}
        syncMood()
        return
      }
      // A missed invitation quiets the other story threads too. An
      // interruption, a prelude or his own third beat is not a refusal.
      if(state.invitation && !beat.manual && !beat.intro) inviteAfter=feel.clock+1800
      let next=beat?.story==='typing'?desk.follow(beat):
        beat?.story==='choice'?nextStep(beat):theatre.next(beat)
      if(beat?.thanks && next?.id==='PaperFold') next.thanks=beat.thanks
      if(beat?.story==='comforted' && beat.comfortFor) memories.record(beat.comfortFor,beat.zone)
      if(beat?.story==='choice' && !next) {
        if(beat.key==='beside') quietUntil=feel.clock+600
        outcome(beat.key)
        if(beat.key==='comfort') tail(35)
        if(beat.key==='solve') tail(1)
      }
      if(beat?.story==='company' && beat.thread==='together' && state.beside && !pocketOpen && available()) {state.elapsed%=scene.duration;return}
      if(beat?.story==='gift') tail(30)
      if(beat?.story==='reunited') tail(31)
      if(beat?.story==='show' && beat.id==='Bow') {
        playedShow=true
        if(beat.manual) memories.record('show','solo')
        tail(39,.8)
      }
      if(beat?.story==='mend' && joinable())
        next={id:'Bashful',thread:'together',story:'reunited'}
      if(!next && (beat?.thread==='touch' && ['Dance','Whistle','Spin','Cheer','Laugh','Explain','Run'].includes(id) ||
          beat?.story==='choice' || beat?.praisable) &&
         feel.canPraise(id) && state.effects && !feel.conflict && !state.beside && joinable()) {
        praisedMove=id;praiseUntil=feel.clock+3
        syncMood()
      }
      if(next) perform(next,true)
      else if(state.sequence && state.index+1<moves.length) play(state.index+1,true)
      else begin('idle',true)
    }
  }
  return {state,jump,stroke,endStroke,elapse,music:()=>outcome('music'),decision:()=>feel.decision,observe,timing,acknowledge,depart,arrive,command,tick,act,finishSong,touch,rest,drag,drop,replyToken,comfortToken,interruptFeeling}
}
