import {visibilityFlight} from '../assets/story/visibility.mjs'

// The window can outlive a renderer or stop delivering animation frames while
// hidden. Host tickets protect the OS window. The clip clock owns reversals.
export function flightDirector({draw,commit,cue,land,leave,scores,doors,random=()=>Math.random()}) {
  let clock=visibilityFlight(true), ticket=0, waiting=false, airborne=false
  let visible=true, moving=false, confirmedTicket=-1, lag=0
  function request(message,animated) {
    const {generation,visible:wanted}=message
    if(generation<=ticket) return
    ticket=generation
    lag=0
    waiting=false
    if(!animated || (!visible && !wanted)) {
      clock=visibilityFlight(wanted)
      moving=false
      waiting=true
      commit(ticket,true)
      return
    }
    if(!moving && wanted!==clock.current().wantVisible) {
      const door=random()<.5 ? null : doors[wanted?'DoorIn':'DoorOut']
      clock=visibilityFlight(!wanted,door)
    }
    const first=clock.request(wanted)
    moving=first.moving
    // A hidden WebView can receive only the newest of two queued messages.
    // The requested pose is already on screen. Don't strand a flight overlay.
    if(!moving) {
      waiting=true
      commit(ticket,true)
      return
    }
    // No requestAnimationFrame is needed to prime a hidden WebView. Sample
    // the actor outside the frame before the native show, even after a resize.
    draw(first,0,clock.applyRotor)
    if(wanted) commit(ticket,false)
  }
  function confirmed(message) {
    if(message.generation<ticket || message.generation===confirmedTicket) return false
    ticket=message.generation
    confirmedTicket=ticket
    visible=message.visible
    waiting=false
    if(message.immediate) {
      clock=visibilityFlight(visible)
      moving=false
      // A quiet or watchdog hide still left the desk. A later return may
      // animate after sensing was reset while hidden.
      airborne=!visible
    } else if(!visible) {
      airborne=true
      leave()
    }
    return true
  }
  function step(elapsed) {
    const from=clock.current()
    if(!from.moving || waiting) return
    // A slow first draw (e.g. compiling the rotor shader) shouldn't shift
    // the entire flight past its window deadline. Spread late time across
    // subsequent frames. Never replay a long suspension or a cancelled trip.
    const available=elapsed>1 ? .15 : Math.min(1,lag+elapsed)
    const dt=Math.min(.15,available)
    lag=available-dt
    const frame=clock.advance(dt)
    draw(frame,dt,clock.applyRotor)
    // While braking, the incoming playhead can briefly run backwards.
    // Never replay sounds belonging to the direction we just cancelled.
    if(frame.time>from.time && !frame.reversing) {
      for(const [at,name] of scores[frame.id]) if(at>from.time && at<=frame.time) cue(name)
    }
    if(!frame.finished || !clock.isCurrent(frame.generation)) return
    moving=false
    if(frame.hidden) {
      waiting=true
      commit(ticket,false)
    } else {
      const returned=airborne
      airborne=false
      land(returned)
    }
  }
  return {request,confirmed,step,active:()=>waiting || moving,
    current:()=>clock.current(),ticket:()=>ticket}
}
