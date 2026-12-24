import {waiting} from './activity.js'

// Ordered like the eight authored takes and their corresponding facial poses.
// These are situations, not MBTI types or app notifications. A situation
// briefly colours the existing mood. It never writes to either memory store.
export const feelings=[
  {id:'Sadness',      label:'悲伤',v:-43,a:-32,fade:15, next:['Relief','Nod','LookAround']},
  {id:'Discouraged',  label:'沮丧',v:-31,a:-38,fade:10, next:['Nod','Curious','Relief','Balance']},
  {id:'Bored',        label:'无聊',v:-22,a:-44,fade:9,  next:['LookAround','Curious','Whistle','March']},
  {id:'Anxious',      label:'焦虑',v:-26,a: 36,fade:10, next:['Relief','Nod','LookAround']},
  {id:'Afraid',       label:'恐惧',v:-42,a: 62,fade:12, next:['LookAround','Relief','Nod']},
  {id:'Irritated',    label:'烦躁',v:-32,a: 41,fade:9,  next:['Relief','Shrug','Nod']},
  {id:'Disappointed', label:'失望',v:-27,a:-25,fade:8,  next:['Relief','Curious','Shrug','Nod']},
  {id:'Lonely',       label:'孤独',v:-29,a:-34,fade:14, next:['Whistle','LookAround','Relief']}
]
export const firstFeelingFace=41
const byId=new Map(feelings.map((row,i)=>[row.id,{...row,face:firstFeelingFace+i}]))
export const feelingFace=id=>byId.get(id)?.face
const clamp=x=>Math.min(1,Math.max(0,x))
export const canStartFeeling=state=>!state.beside && !state.chapter && !state.sequence && !state.paused &&
  !waiting(state.activity?.notice??{}) && state.activity?.notice?.kind!=='failed' &&
  !state.affect?.conflict && !['drag','sleep'].includes(state.mode) && !['choice','stroke','gift'].includes(state.story)

export function incidents(){
  let active=null
  function start(id,source,at,hold) {
    const data=byId.get(id)
    if(!data || !Number.isFinite(hold) || hold<=0) return false
    active={data,source,until:at+hold,fade:data.fade,amount:1}
    return true
  }
  function amount(at){
    if(!active) return 0
    const f=clamp((at-active.until)/active.fade)
    return active.amount*(1-f*f*(3-2*f))
  }
  function settle(at,seconds=1.6){
    if(!active || at+seconds>=active.until+active.fade) return
    if(seconds<=0) {active=null;return}
    // Comfort can shorten an ongoing fade, but never restart the feeling.
    active.amount=amount(at)
    active.until=at
    active.fade=seconds
  }
  function sample(at,v,a) {
    const strength=amount(at)
    if(!strength) {active=null;return null}
    const {data,source,until}=active
    // Keep part of the background mood. It continues to evolve underneath
    // the episode, so frequent replays cannot ratchet either axis down.
    const sign=Math.sign(data.a)
    const targetV=Math.min(-15,.9*data.v+.1*v)
    const targetA=sign*Math.max(15,sign*(.9*data.a+.1*a))
    const x=v+(targetV-v)*strength, y=a+(targetA-a)*strength
    return {v:x,a:y,id:data.id,source,face:data.face,settling:at>=until}
  }
  return {start,settle,sample,clear(){active=null},defer(dt){if(active) active.until+=dt}}
}

export function recovery(id,feel,comforted=false,preference){
  const data=byId.get(id)
  if(!data) return
  const [known,trust,attachment]=feel.bond
  const trusting=trust>=35 && known>=10
  const options=comforted?['Relief','Nod']:[...data.next]
  const familiar=id==='Sadness'?'Bashful':'Moved'
  if(trusting) {
    if(comforted) options.push(familiar)
    else if(attachment>=20) options.push('Wave','Bashful')
  }
  // Both shy and outgoing pets can recover independently. No second
  // request for attention, no shortening or skipping a story's input window.
  return feel.choose(options,trusting && comforted?familiar:null,false,preference)
}
