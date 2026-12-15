const clamp=x=>Math.max(0,Math.min(1,x))
export function musicMouth(read) {
  let player='', generation=0, pending=false, next=0, stamp=0, heard=false
  let peak, average, prior, accent, mouth
  function select(name) {
    if(name===player) return
    player=name
    generation++
    mouth=null
    pending=false
    heard=false
    next=stamp=average=prior=accent=0
    peak=.015
    if(!name) read('').catch(()=>{})
  }
  function receive(bands,now) {
    if(!bands || bands.length!==3 || !bands.every(x=>Number.isFinite(x)&&x>=0&&x<=65535)){
      // Keep the last valid pose across brief gaps in native reads.
      return
    }
    const [lo,mid,hi]=bands
    const level=Math.hypot(lo,mid,hi)/65535
    const dt=stamp?Math.min(.12,(now-stamp)/1000):.033
    stamp=now
    // Adapt to the player volume, with a fixed noise floor. Some protected
    // streams deliver only zeros. Leave those on the authored performance.
    peak=Math.max(.004,level,peak*Math.exp(-dt*.55))
    const raw=level/peak
    const energy=prior+(raw-prior)*(1-Math.exp(-dt/.05))
    const gate=clamp((level-.0003)*2500)*clamp((energy-.02)*10)
    if(gate>0) heard=true
    if(!heard){mouth=null;return}
    const blend=t=>1-Math.exp(-dt/t)
    average+=(energy-average)*blend(.32)
    accent=Math.max(accent*Math.exp(-dt/.085),clamp(2*(energy-prior)))
    prior=energy
    const sum=lo+mid+hi+1
    // A sustained peak settles at .62. Expand the useful range before
    // smoothing so soft valleys can close the lips and accents can fully open.
    const drive=.62*energy+.21*accent+.44*(energy-average)
    const u=clamp((drive-.28)/.39)
    const open=gate*u*u*(3-2*u)
    const round=gate*clamp(2*lo/sum-.36)
    const width=gate*clamp(3*hi/sum)*.58-.29*round
    mouth??={open:0,round:0,width:0,tongue:0,smile:.97}
    const delta=(open-mouth.open)*blend(open>mouth.open?.043:.058)
    const limit=Math.min(.27,dt*7.5)
    mouth.open+=Math.max(-limit,Math.min(limit,delta))
    if(open===0 && mouth.open<.024) mouth.open=0
    // The round Ooh shape leaves a hole even at zero jaw opening.
    const lip=clamp(mouth.open/.24)
    mouth.round+=(round*lip-mouth.round)*blend(.09)
    mouth.width+=(width*lip-mouth.width)*blend(.09)
    mouth.round=Math.min(mouth.round,lip)
    mouth.width=Math.max(-.29*lip,Math.min(.58*lip,mouth.width))
    mouth.tongue=Math.min(.58*lip,mouth.tongue+(mouth.open*(.22+.36*mid/sum)-mouth.tongue)*blend(.063))
  }
  function sample(name,now) {
    select(name||'')
    if(player && !pending && now>=next){
      const token=generation
      pending=true;next=now+30
      read(player).catch(()=>null).then(bands=>{
        if(token!==generation)return
        pending=false
        receive(bands,now)
      })
    }
    return now-stamp<300?mouth:null
  }
  return {sample,stop:()=>select('')}
}
