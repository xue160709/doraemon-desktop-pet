// Use an accumulated deadline. Restarting the interval on every late frame
// drops a refresh whenever a 16.67 ms callback is slightly early.
export function frameBudget() {
  let next=0, previous=0
  return (now,fps,dirty=false)=>{
    if(dirty || fps!==previous) next=now
    previous=fps
    if(now+(fps===60?4:2)<next) return false
    const interval=1000/fps
    next=Math.max(next+interval,now+interval*.5)
    return true
  }
}

// One clock for the look target, native pointer sampling and rendering.
const clamp=v=>Math.max(-1,Math.min(1,v))
export function motionClock() {
  let followUntil=0, movementUntil=0, distant=false, x,y
  const due=frameBudget()
  const aim={x:0,y:0}
  function move(px,py,width,height,now) {
    if(!width || !height) return
    if(px!==x || py!==y) movementUntil=now+160
    x=px
    y=py
    // Keep the same hit-test and dwell cadence on and around the pet.
    distant=x < -width || x > width*2 || y < -height || y > height*2
    const gx=clamp((x/width-.5)/.75), gy=clamp((.42-y/height)/.85)
    // Far-away pointer movement on the same side needn't keep the GPU awake.
    if(aim.x!==gx || aim.y!==gy) followUntil=now+530
    aim.x=gx
    aim.y=gy
  }
  function rate(state,now,gesture=false) {
    const reduce=state.world?.conserve || state.world?.quiet
    const following=state.mode==='idle' && state.gaze && now<followUntil
    if(gesture || following || state.mode==='playing' || state.mode==='drag') return reduce?30:60
    return reduce?6:state.mode==='sleep'?8:14
  }
  function paint(state,now,dirty,gesture=false) {
    return due(now,rate(state,now,gesture),dirty)
  }
  function pollDelay(now,hand=false) {
    if(now<movementUntil) return 12
    // A flick can start a gesture anywhere when the round cursor is active.
    return distant && !hand && now>=movementUntil+500 ? 80 : 32
  }
  return {aim,move,rate,paint,pollDelay}
}
