// Only the current window geometry and interaction may consume a pointer
// sample. In particular a failed pre-flight read cannot make a following
// window intercept clicks, or overwrite a newer local pointer event.
export function pointerInput(native,track) {
  let revision=0, hitRevision=0, pending=null, local=null, next=0, hit
  function reset() {
    revision++
    hitRevision++
    pending=local=null
    next=0
    hit=undefined
  }
  function move(x,y,buttons) {
    revision++
    local={x,y,buttons}
  }
  async function setHit(value) {
    if(value===hit)return
    hit=value
    const token=++hitRevision
    try {await native('hit_test',{ignore:!value})}
    catch {
      // Retry on the next sample, without undoing a newer transition.
      if(token===hitRevision)hit=undefined
    }
  }
  async function poll(now) {
    const token=revision
    pending=token
    let point
    try {
      point=await native('pointer')
      if(!Number.isFinite(point?.x) || !Number.isFinite(point?.y))throw Error('Invalid pointer sample')
    } catch {
      if(token===revision) {
        next=now+400
        await setHit(true)
      }
      return
    } finally {
      if(pending===token)pending=null
    }
    if(token===revision)track(point.x,point.y,point.buttons)
  }
  function frame(now,delay) {
    if(local) {
      const point=local
      local=null
      track(point.x,point.y,point.buttons)
      // This frame already received a fresher sample from the WebView.
      next=now+12
    } else if(pending==null && now>=next) {
      next=now+delay
      return poll(now)
    }
  }
  return {reset,move,frame,setHit}
}
