// Seconds on the authored GLB playhead, not wall-clock timers. A touch has
// its own immediate response. These following sounds belong to the movement.
export const score={
  Jump:[[.22,'crouch'],[.675,'jump'],[1.198,'land']],
  Angry:[[.12,'angry'],[1.132,'stomp'],[1.88,'stomp2'],[2.516,'stomp3']],
  Run:Array.from({length:8},(_,i)=>[i*.3,i%2?'tip':'step']),
  Jacks:[[.17,'swish'],[.458,'step'],[.859,'swish'],[1.148,'tip'],
    [1.57,'swish'],[1.858,'step'],[2.259,'swish'],[2.548,'tip']],
  Kick:[[.722,'kick'],[1.95,'step']],
  Balance:[[.82,'wobble'],[2.17,'wobble'],[3.59,'tip']],
  Spin:[[.79,'spin'],[1.561,'land'],[2.21,'wink']],
  Dance:[[.365,'shuffle'],[1.166,'tip'],[1.967,'shuffle'],[2.766,'step']],
  Bow:[[.509,'swish'],[1.15,'bell']],
  Kiss:[[1.272,'kiss'],[1.69,'wink']],
  Shrug:[[1.361,'puzzle']],
  Laugh:[[.732,'ha'],[1.19,'hee'],[1.646,'ha'],[2.1,'hee']],
  Sneeze:[[.85,'sniff'],[1.751,'sneeze']],
  Startle:[[.731,'gasp'],[1.324,'land']],
  Sob:[[1.14,'sniff'],[2.042,'tear']],
  Explain:[[.266,'babble'],[1.55,'puzzle'],[2.413,'babble'],[3.529,'nod']],
  Wave:[[.5,'swish'],[1.294,'swish'],[1.919,'swish']],
  Nod:[[.756,'nod'],[1.715,'nod']],
  Cheer:[[.66,'cheer'],[1.197,'land'],[1.76,'wink']],
  March:[[.575,'step'],[1.175,'tip'],[1.775,'step'],[2.33,'tip']],
  LookAround:[[.424,'swish'],[1.768,'swish']],
  Wink:[[.937,'wink']],
  Disagree:[[.583,'swish'],[1.038,'swish'],[1.53,'huff']],
  Yawn:[[1.316,'yawn'],[2.944,'sigh']],
  Doze:[[.849,'snore'],[2.31,'snore'],[3.381,'gasp']],
  Relief:[[1.745,'sigh']],
  Bashful:[[.59,'swish'],[2.146,'hee']],
  Curious:[[1.508,'puzzle']],
  Proud:[[.783,'huff'],[1.518,'wink']],
  Whistle:[[.602,'whistle'],[1.893,'whistle2'],[2.786,'whistle']],
  Sulk:[[.778,'huff']],
  Moved:[[.741,'gasp'],[2.022,'tear']]
}

export function soundtrack(play,stop) {
  let serial, pending=[], cursor=0, sounding=false
  function silence() {
    if(sounding) stop()
    sounding=false
  }
  function cancel() {
    silence()
    serial=undefined
    pending=[]
    cursor=0
  }
  function advance(state) {
    if(serial===undefined) return
    if(state.serial!==serial || !state.sound || state.world?.quiet || state.timer?.status==='due') {
      cancel()
      return
    }
    if(state.paused) {silence();return}
    let cue
    // On a long frame, never replay a burst of old notes.
    while(cursor<pending.length && pending[cursor][0]<=state.elapsed) cue=pending[cursor++]
    if(cue && state.elapsed-cue[0]<.19) {
      sounding=true
      play(cue[1])
    }
  }
  function start(state,id,touch,markers=score[id]??[]) {
    cancel()
    serial=state.serial
    // The initial contact takes the place of any first footfall, not two
    // sounds competing on the same frame. Dragging has already landed.
    pending=touch ? [[0,touch],...markers.filter(([at])=>at>=.285)] : markers
    advance(state)
  }
  return {start,advance,cancel}
}

const objects={
  'snack.appear':'rustle','snack.split':'split','snack.bite':'bite',swallow:'gulp',
  'offer.hesitate':'puzzle','offer.withdraw':'swish','snack.share':'praise',
  'paper.appear':'rustle','paper.fold':'fold','paper.seal':'stamp',
  'parcel.appear':'rustle','paper.unseal':'fold','paper.unfold':'fold',
  'paper.empty':'puzzle','paper.draw':'pencil','drawing.offer':'wink','map.point':'tip',
  'door.appear':'swish','door.open':'tip','door.shut':'stamp',
  'rotor.start':'takeoff',approach:'approach',
  'sad.gather':'sniff','breath.release':'sigh','fear.start':'gasp'
}
// The studio marks contact in seconds. A real response interrupts this take
// and cancels its tentative landing, so the third beat is never heard twice.
export function sceneScore(scene,ending) {
  const cues=[]
  let stamps=0
  for(const {at,event,beat,kind,node} of scene.markers) {
    const sound=event==='key.down' ? (kind==='enter'?'enter':node==='Hand_L'?'keyleft':'keyright') :
      event==='tap' ? (beat===1?'step':'tip') :
      event==='stamp' && scene.id==='Irritated' ? ['stomp','stomp2','stomp3'][stamps++] :
      event==='land' ? (scene.flight?'land':ending==='drop'?'drop':'step') :
      event==='look.down' && ending==='bell' ? 'bell' :
      event==='eyes.close' && ending==='head' ? 'sigh' :
      event==='hand.withdraw' ? 'swish' : objects[event]
    if(sound) cues.push([at,sound])
  }
  return cues
}
