// Keep the user's selected width independent of the temporary window.
// Eight logical pixels make an integral height at our 9:8 aspect ratio.
export function reminderWidth(width,active,settled) {
  if(!active || width>320) return width
  return settled ? Math.round(width*1.15/8)*8 : width*1.5
}

// Position a smaller canvas inside the current window, including cases
// where the OS had to push the larger frame away from a screen edge.
export function inset({width,offset},base,target) {
  const clamp=(v,max)=>Math.max(0,Math.min(max,Math.round(v)))
  const x=clamp(offset.x+(base-target)*.5,width-target)
  const y=clamp(offset.y+(base-target)*1.125*.95,(width-target)*1.125)
  return `translate(${x}px,${y}px) scale(${target/width})`
}

export function alarmZoom({actor,selected,apply,animated,busy}) {
  let active=null, settled=false, timeout, layout, animation, revision=0
  let requested
  function show(timer) {
    if(active!==timer) {
      active=timer
      settled=false
      clearTimeout(timeout)
      if(timer) timeout=setTimeout(()=>{settled=true;sync()},30000)
    }
    sync()
  }
  function sync() {
    if(!layout || busy()) return
    const width=selected(), display=reminderWidth(width,active,settled)
    if(requested!==display) resize().catch(console.warn)
  }
  function tween(from,to,grow) {
    animation=actor.animate([{transform:from},{transform:to}],{
      duration:grow?350:500,easing:grow?'cubic-bezier(.2,.85,.35,1.08)':'cubic-bezier(.4,0,.2,1)',fill:'both'
    })
    return animation.finished.catch(()=>{})
  }
  async function resize(initial=false) {
    const token=++revision, width=selected()
    const display=requested=reminderWidth(width,active,settled)
    const motion=layout && layout.base===width && animated()
    const target=Math.min(display,layout?.limit??display)
    const from=animation?getComputedStyle(actor).transform:'none'
    animation?.cancel()
    animation=null
    // Shrink before reducing the OS window. Enlarge the window first when
    // growing, so the model is never clipped or permanently upsampled.
    if(motion && target<layout.width) {
      await tween(from,inset(layout,width,target),false)
      if(token!==revision) return
    }
    const old=layout?.width
    let next
    try { next=await apply({width,display,initial}) }
    catch(error) {
      if(token===revision) { requested=null; animation?.cancel(); animation=null }
      throw error
    }
    if(token!==revision) return
    layout={...next,base:width}
    animation?.cancel()
    animation=null
    if(motion && layout.width>old) {
      await tween(inset(layout,width,old),'none',true)
      if(token!==revision) return
      animation.cancel()
      animation=null
    }
  }
  return {show,sync,resize,moving:()=>!!animation}
}

// The browser preview shares its viewport with the settings panel.
// Reserve the normal space in the flex row so the panel doesn't jump.
export function previewLayout(pet,slot,{width,display}) {
  slot.style.width=width+'px'
  slot.style.height=width*1.125+'px'
  slot.style.setProperty('--slot-height',slot.style.height)
  const box=slot.getBoundingClientRect()
  const limit=Math.max(width,Math.floor(Math.min(innerWidth,innerHeight/1.125)/8)*8)
  const w=Math.min(display,limit)
  const fit=(v,max)=>Math.round(Math.max(0,Math.min(max,v)))
  const x=w===width?0:fit(box.x+(width-w)*.5,innerWidth-w)-box.x
  const y=w===width?0:fit(box.y+(width-w)*1.125*.95,innerHeight-w*1.125)-box.y
  Object.assign(pet.style,{width:w+'px',height:w*1.125+'px',left:x+'px',top:y+'px'})
  return {limit,width:w,offset:{x:-x,y:-y}}
}
