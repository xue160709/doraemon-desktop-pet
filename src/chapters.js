import {snackStory} from './snack.js'

// Calendar days are local. Only keep outcomes, never a timeline of touches,
// screen data or app names. A local midnight isn't always 24 hours away.
export function localDay() {
  const d=new Date()
  return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000
}
const answers=['head','bell','drop']
function restoreDuet(raw,day) {
  if(!answers.includes(raw?.ending) || !Number.isInteger(raw.day) || raw.day>day || day-raw.day>7) return null
  return {ending:raw.ending,day:raw.day,asked:raw.asked===day?day:null,
    other:answers.includes(raw.other) && raw.other!==raw.ending?raw.other:null}
}
export const canJoin=(world,timer)=>!(world?.quiet || timer?.status==='due' ||
  (timer?.stage==='focus' && timer.status==='running'))

export const canPerform=(world,timer)=>canJoin(world,timer) &&
  !(world?.passive || world?.work || world?.resting || world?.conserve)

// 01 and 06 share one learned ending. 04 has its own clock, and can change
// who gets the next last beat. Each proposal owns a particular pending item:
// an interruption cannot accidentally finish a newer item in the same slot.
export function chapters({read,write,today=localDay,hour=()=>new Date().getHours()}={},remember=false,hasSnack=false,takes,outcome=()=>{}) {
  let clock=0, nextDayCheck=0, day=today()
  const saved=remember?read?.():null
  let duet=restoreDuet(saved?.version===1?saved.duet:null,day)
  const snack=hasSnack?snackStory(saved?.version===1?saved.snack:null,day,persist,takes,outcome):null
  let rhythm=null, peace=null, promise=null, lastAttempt=-Infinity, nextInvite=0
  let answersToday=0, showAt=Infinity
  const recallDue=()=>duet && day>duet.day && duet.asked!==day
  function persist() {
    const parcel=snack?.saved()
    write?.(remember && (duet || parcel) ?
      {version:1,...(duet && {duet:{...duet}}),...(parcel && {snack:parcel})} : null)
  }
  if(saved) persist()
  function refreshDay() {
    const now=today()
    if(day===now) return false
    day=now
    nextInvite=0
    showAt=Infinity
    answersToday=0
    snack?.reset()
    peace=promise=null
    if(rhythm && (day-rhythm.day>2 || day<rhythm.day)) rhythm=null
    if(duet && (day-duet.day>7 || day<duet.day)) {
      duet=rhythm=null
      persist()
    }
    return true
  }
  function advance(dt,allowed=true) {
    // Local date still changes with free play switched off. Only the active
    // story clock should pause in a meeting or while the panel is open.
    nextDayCheck-=dt
    if(allowed) {
      clock+=dt
      if(peace && clock>peace.expires) peace=null
    }
    if(nextDayCheck>0) return false
    nextDayCheck=10
    return refreshDay()
  }
  function trigger(zone) {
    refreshDay()
    snack?.trigger(zone,clock,day)
    if(zone==='hand') lateFocus()
    if(recallDue() && answers.includes(zone)) {
      if(rhythm?.story!=='yesterday') rhythm={story:'yesterday',at:clock+5,day}
    } else if(!rhythm && (!duet || promise) &&
         ['bell','foot','drop'].includes(zone) && (promise || clock-lastAttempt>=1200)) {
      rhythm={story:'duet',at:clock+24,day,tries:0}
    }
  }
  function lateFocus() {
    refreshDay()
    const h=hour()
    if(h>=22 || h<6) snack?.scheduleWatch(clock,day)
  }
  function show(manual=false) {
    showAt=Infinity
    return {id:'Jump',thread:'chapter',story:'show',manual}
  }
  function upset() {
    peace={phase:'peek',at:clock+8,expires:clock+90}
  }
  function hand(side) {
    return {thread:'chapter',story:'peace',id:side==='L'?'HandRetryL':'HandRetry',item:peace,side}
  }
  function invite(manual=false) {
    refreshDay()
    if(manual) rhythm={story:recallDue()?'yesterday':'duet',at:clock,day,tries:0}
    if(!rhythm) return
    const recall=rhythm.story==='yesterday' && duet?.ending
    const self=promise==='pet' && !manual
    return {thread:'chapter',story:rhythm.story,item:rhythm,manual,
      id:recall==='head' && !self?'PatWait':'TapWait',recall:recall||null,self}
  }
  function pick(quiet=false,preferRhythm=false,beckon=false) {
    if(peace) {
      if(clock<peace.at) return
      return peace.phase==='peek'?{thread:'chapter',story:'peace',id:'SulkPeek',item:peace}:hand(peace.preferredSide??'R')
    }
    if(quiet) return
    const ready=rhythm && clock>=rhythm.at && clock>=nextInvite
    function ask() {
      const next=invite()
      if(!beckon || next.self || promise || !takes.has('InviteSoft')) return next
      return {...next,id:'InviteSoft',intro:true}
    }
    if(ready && preferRhythm && rhythm.story==='yesterday') return ask()
    const pastry=snack?.start(clock,day)
    if(pastry) return pastry
    if(ready) return ask()
    if(!rhythm && clock>=showAt) return show()
  }
  function learn(zone) {
    // One different answer may just be a stray touch. Two matching answers
    // in succession establish a new ending.
    if(!duet || duet.ending===zone || duet.other===zone) {
      duet={ending:zone,day,other:null,asked:day}
    } else {
      duet={...duet,day,other:zone,asked:day}
    }
    persist()
  }
  function settle(who) {
    peace=null
    promise=who
    if(!rhythm) rhythm={story:'duet',at:clock+30,day,tries:0}
  }
  function respond(beat,zone,within,side) {
    refreshDay()
    if(beat?.story==='snack' || beat?.story==='watch') return within?snack?.accept(beat,zone,side):undefined
    if(within && beat?.item===rhythm && rhythm && !beat.self && answers.includes(zone)) {
      const result=beat.story==='show'?'encore':duet?.other===zone?'newCode':
        beat.story==='yesterday'?(duet?.ending===zone?'recall':'change'):
          ({head:'beatHead',bell:'beatBell',drop:'beatDrop'})[zone]
      learn(zone)
      outcome(result)
      rhythm=promise=null
      lastAttempt=clock
      nextInvite=clock+(beat.manual?600:1200)
      if(beat.story==='show') return {id:'Cheer',praisable:true}
      if(++answersToday===2) showAt=clock+180
      return {id:zone==='head'?'Bashful':zone==='drop'?'Balance':'Cheer'}
    }
    if(peace && (zone==='head' || zone==='hand')) {
      // A side picked by the user before the automatic offer wins. Once the
      // offer is actually on screen, only that hand in its window counts.
      if(zone==='hand' && (peace.phase==='peek' || (peace.waiting && beat?.item!==peace))) {
        peace={phase:'hand',at:clock,expires:clock+30}
        outcome('reach')
        return hand(side)
      }
      if(zone==='hand' && (!within || beat?.item!==peace || side!==beat.side)) return
      settle('user')
      outcome(zone==='head'?'soothe':'reconcile',side)
      // Taking an outstretched hand is already face to face. Only turn
      // around when comforted while still turned away.
      if(zone==='head' && takes.has('MakePeace')) return {id:'MakePeace',thread:'together',story:'mend'}
      return {id:zone==='head'?'Bashful':'Moved',thread:'together',story:'reunited'}
    }
  }
  function finish(beat,completed) {
    if(['snack','watch','map'].includes(beat.story)) {
      // Let him put away the paper before recalling a shared rhythm from
      // yesterday. The two can be pending on the same return to the desk.
      if(rhythm) rhythm.at=Math.max(rhythm.at,clock+12)
      return
    }
    if(beat.item===peace && peace) {
      if(!completed) {peace.at=clock+8;return}
      if(peace.phase==='peek') {
        peace={phase:'hand',at:clock+15,expires:clock+50,waiting:true,preferredSide:peace.preferredSide}
      } else {settle('pet');outcome('settle')}
    } else if(beat.item===rhythm && rhythm) {
      if(beat.intro && completed) return
      // No solo, shared ending or daily recall is credited on cancellation.
      if(!completed) {rhythm.at=clock+45;return}
      outcome('solo')
      nextInvite=clock+(beat.manual || beat.self?600:1800)
      lastAttempt=clock
      if(beat.story==='yesterday' && duet) {
        duet={...duet,asked:day}
        persist()
      }
      if(beat.story==='duet' && !beat.self && !beat.manual && !duet && !rhythm.tries) {
        rhythm={...rhythm,tries:1,at:clock+1200}
      } else rhythm=null
      promise=null
    }
  }
  function next(beat) {
    if(!beat) return
    if(beat.intro) return beat.item===rhythm?invite():undefined
    if(['snack','watch','map'].includes(beat.story)) {
      const take=snack.next(beat)
      if(take || beat.story!=='map') return take
      // Reveal what the cross meant only after the search has ended. Reuse
      // today's pending recall, never create a second one or displace 04.
      if(snack.phase()!=='mapped' || !recallDue() || peace || promise ||
         (rhythm && rhythm.story!=='yesterday')) return
      rhythm??={story:'yesterday',at:clock,day}
      return invite(beat.manual)
    }
    if(beat.story!=='show') return
    if(beat.id==='Jump') return {...beat,id:'Run'}
    if(beat.id==='Run') {
      rhythm={story:'show',at:clock,day}
      return {...beat,id:'TapWait',item:rhythm}
    }
    if(beat.id==='TapWait') return {thread:'chapter',story:'show',manual:beat.manual,id:'Bow'}
  }
  function reset() { rhythm=peace=promise=null;showAt=Infinity;snack?.reset() }
  function clear() {
    reset()
    duet=null
    snack?.clear()
    lastAttempt=-Infinity
    nextInvite=0
    answersToday=0
    persist()
  }
  return {advance,refreshDay,trigger,upset,pick,invite,respond,finish,reset,clear,lateFocus,show,next,
    upsetPending:()=>!!peace,
    pendingRecall:()=>rhythm?.story==='yesterday' && !!recallDue(),
    canGive:()=>snack?.canGive(day)??false,
    gifted:()=>snack?.gifted()??false,
    giftDay:()=>snack?.giftDay(),
    give:()=>snack?.give(),
    decline(beat) {
      if(!rhythm || beat?.item!==rhythm || beat.self) return false
      rhythm=promise=null
      lastAttempt=clock
      nextInvite=clock+1800
      return true
    },
    startSnack(){refreshDay();return snack?.start(clock,day,true)},
    watch(){refreshDay();return snack?.watch(day,true)},
    canWatch:()=>snack?.canWatch(day)??false,
    snackPhase:()=>snack?.phase()??null,
    snackReady:()=>snack?.canStart(day)??false,
    contact(beat,scene,from,to){snack?.advance(beat,scene,from,to,day)},
    remember(value){remember=value;persist()},
    ending:()=>duet?.ending??null}
}
