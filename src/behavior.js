import {chapters,canPerform,canJoin} from './chapters.js'
import {deskStory} from './desk.js'
import {snackTakes} from './snack.js'
import { director } from './stories.js'

export const defaults = {
  size:256, xlWidth:640, autonomous:true, gaze:true, sound:true, alarmSound:true, aiSound:true, musicMouth:false, effects:true, sensing:true, applications:false, rememberStories:false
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
  const takes = new Map(scenes.map(row=>[row.id,row]))
  const state = {
    ...preferences(initial), mode:'idle', index:byId.get('Wave'), elapsed:0,
    serial:0, face:-1, storyFace:-1, story:null, chapter:false, scene:null, recall:null, feedback:null, paused:false, sequence:false, manual:false
  }
  const stories=director(random)
  const hasSnack=snackTakes.every(id=>takes.has(id))
  const theatre=chapters(memory,state.rememberStories,hasSnack,takes)
  const desk=deskStory(takes.get('Typing'))
  let lastZone='', count=0, taps=[], beat=null, heldReply=null
  const available=()=>canPerform(state.world,state.timer)
  const joinable=()=>canJoin(state.world,state.timer)
  const inScene=()=>beat?.manual?joinable():beat?.story==='typing'?
    joinable() && desk.canPause(state.world):available()
  function syncMemory() {
    state.ending=theatre.ending()
    state.snack=theatre.snackPhase()
    state.snackReady=theatre.snackReady()
    state.canWatch=theatre.canWatch()
    state.note=desk.note()
  }
  syncMemory()
  function rest() {
    stories.rest()
    if(theatre.refreshDay()) syncMemory()
  }
  function clearBeat(completed=false) {
    if(beat?.thread==='chapter') theatre.finish(beat,completed)
    else if(beat) stories.release(beat,completed)
    beat=null
    state.chapter=false
    state.storyFace=-1
    state.story=state.scene=state.recall=null
    syncMemory()
  }
  function begin(mode,completed=false) {
    clearBeat(completed)
    state.serial++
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
      if(!next.thread) return
    }
    beat=next
    // A delivered note uses manual scheduling rules, but is a reaction to landing.
    state.manual=!!next.manual && next.story!=='delivered'
    state.chapter=next.thread==='chapter'
    state.storyFace=next.face??-1
    state.story=next.story
  }
  // Capture eligibility at pointer-down. Waiting for the double-click timeout
  // must neither admit an early touch nor discard a slightly late release.
  function replyToken() {
    const span=takes.get(state.scene)?.window
    if(!span || beat?.self || state.paused || !inScene()) return null
    return state.elapsed>=span[0] && state.elapsed<span[1]?state.serial:null
  }
  function touch(zone,now,token=replyToken(),side='R',provisional=false) {
    if(state.mode==='sleep') {act('Startle'); taps=[]; return}
    if(!Object.hasOwn(zones,zone) && zone!=='snack') return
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
    const next=lastZone===zone?count+1:0
    const choices=zones[zone]
    act(angry?'Angry':choices[next%choices.length])
    function commit() {
      taps=angry?[]:recent
      if(!angry) {lastZone=zone;count=next}
      if(!state.autonomous) return
      if(canRespond && joinable()) theatre.trigger(zone)
      stories.interaction(angry,managed)
      if(angry && managed) theatre.upset()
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
    act(response?.id??'Balance')
  }
  function command({type,value}) {
    rest()
    switch(type) {
      case 'sing':
        if(takes.has('Sing')) perform({id:'Sing',manual:true})
        break
      case 'duet':
        if(state.mode!=='sleep' && joinable() && takes.has('TapWait'))
          perform(theatre.invite(true))
        break
      case 'show':
        if(state.mode!=='sleep' && joinable() && takes.has('TapWait')) perform(theatre.show(true))
        break
      case 'typing':
        if(state.mode!=='sleep' && state.story!=='typing' && joinable()) perform(desk.start(true))
        break
      case 'watch':
        if(state.mode!=='sleep' && state.story!=='watch' && joinable()) perform(theatre.watch())
        break
      case 'snack': {
        if(state.mode==='sleep' || ['snack','watch','map'].includes(state.story) || !joinable()) break
        const shot=theatre.startSnack()
        if(shot) perform(shot)
        break
      }
      case 'forget':
        theatre.clear()
        desk.clear()
        heldReply=null
        if(beat?.thread==='chapter') begin('idle')
        syncMemory()
        break
      case 'play': play(value); break
      case 'next': play((state.index+1)%moves.length,state.sequence); break
      case 'pause':
        if(state.mode==='playing') state.paused=!state.paused
        else if(state.mode==='sleep') act('Startle')
        else play(state.index)
        break
      case 'stop': stories.reset();theatre.reset();desk.reset();begin('idle');break
      case 'sleep': state.mode==='sleep' ? act('Startle') : begin('sleep');break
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
        const prior=state.rememberStories
        Object.assign(state,preferences({...state,...value}))
        if(prior!==state.rememberStories) theatre.remember(state.rememberStories)
        if(!state.autonomous && value?.autonomous===false) {
          stories.reset()
          theatre.reset()
          desk.reset()
          if(beat && !(state.scene==='Sing' && state.manual)) begin('idle')
        }
        break
      }
    }
  }
  function observe(world) {
    desk.observe(state.world,world,state.autonomous && joinable() && state.mode!=='sleep')
    state.world=world
    stories.observe(world,state.activity?.active.includes('music'))
    if(!joinable()) heldReply=null
    if(beat && (world?.quiet || (beat.thread==='chapter' && !inScene()) ||
       (!world && ['interest','environment'].includes(beat.thread)))) begin('idle')
  }
  function timing(timer,signal) {
    const previous=state.timer
    state.timer=timer
    stories.timing(timer,signal && state.autonomous)
    if(!joinable()) {heldReply=null;desk.reset()}
    if(signal && state.autonomous && previous?.status==='running' && previous.stage==='focus' &&
        previous.end<=Date.now() && timer?.status==='due') theatre.lateFocus()
    if(beat && (beat.thread==='chapter' && !inScene() || (!state.paused && (beat.thread==='timer' || signal)))) begin('idle')
  }
  function depart() {finishSong();desk.depart();syncMemory()}
  function arrive(landed=true) {
    const delivered=desk.arrive(landed)
    syncMemory()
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
  function tick(dt,pocketOpen=false,pendingReply=null) {
    if(state.paused) return
    stories.advance(dt)
    desk.advance(dt)
    const dayChanged=theatre.advance(dt,state.autonomous && available() && state.mode!=='sleep' && state.mode!=='drag' && !pocketOpen)
    if(dayChanged) syncMemory()
    if(state.mode==='idle') {
      if(!state.autonomous) return
      const long=!pocketOpen && available() && theatre.pick()
      const note=!long && !pocketOpen && joinable() && desk.canPause(state.world) && desk.start()
      const next=long || note || stories.pick(new Date().getHours(),pocketOpen)
      if(next) perform(next)
      return
    }
    if(state.mode!=='playing') return
    const scene=takes.get(state.scene)
    const previous=state.elapsed
    state.elapsed+=dt
    // Both tracks meet at 8 s. Wrap them on the same frame without going
    // through idle or restarting the pose transition on each loop.
    if(state.scene==='Sing' && !state.manual && scene.loop) {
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
    if(state.scene==='Typing') {
      desk.contact(previous,state.elapsed)
      state.note=desk.note()
    } else if(scene && ['snack','watch','map'].includes(beat?.story)) {
      theatre.contact(beat,scene,previous,state.elapsed)
      syncMemory()
    }
    if(state.elapsed>=(scene??moves[state.index]).duration) {
      const next=beat?.story==='typing'?desk.follow(beat):theatre.next(beat)
      if(next) perform(next,true)
      else if(state.sequence && state.index+1<moves.length) play(state.index+1,true)
      else begin('idle',true)
    }
  }
  return {state,observe,timing,acknowledge,depart,arrive,command,tick,act,finishSong,touch,rest,drag,drop,replyToken}
}
