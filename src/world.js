// Five-second local observations. No history of names, keystrokes or windows.
// A quiet keyboard can mean reading, so idle never stops a user-set clock.
export function observer() {
  let previous=null, high=0, low=0, busy=false, lastApp=null, appSince=0, seenAt=0, activeFor=0
  return (sample, now=Date.now())=>{
    if(!sample) {
      previous=null
      high=low=appSince=seenAt=activeFor=0
      busy=false
      lastApp=null
      return null
    }
    const gap=previous && now-previous.at
    const fresh=gap!=null && gap>=0 && gap<=16000 && !sample.woke
    if(!fresh) {
      high=low=activeFor=0
      busy=false
      lastApp=null
    }
    // Ignore brief load spikes and avoid oscillation at the threshold.
    const heavy=sample.cpu>=85 || sample.memoryBusy===true
    high=heavy ? high+1 : 0
    low=heavy ? 0 : low+1
    if(high>=3) busy=true
    if(low>=2) busy=false
    const app=sample.application
    if(app && app!=='pet') {
      if(app!==lastApp) appSince=now
      lastApp=app
      seenAt=now
    } else if(app!=='pet' || now-seenAt>30000) lastApp=null
    const quiet=sample.quiet===true || sample.fullscreen===true
    const idle=sample.idleSeconds
    const conserve=busy || sample.hot===true || sample.saving===true ||
      (sample.externalPower===false && sample.battery!=null && sample.battery<=20)
    // Use only the spacing of recent input. A pointer and a keyboard are
    // indistinguishable here. A long pause ends the streak.
    if(idle==null || idle>=15) activeFor=0
    else if(fresh && idle<5) activeFor=Math.min(60,activeFor+gap/1000)
    const active=activeFor>=45
    const stable=lastApp && now-appSince>=10000 ? lastApp : null
    const passive=quiet || ['video','calls','slides'].includes(stable)
    const work=active || ['reading','coding','design'].includes(stable)
    const returned=fresh && previous.idleSeconds>=300 && idle!=null && idle<10 &&
      !previous.passive && !passive && !previous.work && !work
    const world={...sample,at:now,quiet,conserve,busy,passive,work,stable,returned,active,
      screenChanged:!!fresh && previous.displays!=null && sample.displays!=null &&
        previous.displays!==sample.displays,
      recentApp:app==='pet'?lastApp:null,
      resting:idle>=300 && !passive && !work,
      plugged:!!fresh && previous.externalPower===false && sample.externalPower===true,
      reconnected:!!fresh && previous.online===false && sample.online===true}
    previous=world
    return world
  }
}

// Only the pet samples. Visibility and preference changes invalidate outstanding
// requests so opting out also clears derived data and queued reactions.
export function monitor(read, apply, observe=observer()) {
  let generation=0, task
  return (enabled, applications)=>{
    const token=++generation
    clearTimeout(task)
    apply(observe(null))
    if(!enabled) return
    let first=true
    async function poll() {
      let sample
      try {sample=await read(applications)} catch {}
      if(token!==generation) return
      // CPU and wake deltas may include the time sensing was disabled.
      if(sample && first) sample={...sample,cpu:null,woke:false}
      first=!sample
      apply(observe(sample ? {...sample,online:navigator.onLine} : null))
      task=setTimeout(poll,5000)
    }
    poll()
  }
}
