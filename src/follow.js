import {frameBudget} from './cadence.js'
import {mousePlayer} from './mouse.js'

// Window mutations are ordered by windowCommands, including alarm resizes.
// Samples only update the session that requested them.
export function followController({moves,native,shrink,stopped,paint,now=()=>performance.now()}) {
  let current=null
  function stop(home=false) {
    const run=current
    if(!run)return
    current=null
    run.shrink?.cancel()
    stopped(home?run.scale:1)
    return native('mouse_mode',{enabled:false}).catch(console.warn)
  }
  function failed(run,error) {
    if(current!==run)return
    console.warn(error)
    stop()
  }
  async function start(source,scale,before) {
    if(current)return
    const run=current={player:mousePlayer(moves),source,scale,angle:0,
      poll:frameBudget(),draw:frameBudget(),busy:true,lastPaint:now()}
    try {
      if(before)await before()
      if(current!==run)return
      if(scale<1) {
        await native('hit_test',{ignore:true})
        if(current!==run)return
        run.shrink=shrink(scale)
        await run.shrink.finished
        if(current!==run)return
      }
      await native('mouse_mode',{enabled:true,source})
      if(current!==run)return
      run.shrink?.cancel()
      run.busy=false
    } catch(error) {failed(run,error)}
  }
  async function sample(run) {
    run.busy=true
    try {
      const data=await native('mouse_step')
      if(current!==run)return
      if(data.motion?.done)stop(true)
      else run.player.sample(data,now())
    } catch(error) {failed(run,error)}
    finally {run.busy=false}
  }
  function frame(stamp,reduce) {
    const run=current
    if(!run)return
    // Keep reading buttons during rest. A slow draw clock must not turn
    // short clicks into missed input or make a flick feel delayed.
    if(!run.busy && run.poll(stamp,60))sample(run)
    if(run.shrink?.playState==='running')return
    const pose=run.player.pose(stamp)
    const fps=pose.mode==='idle' || pose.mode==='sleep'
      ? reduce?6:pose.mode==='sleep'?8:14
      : reduce?30:60
    if(!run.draw(stamp,fps,pose.serial!==run.serial))return
    run.serial=pose.serial
    const dt=Math.max(0,Math.min(.12,(stamp-run.lastPaint)/1000))
    run.lastPaint=stamp
    run.angle+=29.85*dt*Math.min(1,(pose.mouseFlight?.flight??1)*1.8)
    paint(pose,dt,run.angle)
  }
  return {start,stop,frame,get active(){return !!current},get automatic(){return !!current && current.source!=='manual'}}
}
