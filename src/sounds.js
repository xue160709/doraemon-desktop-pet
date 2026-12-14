import {desktop,native} from './bridge.js'

// The browser preview shares the desktop player's short release and alarm
// priority. A late ended/pause event must only tear down its own voice.
let context, current
// A silent, non-blocking heads-up for a scene whose first beat is coming.
// A null name neither replaces an existing voice nor adds a cue to the score.
export function prepareSound() {
  if(desktop) return native('play_sound',{name:null,action:true}).catch(console.warn)
}

function release() {
  if(!current) return
  const {media,gain,dispose}=current
  current=null
  if(!gain || media.paused || context.state!=='running') return dispose()
  const now=context.currentTime
  gain.gain.setValueAtTime(1,now)
  gain.gain.linearRampToValueAtTime(0,now+.008)
  setTimeout(dispose,32)
}

export function playSound(name,kind='timer') {
  if(desktop) return native('play_sound',{name,action:kind==='action'}).catch(console.warn)
  if(kind==='action' && current?.kind==='timer' && !current.media.paused) return
  release()
  const media=new Audio('sounds/'+name+'.wav')
  let source,gain
  if(window.AudioContext) {
    context??=new AudioContext()
    if(context.state==='suspended') context.resume().catch(()=>{})
    source=context.createMediaElementSource(media)
    gain=context.createGain()
    source.connect(gain).connect(context.destination)
  }
  const dispose=()=>{
    media.pause()
    source?.disconnect()
    gain?.disconnect()
    if(current?.media===media) current=null
  }
  current={kind,media,gain,dispose}
  media.onended=dispose
  return media.play().catch(dispose)
}
export function stopSound(kind) {
  if(desktop) return native('stop_sound',{action:kind==='action'}).catch(console.warn)
  if(current?.kind===kind) release()
}
