// Each thread progresses independently. Only the current beat owns the body.
// Face indices use the bundled expression catalog. A manually pinned face wins.
const scripts={
  curious:[['LookAround'],['Curious',8],['Nod']],
  shy:[['Curious',20],['Bashful'],['Wink']],
  cheerful:[['Whistle'],['Proud'],['Wink']],
  sleepy:[['Yawn'],['Doze'],['Relief']],
  music:[['Nod'],['Whistle'],['Dance']],
  hello:[['LookAround'],['Wave'],['Wink']],
  recover:[['Relief'],['Proud']],
  sulking:[['Sulk'],['Curious',20],['Relief']],
  reconcile:[['Bashful'],['Moved']],
  quiet:[['Nod'],['Relief']],
  focus:[['Nod']],
  reminder:[['Curious',12],['Wave']],
  done:[['Cheer'],['Relief']],
  finish:[['Cheer'],['Proud'],['Bow']],
  back:[['Wave'],['Nod']]
}
export function director(random=Math.random) {
  let clock=0, readyAt=0, last='', world=null, timer=null, sensitiveUntil=0
  let nextDaydream=0, lastApp=null, lastSocial=-Infinity
  const threads=new Map()
  function rest() { nextDaydream=clock+33+random()*27 }
  rest()
  function queue(thread,name,priority,delay=0,ttl=40) {
    threads.set(thread,{thread,name,priority,index:0,next:clock+delay,expires:clock+delay+ttl})
  }
  function observe(sample,playerMonitored=false) {
    const before=world
    world=sample
    if(!sample) {
      lastApp=null
      threads.delete('environment')
      threads.delete('interest')
      return
    }
    if(sample.woke || sample.returned) {
      queue('environment','hello',4,1,20)
    } else if(sample.screenChanged) {
      queue('environment','curious',2,2,15)
    } else if(sample.plugged || sample.reconnected || (before?.busy && !sample.busy)) {
      queue('environment','recover',2,2,20)
    }
    if(playerMonitored && threads.get('interest')?.name==='music') threads.delete('interest')
    if(sample.stable!==lastApp) {
      lastApp=sample.stable
      threads.delete('interest')
      if(lastApp==='music' && !playerMonitored) queue('interest','music',2,3)
      if(lastApp==='files') queue('interest','curious',1,4)
    }
    if(!sample.woke && sample.resting && !before?.resting) queue('environment','sleepy',2,2)
    if(sample.passive) threads.delete('leisure')
  }
  function interaction(angry=false,managed=false) {
    threads.delete('leisure')
    if(managed) {
      sensitiveUntil=0
      threads.delete('social')
    } else if(angry) {
      sensitiveUntil=clock+75
      queue('social','sulking',3,9,38)
    } else if(clock<sensitiveUntil) {
      sensitiveUntil=0
      queue('social','reconcile',3,4,24)
    }
    lastSocial=clock
    readyAt=clock+4
    rest()
  }
  function timing(value,signal=false) {
    timer=value
    threads.delete('timer')
    if(!value || !signal) return
    const {stage,status,options,round}=value
    if(status==='due') {
      const name=stage==='reminder'?'reminder':stage==='focus'?
        (round===options.rounds?'finish':'done'):stage==='long'?'finish':'back'
      queue('timer',world?.conserve?'quiet':name,10,0,15)
    } else if(stage==='focus') queue('timer','focus',8,0,8)
    else if(stage!=='reminder') queue('timer','quiet',8,0,8)
  }
  function advance(dt) {
    clock+=dt
    for(const [key,item] of threads) if(item.expires<clock) threads.delete(key)
  }
  function pick(hour,panelOpen) {
    const focusing=timer?.stage==='focus' && timer.status==='running'
    if(world?.quiet) return
    if(!panelOpen && !world?.passive && !focusing && !world?.resting &&
       !world?.conserve && !world?.work && timer?.status!=='due' &&
       clock>=nextDaydream && !threads.has('leisure')) {
      const tired=hour>=23 || hour<7
      const pool=tired?['sleepy','quiet','shy']:['curious','shy','cheerful','sleepy']
      const choices=pool.filter(n=>n!==last)
      const name=choices[Math.floor(random()*choices.length)]
      queue('leisure',name,0)
      last=name
      rest()
    }
    if(!threads.size) return
    const pending=[...threads.values()].filter(item=>{
      if(item.playing || item.next>clock) return false
      if(item.thread==='timer') return true
      if(clock<readyAt || panelOpen || focusing || timer?.status==='due' || world?.passive) return false
      if((world?.work || world?.resting || world?.conserve) && item.thread!=='environment') return false
      return item.thread!=='environment' || clock-lastSocial>3
    }).sort((a,b)=>b.priority-a.priority || a.next-b.next)
    const item=pending[0]
    if(!item) return
    const [id,face=-1]=scripts[item.name][item.index]
    item.playing=true
    return {id,face,thread:item.thread,story:item.name,item}
  }
  function release(beat,completed=true) {
    readyAt=clock+.8+random()*.9
    const current=threads.get(beat.thread)
    if(!current || current!==beat.item) return
    current.playing=false
    if(completed && ++current.index===scripts[current.name].length) threads.delete(beat.thread)
    else current.next=readyAt
  }
  function reset() { threads.clear();sensitiveUntil=0;rest() }
  return {observe,interaction,timing,advance,pick,release,rest,reset}
}
