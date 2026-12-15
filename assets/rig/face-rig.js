import {Quaternion,Vector3} from 'three'
import {P,px,tilt,smooth,sat} from './geometry.mjs'

export const faceNames=['Eye_L','Eye_R','LidUpper_L','LidUpper_R','LidLower_L','LidLower_R',
  'UpperLip','Jaw','Corner_L','Corner_R','TongueRoot']
export const faceLabels=['左眼','右眼','左上眼皮','右上眼皮','左下眼皮','右下眼皮',
  '上唇','下颌','左嘴角','右嘴角','舌头']
export const neutral={lookX:0,lookY:0,iris:0,blinkL:0,blinkR:0,brow:0,bias:0,arc:0,
  open:1,smile:1,round:0,tongue:0,width:0,crook:0,blush:0,tears:0}
export const expressionGroups=['常用','神态','俏皮','情绪']
export const expressions=[
  ['开怀',{}],
  ['微笑',{open:0,smile:1,lookY:.09}],
  ['眯眼笑',{open:.28,width:-.32,blinkL:1,blinkR:1,arc:1}],
  ['眨眼',{open:.5,blinkL:1,arc:1,lookX:-.24}],
  ['惊讶',{round:1,lookY:.31}],
  ['生气',{open:.58,smile:-1,brow:1,lookY:-.32}],
  ['委屈',{open:0,smile:-1,brow:-.89,lookY:-.39}],
  ['困倦',{open:0,smile:-.1,blinkL:.7,blinkR:.7,arc:-1,lookY:-.6}],
  ['好奇',{round:.94,open:.23,lookX:.9,lookY:.49,brow:-.21}],
  ['偷笑',{open:.32,lookX:-.85,lookY:.15,blinkL:.18,blinkR:.18,arc:.8}],
  ['打盹',{open:.22,round:1,width:-.37,blinkL:1,blinkR:1,arc:-1}],
  ['撇嘴',{open:0,smile:-.78,lookX:.72,lookY:.32,brow:.32}],
  ['期待',{open:.42,width:-.72,lookY:.85,iris:.91,blush:.32}],
  ['发呆',{open:.22,round:1,width:-.86,iris:-.83,lookY:-.1}],
  ['警觉',{open:0,width:-.79,smile:-1,brow:.88,lookX:-.75,iris:-.52}],
  ['疑惑',{open:.08,round:.6,width:-.46,lookX:.56,lookY:.49,bias:.94,blinkL:.37}],
  ['得意',{open:0,crook:1,blinkL:.54,blinkR:.46,lookX:.54,lookY:.36,brow:.28}],
  ['害羞',{open:0,width:-1,lookX:-.66,lookY:-.83,blush:1,iris:.34}],
  ['飞吻',{open:.03,round:1,width:-1,blinkR:1,arc:1,lookX:.39,blush:.83,iris:.35}],
  ['坏笑',{open:.42,crook:-.91,brow:.78,lookX:-.7,lookY:-.36,tongue:.48}],
  ['偷瞄',{open:0,crook:-.63,arc:-.35,blinkL:1,blinkR:.59,lookX:1,lookY:-.17,iris:-.24}],
  ['陶醉',{open:0,width:-.62,blinkL:1,blinkR:1,arc:1,blush:.76}],
  ['吹哨',{open:.08,round:1,width:-.4,lookX:-.94,lookY:.84,blinkR:.37,blinkL:.32,iris:-.25}],
  ['灿笑',{open:1,width:1,arc:1,blinkL:1,blinkR:1,blush:.55,lookY:.44}],
  ['惊恐',{open:.93,round:.63,smile:-1,width:.43,iris:-1,brow:-.56,lookY:.06}],
  ['大哭',{open:1,smile:-1,width:1,arc:-1,blinkL:1,blinkR:1,tears:1}],
  ['气鼓鼓',{open:0,smile:-1,width:-1,brow:1,lookY:-.24,blush:.94}],
  ['担忧',{open:.53,smile:-1,brow:-1,lookX:-.62,lookY:-.48,iris:.67}],
  ['嫌弃',{open:0,smile:-1,crook:.51,blinkR:.24,blinkL:.68,bias:-.86,lookX:.83,lookY:.29}],
  ['无语',{open:0,smile:-.97,width:-.79,blinkL:.53,blinkR:.53,lookX:-.15,lookY:-.2,iris:-.42}],
  ['感动',{open:.4,width:-.18,iris:.98,tears:.67,blush:.57,brow:-.67,lookY:.32}],
  ['安心',{open:0,smile:.52,width:-.23,blinkL:1,blinkR:1,arc:-.5,blush:.22}]
].map(([label,f])=>[label,Object.freeze({...neutral,...f})])

