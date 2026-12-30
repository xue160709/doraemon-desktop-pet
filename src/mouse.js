// Select existing library takes without changing the theatre's playhead.
export function mousePlayer(moves) {
  let motion, prev, lastMove=0, speed=0, direction=1, turns=[], flying=0, running=0
  let down=0, lastClick=-Infinity, reaction='', until=0, current='', since=0
  const byId=new Map(moves.map((row,index)=>[row.id,{...row,index}]))
  function sample({point,buttons,motion:step},now) {
    motion=step
    const react=(id,ms)=>{reaction=id;until=now+ms}
    if(!prev || now-prev.time>500){
      prev={...point,time:now,buttons:0}
      speed=0; lastMove=now; turns=[]
    }
    const dx=point.x-prev.x, dy=point.y-prev.y
    const distance=Math.hypot(dx,dy), dt=Math.max(8,now-prev.time)
    const pressed=buttons & ~prev.buttons
    if(pressed){
      down=now
      react(pressed&4?'Cheer':pressed&2?'Curious':now-lastClick<340?'Jump':'Nod',550)
      if(pressed&1)lastClick=now
    } else if(!buttons && prev.buttons && now-down>260)react('Relief',520)
    if(distance>1){
      if(now-lastMove>14000&&!buttons)react('Startle',650)
      lastMove=now
      if(Math.abs(dx)>5){
        if(direction!==Math.sign(dx)&&Math.abs(dx)>12){
          turns=turns.filter(at=>now-at<940)
          turns.push(now)
          if(turns.length>=5&&!buttons){react('Spin',1150);turns=[]}
        }
        direction=Math.sign(dx)
      }
    }
    // A recorded pointer-only rehearsal has no native window. In the app
    // the window velocity and rotor progress always own the pose.
    if(motion){
      speed=motion.speed*108
      if(motion.flight>0){
        flying=now
        until=0
      }
    }else{
      speed=speed*.48+.52*distance*1000/dt
      if(speed>1250&&!buttons)flying=now+470
    }
    if(speed>410 && !motion?.flight)running=now+140
    prev={...point,time:now,buttons}
  }
  function pose(now){
    const idle=now-lastMove
    const airborne=motion?.flight>0
    // Until the first native sample, page uptime says nothing about this trip.
    const id=!prev?'idle':airborne?(motion.landing?'FlyIn':'FlyOut'):prev.buttons&&now-down>260?'drag':now<until?reaction:
      now<flying?'FlyOut':now<running?'Run':(idle<110||motion)&&speed>25?'March':
      now<Math.max(flying,running)+480?'Balance':
      idle>18000?'sleep':idle>13500?'Doze':idle>9500?'Yawn':idle>4800?'LookAround':'idle'
    if(id!==current){since=now;current=id}
    const row=byId.get(id),fly=id==='FlyOut'||id==='FlyIn',age=Math.max(0,(now-since)/1000)
    const short=['Nod','Curious','Jump','Relief','Cheer','Startle','Balance','Spin'].includes(id)
    const elapsed=airborne?(motion.landing?2.2-.87*motion.flight:.87*motion.flight):fly?.78+Math.min(.18,age*.6):short?Math.min(.99,age/(id==='Spin'?1.15:.58))*row.duration:
      row?(age*(id==='Run'?1.45:1))%row.duration:0
    return {serial:'mouse-'+id,mode:row||fly?'playing':id,scene:fly?id:null,
      index:row?.index??0,elapsed,face:-1,storyFace:-1,idleFace:-1,
      mouseFlight:airborne?motion:null,returning:!!motion?.returning,
      mouseYaw:fly || id==='March'||id==='Run'?-(motion?.direction??direction)*48:0}
  }
  return {sample,pose}
}
