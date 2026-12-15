// One clock for the look target, native pointer sampling and rendering.
// A stationary pointer is cheap, even when it's resting right on the pet.
const clamp=v=>Math.max(-1,Math.min(1,v))
export function motionClock() {
  let followUntil=0, movementUntil=0, nextPaint=0, previousRate=0, x,y
  const aim={x:0,y:0}
  function move(px,py,width,height,now) {
    if(!width || !height) return
    if(px!==x || py!==y) movementUntil=now+160
    x=px
    y=py
    const gx=clamp((x/width-.5)/.75), gy=clamp((.42-y/height)/.85)
    // Far-away pointer movement on the same side needn't keep the GPU awake.
    if(aim.x!==gx || aim.y!==gy) followUntil=now+530
    aim.x=gx
    aim.y=gy
  }
  function rate(state,now) {
    const reduce=state.world?.conserve || state.world?.quiet
    const following=state.mode==='idle' && state.gaze && now<followUntil
    if(following || state.mode==='playing' || state.mode==='drag') return reduce?30:60
    return reduce?6:state.mode==='sleep'?8:14
  }
  function paint(state,now,dirty) {
    const fps=rate(state,now)
    // Use an accumulated deadline. Restarting the interval on every late
    // frame drops a full refresh whenever a 16.67 ms callback is a little early.
    if(dirty || fps!==previousRate) nextPaint=now
    previousRate=fps
    // At 60 Hz, a switch on a frame 2 ms late followed by one 2 ms
    // early can otherwise cost a full refresh. Keep the lower budgets tight.
    if(now+(fps===60?4:2)<nextPaint) return false
    const interval=1000/fps
    nextPaint=Math.max(nextPaint+interval,now+interval*.5)
    return true
  }
  return {aim,move,rate,paint,pollDelay:now=>now<movementUntil?12:32}
}