export const xAxis=new Vector3(1,0,0)
const origin=P(0,746,0)
export const headPoint=p=>p.clone().sub(origin).applyAxisAngle(xAxis,-tilt).add(origin)
export const eyeX=33.6,eyeY=592.2
// Same front hemisphere and very shallow cap as the sculpted eye whites.
// Evaluate it in drawing space so gaze can follow a curved, tilted surface.
export function optical(x,y){
  const v=(746-y)/267,h=Math.max(0,1-(x/275.5)**2-v*v)
  return 265*Math.sqrt(h)+82*Math.max(0,v)**4*h+7.7-.00137*(x-62)**2-.00134*(y-590)**2
}
const cosTilt=Math.cos(-tilt), sinTilt=Math.sin(-tilt)
export const eyePoint=(s,x,y)=>P(s*x,y,optical(x,y)+4.1)
function normalAtInto(s,x,y,out){
  const nx=s*(optical(x-.05,y)-optical(x+.05,y))*10
  const ny=(optical(x,y+.05)-optical(x,y-.05))*10
  // Rotate around X axis by -tilt, then normalize
  out.set(nx, ny*cosTilt - sinTilt, ny*sinTilt + cosTilt).normalize()
  return out
}

export function faceWeights(f,pressure=0,keys={}){
  const opening=sat(f.open), round=sat(f.round), smile=sat(.5+.5*f.smile)
  const wide=Math.max(0,2*opening-1), speech=1-wide-Math.max(0,1-2*opening)
  const style=sat(Math.abs(f.crook))*(1-round)*(1-.77*opening)*(1-smooth(.72,.95,opening))
  const small=sat(-f.width), flare=sat(f.width)*(1-round)*opening
  const scale=(1-small-flare)*(1-style), compact=small*(1-style), nodScale=smooth(0,30,pressure)
  keys.Smile=(1-round)*smile*Math.max(0,1-2*opening)*scale
  keys.Speech=(1-round)*smile*speech*scale
  keys.Frown=(1-round)*(1-smile)*(1-opening)*scale
  keys.Protest=(1-round)*(1-smile)*opening*scale
  keys.Ooh=round*(1-opening)*scale+compact*round*opening
  keys.Gasp=round*opening*scale
  keys.Nod=(1-round)*smile*wide*sat(pressure/41)*scale
  keys.Petite=compact*(1-round)*(1-opening)*smile
  keys.Flat=compact*(1-round)*(1-opening)*(1-smile)
  keys.Murmur=compact*(1-round)*opening
  keys.Purse=compact*round*(1-opening)
  keys.Beam=flare*smile*(1-style)
  const cry=flare*(1-smile)*(1-style), tuck=cry*nodScale*.64
  keys.Nod+=cry*nodScale*.72; keys.Cry=cry-tuck; keys.Protest+=tuck
  keys.Wry_L=f.crook>0?style:0; keys.Wry_R=f.crook<0?style:0
  keys.Blush=sat(f.blush); keys.Tears=sat(f.tears)
  const arcPos=Math.max(0,f.arc), arcNeg=Math.max(0,-f.arc), arcAbs=Math.abs(f.arc)
  for(let s=0;s<2;s++){
    const L=s===0, brow=Math.max(-1,Math.min(1,f.brow+(L?f.bias:-f.bias))), mood=Math.abs(brow)
    const t=sat(L?f.blinkL:f.blinkR), full=Math.max(0,2*t-1), part=2*(t-full), p=1-full-(1-part-full)*t
    const half=part*(1-mood), blink=full*(1-arcAbs), joy=full*arcPos, rest=full*arcNeg
    const glare=Math.max(0,brow)*p, plead=Math.max(0,-brow)*p
    if(L){
      keys.Half_L=half; keys.Blink_L=blink; keys.Joy_L=joy; keys.Rest_L=rest
      keys.Glare_L=glare; keys.Plead_L=plead
    } else {
      keys.Half_R=half; keys.Blink_R=blink; keys.Joy_R=joy; keys.Rest_R=rest
      keys.Glare_R=glare; keys.Plead_R=plead
    }
  }
  return keys
}

const drivers=new WeakMap(), PARAM_KEYS=Object.keys(neutral)
export function faceDriver(model){
  if(drivers.has(model))return drivers.get(model)
  const surfaces=[]
  model.traverse(m=>{
    if(m.isSkinnedMesh&&m.name!=='Blue'&&m.morphTargetInfluences)
      surfaces.push([m.morphTargetInfluences,Object.entries(m.morphTargetDictionary).filter(([n])=>!n.startsWith('Surface_'))])
  })
  const apply=solveFace(n=>model.getObjectByName(n),surfaces)
  drivers.set(model,apply)
  return apply
}

