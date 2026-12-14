// A local, wordless note. No keys, application names, text or addresses are
// captured. Only the Enter pose and a completed trip can change ownership.
export function deskStory(typing) {
  const sent=typing?.markers.find(m=>m.event==='sent')?.at
  let clock=0, until=0, next=0, note=null
  const canPause=world=>world && !world.active && !world.passive && !world.quiet &&
    !world.conserve && !world.resting && world.idleSeconds>=15 && world.idleSeconds<75 &&
    (!world.work || ['coding','design'].includes(world.stable))
  function observe(before,world,allowed) {
    if(!allowed || !canPause(world) || world.woke) {
      until=0
      return
    }
    if(before?.active && world.idleSeconds<=30 && clock>=next && !note) until=clock+30
  }
  function start(manual=false) {
    if(sent==null || note==='away' || (!manual && (note || clock>=until))) return
    until=0
    next=clock+1200
    return {thread:'chapter',story:'typing',id:'Curious',manual}
  }
  function follow(beat) {
    const id={Curious:'Typing',Typing:'Relief'}[beat.id]
    return id?{...beat,id}:null
  }
  return {observe,canPause,start,follow,
    advance(dt){clock+=dt},
    contact(from,to){if(from<sent && sent<=to) note='ready'},
    note:()=>note,
    depart(){if(note==='ready') note='away'},
    arrive(landed=true){
      if(note!=='away') return false
      note=landed?null:'ready'
      return landed
    },
    reset(){until=0},
    clear(){until=next=0;note=null}
  }
}
