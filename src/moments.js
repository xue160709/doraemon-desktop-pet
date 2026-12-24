import {localDay} from './chapters.js'

// One outcome per context, with local calendar days, not a log of inputs.
// Sharing a pastry is already a fact on the parcel itself (see snack.js).
const comforts=['head','hand','stroke']
const rules={
  peace:[3,['head','L','R']],
  clue:[7,['solve','comfort']],
  show:[14,['solo','partner']],
  Bored:[3,comforts],
  Lonely:[3,comforts],
  leisure:[3,['together','beside','planned','improvise']],
  play:[7,['familiar','explore']]
}
const favorites={
  together:'cheerful',beside:'quiet',planned:'routine',improvise:'invent',
  familiar:'LookAround',explore:'Curious'
}

export function freshness(day,now,days) {
  if(!Number.isSafeInteger(day) || day<0 || !Number.isSafeInteger(now)) return 0
  const age=now-day
  return age<0 || age>=days?0:age<Math.ceil(days/2)?1:.5
}

export function moments({today=localDay,readMoments,writeMoments}={},enabled=false) {
  let day=today(),items={}
  const saved=enabled?readMoments?.():null
  function persist() {
    if(enabled) writeMoments?.(Object.keys(items).length?{version:1,items:structuredClone(items)}:null)
  }
  // Rebuild from the allowlist. A broken record mustn't discard valid siblings.
  if(saved?.version===1) for(const [key,[days,results]] of Object.entries(rules)) {
    const row=saved.items?.[key]
    if(!results.includes(row?.result) || !freshness(row.day,day,days)) continue
    items[key]={result:row.result,day:row.day}
    if(row.shown===day) items[key].shown=day
  }
  if(saved!=null && (saved.version!==1 || JSON.stringify(saved)!==JSON.stringify({version:1,items}))) persist()
  function refresh() {
    const now=today()
    if(day===now) return
    day=now
    let changed=false
    for(const [key,row] of Object.entries(items)) {
      if(!freshness(row.day,day,rules[key][0])) {delete items[key];changed=true}
      else if(row.shown!=null) {delete row.shown;changed=true}
    }
    if(changed) persist()
  }
  function record(key,result) {
    if(!Object.hasOwn(rules,key) || !rules[key][1].includes(result)) return
    refresh()
    const prior=items[key]
    if(prior?.day===day && prior.result===result) return
    // A different genuine outcome replaces the previous one without buying
    // another conspicuous display of the same kind today.
    items[key]={result,day,...(prior?.shown===day && {shown:day})}
    persist()
  }
  function read(key) {
    refresh()
    if(!Object.hasOwn(items,key)) return
    const row=items[key]
    return {key,result:row.result,day:row.day,strength:freshness(row.day,day,rules[key][0]),shown:row.shown===day}
  }
  function show(memory) {
    const row=read(memory.key)
    if(!row || row.shown || row.day!==memory.day || row.result!==memory.result) return false
    items[memory.key].shown=day
    persist()
    return true
  }
  function preference(key) {
    const value=read(key)
    if(!value || value.shown || !favorites[value.result]) return
    return {...value,id:favorites[value.result],factor:1+.35*value.strength}
  }
  function remember(on) {
    enabled=on
    if(on) {refresh();persist()}
    else writeMoments?.(null)
  }
  function clear() {
    items={}
    writeMoments?.(null)
  }
  return {record,read,show,preference,refresh,remember,clear,today,get any(){return Object.keys(items).length>0}}
}