export function solveFace(boneFor,surfaces){
  const controls=faceNames.map(name=>{
    const bone=boneFor(name), {origin,faceKeys={}}=bone.userData
    return {isTongue:name==='TongueRoot',bone,rest:new Vector3(...origin),cached:new Vector3(...origin),
      deltas:Object.entries(faceKeys).map(([k,d])=>[k,new Vector3(...d)])}
  })
  const eyeZ0=optical(eyeX,eyeY)
  const eyes=[1,-1].map((s,i)=>({
    ...controls[i],s,n:normalAtInto(s,eyeX,eyeY,new Vector3()),scale:1,rotation:new Quaternion()
  }))
  const flatSurfaces=surfaces.map(([influences,ch])=>({
    influences,keys:ch.map(([k])=>k),indices:Int32Array.from(ch,([,i])=>i),cached:new Float64Array(ch.length)
  }))
  const f={...neutral}, weights={}, tmpNorm=new Vector3()
  let pressure=0, ready=false, lastFrozen
  function solve(){
    faceWeights(f,pressure,weights)
    for(let i=0;i<controls.length;i++){
      const {rest,cached,deltas,isTongue}=controls[i]
      cached.copy(rest)
      for(let j=0;j<deltas.length;j++){const w=weights[deltas[j][0]];if(w)cached.addScaledVector(deltas[j][1],w)}
      if(isTongue && f.tongue!==0){
        const room=(1-.78*sat(Math.abs(f.crook))*(1-smooth(.72,.95,f.open)))*(1-.66*sat(-f.width))*(f.tongue<0?.67:.92)
        const t=f.tongue*px*room*smooth(.05,.58,f.open)*(1-.7*f.round)*(.26+.74*smooth(-.85,.55,f.smile))
        cached.y+=t*9; cached.z+=t*5
      }
    }
    for(let i=0;i<2;i++){
      const e=eyes[i], s=e.s, blink=s===1?f.blinkL:f.blinkR
      // Retract the dome under a closing eyelid and limit travel near the nose.
      const size=1+(f.iris>0?.34:.47)*f.iris*(1-smooth(.61,.98,blink))
      const diag=(1-.12*Math.max(0,-s*f.lookX)*Math.max(0,-f.lookY))*(1-Math.max(0,size-1)*Math.max(0,-s*f.lookX)*.82)
      const x=eyeX+15.2*f.lookX*s*diag, y=eyeY-17*f.lookY*diag
      const my=eyeY-y, mz=optical(x,y)-eyeZ0-3.25*smooth(.54,.97,blink)-Math.max(0,1-size)*4.15
      e.cached.x+=s*(x-eyeX)*px
      e.cached.y+=(my*cosTilt-mz*sinTilt)*px
      e.cached.z+=(my*sinTilt+mz*cosTilt)*px
      e.scale=size
      e.rotation.setFromUnitVectors(e.n,normalAtInto(s,x,y,tmpNorm))
    }
    for(let i=0;i<flatSurfaces.length;i++){
      const {keys,cached}=flatSurfaces[i]
      for(let j=0;j<keys.length;j++) cached[j]=weights[keys[j]]??0
    }
  }
  const lipBones=controls.filter(c=>['UpperLip','Jaw','Corner_L','Corner_R','TongueRoot'].includes(c.bone.name))
  const lipKeys=new Set(['Smile','Speech','Frown','Protest','Ooh','Gasp','Nod','Petite','Flat','Murmur','Purse','Beam','Cry','Wry_L','Wry_R'])
  const lipSurfaces=surfaces.map(([dst,channels])=>[dst,channels.filter(([k])=>lipKeys.has(k))])
  function apply(values=neutral,nextPressure=pressure,mouthOnly=false){
    let dirty=!ready || nextPressure!==pressure
    if(values!==lastFrozen){
      for(let i=0;i<PARAM_KEYS.length;i++){
        const k=PARAM_KEYS[i], value=values?.[k]??neutral[k]
        if(f[k]!==value){f[k]=value; dirty=true}
      }
      lastFrozen=Object.isFrozen(values)?values:undefined
    }
    if(dirty){pressure=nextPressure; solve(); ready=true}
    if(mouthOnly){
      for(const c of lipBones)c.bone.position.copy(c.cached)
      for(const [dst,channels] of lipSurfaces)for(const [k,i] of channels)dst[i]=weights[k]
      return
    }
    // A clip samples the same bones each frame. Always reapply a pinned
    // expression, even when its parameters and collar pressure are unchanged.
    for(let i=0;i<controls.length;i++) controls[i].bone.position.copy(controls[i].cached)
    for(let i=0;i<2;i++){
      const e=eyes[i]
      e.bone.scale.setScalar(e.scale)
      e.bone.quaternion.copy(e.rotation)
    }
    for(let i=0;i<flatSurfaces.length;i++){
      const {influences,indices,cached}=flatSurfaces[i]
      for(let j=0;j<indices.length;j++) influences[indices[j]]=cached[j]
    }
  }
  // Smooth the actual displayed pose, including handoffs to and from the
  // authored clip. Keep this history separate from the expression cache.
  const positions=lipBones.map(c=>c.rest.clone())
  const shapes=lipSurfaces.map(([,keys])=>new Float32Array(keys.length))
  apply.smoothMouth=alpha=>{
    lipBones.forEach(({bone},i)=>bone.position.copy(positions[i].lerp(bone.position,alpha)))
    lipSurfaces.forEach(([dst,keys],i)=>{
      const prev=shapes[i]
      for(let j=0;j<keys.length;j++){
        const index=keys[j][1]
        prev[j]+=(dst[index]-prev[j])*alpha
        dst[index]=prev[j]
      }
    })
  }
  apply.mouth=(values,pressure)=>apply(values,pressure,true)
  apply.refresh=value=>apply(f,value)
  return apply
}
