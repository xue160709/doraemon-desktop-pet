// Gestures never advance a chapter, award a story gift or change a preference.
// The ordinary pointer can invite a walk. Native cursor effects are optional.
const prizes=['snack','copter','lens','grow','shrink','pencil','empty']
export function handPlay(send,{automatic=false,random=()=>Math.random()}={}) {
  let enabled=false, beat=null, zone='', entered=0, fired=false, cooldown=0
  let contact=null, anchor=null, direction=0, turns=[], lastTurn=0, lastPrize=null
  let grip=null, lastSample=-Infinity, blocked=false, nextInvitation=45000
  function start(type,now,length,kind,side='R',prize){
    beat={type,start:now,end:now+length,side,prize}
    if(enabled && kind)send(kind,prize)
  }
  function cancel(){
    beat=grip=contact=null;zone='';turns.length=0;anchor=null;direction=0;fired=false
  }
  function enable(on,now,free){
    enabled=on;cancel();cooldown=lastTurn=0
    if(on && free)start('give',now,1400,1)
  }
  function drawPrize(){
    const choices=prizes.filter(p=>p!==lastPrize)
    lastPrize=lastPrize?choices[Math.floor(random()*choices.length)]:'snack'
    return lastPrize
  }
  function invite(now){
    if(!automatic || beat || blocked || zone || now<nextInvitation || now<cooldown)return
    nextInvitation=now+180000+random()*120000
    start('invite',now,3400,0)
  }
  function depart(){
    cancel()
    // A return to the original window must not count as another approach.
    blocked=true
  }
  function move(x,y,now,area,free,height=288){
    if(!enabled && !automatic)return
    if(!free){cancel();return}
    if(blocked){if(!area)blocked=false;return}
    const gap=now-lastSample
    lastSample=now
    if(automatic && gap>250 && !grip){
      // A suspended renderer cannot prove a dwell across the missing samples.
      zone='';entered=now
    }
    // Lock to the original contact, not the hand bone bouncing on a high five.
    if(grip){
      const d=Math.hypot(x-grip.x,y-grip.y)
      if(gap>250 || now-entered>2600){
        if(grip.ready)beat=null
        grip=null
      }
      else if(grip.ready){
        if(d>=Math.max(24,height*.105) && area!==grip.side){
          depart()
          return 'hand'
        }
        return
      }else if(d<=Math.max(10,height*.042) && (!area || area===grip.side)){
        if(now-entered>=400){
          grip.ready=true
          start('hold',now,2200,1,grip.side)
        }
        return
      }else grip=null
    }
    if(contact && Math.hypot(x-contact.x,y-contact.y)>16)contact=null
    if(area!==zone){zone=area;entered=now;fired=false}
    if(enabled){
      if(anchor===null)anchor=x
      const dx=x-anchor
      if(Math.abs(dx)>=28){
        const next=Math.sign(dx)
        if(direction && direction!==next && now-lastTurn>45){
          turns=turns.filter(t=>now-t<1000)
          turns.push(now);lastTurn=now
          if(turns.length===3 && now>=cooldown)start('watch',now,600,0)
          if(turns.length>=6 && now>=cooldown){
            start('dizzy',now,2700,5);cooldown=now+4500;turns=[]
          }
        }
        anchor=x;direction=next
      }
    }
    if(contact || now<cooldown || fired || (beat && now<beat.end && beat.type!=='invite' && beat.type!=='give'))return
    if(area==='pocket' && now-entered>=260){
      start('pocket',now,1910,4,'R',drawPrize());contact={x,y};fired=true;cooldown=now+2100
    }else if((area==='L'||area==='R') && now-entered>=95){
      start('slap',now,620,3,area);contact={x,y};fired=true;cooldown=now+1250
      if(automatic)grip={x,y,side:area,ready:false}
    }
  }
  function frame(now,free){
    if(!free){cancel();return null}
    // The rotor can reach the head between two paints. Deliver takeoff once
    // even if a slow frame skipped the end of the reveal. Never replay it
    // on wake after a long suspension or after an interruption.
    if(beat?.prize==='copter' && now>=beat.start+1570 && now<beat.end+1500){
      const launch={...beat,launch:true,t:(now-beat.start)/1000,u:1}
      beat=null
      return launch
    }
    if(!beat || now>=beat.end){beat=null;return null}
    // A pointer callback can run after this refresh's rAF timestamp.
    const elapsed=Math.max(0,now-beat.start)
    return {...beat,t:elapsed/1000,u:elapsed/(beat.end-beat.start)}
  }
  return {enable,move,frame,depart,invite,active:()=>enabled,cancel}
}
