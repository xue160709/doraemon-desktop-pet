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
  routine:[['March'],['Nod']],
  invent:[['Curious'],['Spin']],
  practical:[['LookAround'],['Explain']],
  affectionate:[['Bashful'],['Kiss']],
  company:[['QuietCompany'],['Wink']],
  greeting:[['Recognize'],['Wave'],['Wink']],
  welcome:[['Recognize'],['Bashful']],
  focus:[['Nod']],
  reminder:[['Curious',12],['Wave']],
  done:[['Cheer'],['Relief']],
  finish:[['Cheer'],['Proud'],['Bow']],
  back:[['Wave'],['Nod']]
}
export function director(random=Math.random,feel,memories) {
  let clock=0, readyAt=0, last='', world=null, timer=null, sensitiveUntil=0
  let nextDaydream=0, lastApp=null, lastSocial=-Infinity, finishedRoutine=false
  const threads=new Map()
  function rest() { nextDaydream=clock+(33+random()*27)*(feel?.pace??1) }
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
      finishedRoutine=false
      const [familiar,,bond]=feel?.bond??[]
      const hello=familiar>=20 && bond>=20 && feel.weight('welcome')>0?
        feel.choose(['welcome','greeting']):'hello'
      queue('environment',hello,4,1,20)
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
    finishedRoutine=false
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
  function pick(hour,panelOpen,beside=false,privatePlay=null,allowMemory=true) {
    const focusing=timer?.stage==='focus' && timer.status==='running'
    if(world?.quiet) return
    if(!panelOpen && !beside && !world?.passive && !focusing && !world?.resting &&
       !world?.conserve && !world?.work && timer?.status!=='due' &&
       clock>=nextDaydream && !threads.has('leisure')) {
      const tired=hour>=23 || hour<7
      const pool=tired?['sleepy','quiet','shy']:['curious','shy','cheerful','sleepy']
      if(feel) {
        const [,trust,bond]=feel.bond
        if(!tired) {
          pool.push('routine','invent','practical','quiet')
          if(trust>=60 && bond>=35 && !feel.conflict) pool.push('affectionate')
          // Rare, self-contained memories. Neither absence nor dismissing
          // an invitation, a notification or a reminder is negative evidence.
          if(privatePlay && !threads.size && clock>=readyAt) {
            if(finishedRoutine) pool.push('Bored')
            if(privatePlay.ending && bond>=20 && trust>=35) pool.push('Lonely')
          }
        }
        if(trust>=35) pool.push('company')
      }
      const choices=pool.filter(n=>n!==last && (!feel || feel.weight(n)>0))
      const preference=allowMemory && !feel?.conflict && memories?.preference('leisure')
      const name=feel?feel.choose(choices,'routine',false,preference):choices[Math.floor(random()*choices.length)]
      finishedRoutine=false
      if(name==='Bored' || name==='Lonely') {
        last=name
        rest()
        return {id:name,thread:'feeling',story:'feeling',source:name==='Bored'?'routine':'memory'}
      }
      queue('leisure',name,0)
      if(preference && name===preference.id) threads.get('leisure').preference=preference
      last=name
      rest()
    }
    if(!threads.size) return
    const pending=[...threads.values()].filter(item=>{
      if(item.playing || item.next>clock) return false
      if(item.thread==='timer') return true
      if(beside || (feel?.conflict && ['leisure','interest','environment'].includes(item.thread))) return false
      if(clock<readyAt || panelOpen || focusing || timer?.status==='due' || world?.passive) return false
      if((world?.work || world?.resting || world?.conserve) && item.thread!=='environment') return false
      return item.thread!=='environment' || clock-lastSocial>3
    }).sort((a,b)=>b.priority-a.priority || a.next-b.next)
    const item=pending[0]
    if(!item) return
    const [id,face=-1]=scripts[item.name][item.index]
    if(item.preference) {
      if(allowMemory) memories.show(item.preference)
      delete item.preference
    }
    item.playing=true
    return {id,face,thread:item.thread,story:item.name,item}
  }
  function release(beat,completed=true) {
    readyAt=clock+.8+random()*.9
    const current=threads.get(beat.thread)
    if(!current || current!==beat.item) return
    current.playing=false
    if(completed && ++current.index===scripts[current.name].length) {
      if(current.name==='routine') finishedRoutine=true
      threads.delete(beat.thread)
    }
    else current.next=readyAt
  }
  function quiet() { finishedRoutine=false;threads.delete('leisure');threads.delete('interest');rest() }
  function reset() { finishedRoutine=false;threads.clear();sensitiveUntil=0;rest() }
  return {observe,interaction,timing,advance,pick,release,rest,quiet,reset}
}
