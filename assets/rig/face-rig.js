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
].map(([label,f])=>[label,{...neutral,...f}])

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
export const eyePoint=(s,x,y)=>P(s*x,y,optical(x,y)+4.1)
const normalAt=(s,x,y)=>new Vector3(
  s*(optical(x-.05,y)-optical(x+.05,y))/.1,
  (optical(x,y+.05)-optical(x,y-.05))/.1,
  1).applyAxisAngle(xAxis,-tilt).normalize()

// Weights are barycentric within each family. A partly open smile, for
// instance, passes through an authored speaking mouth at mid aperture.
export function faceWeights(f,pressure=0){
  const keys={}
  const opening=sat(f.open),round=sat(f.round),smile=sat(.5+.5*f.smile)
  const wide=Math.max(0,2*opening-1)
  const speech=1-wide-Math.max(0,1-2*opening)
  keys.Smile=(1-round)*smile*Math.max(0,1-2*opening)
  keys.Speech=(1-round)*smile*speech
  keys.Frown=(1-round)*(1-smile)*(1-opening)
  keys.Protest=(1-round)*(1-smile)*opening
  keys.Ooh=round*(1-opening)
  keys.Gasp=round*opening
  keys.Nod=(1-round)*smile*wide*sat(pressure/41)
  // All mouth styles interpolate inside the existing lip boundary. Give
  // every family a closed and open shape so sliders remain usable together.
  // The asymmetric slit has a very different tongue contour from the
  // wide-open bind pose. Finish the transition through the speech shape
  // before opening the jaw completely, including during a deep nod.
  const style=sat(Math.abs(f.crook))*(1-round)*(1-.77*opening)*(1-smooth(.72,.95,opening))
  const small=sat(-f.width),large=sat(f.width)
  const flare=large*(1-round)*opening
  for(const key in keys)keys[key]*=(1-small-flare)*(1-style)
  const compact=small*(1-style)
  keys.Petite=compact*(1-round)*(1-opening)*smile
  keys.Flat=compact*(1-round)*(1-opening)*(1-smile)
  keys.Murmur=compact*(1-round)*opening
  keys.Purse=compact*round*(1-opening)
  keys.Ooh+=compact*round*opening
  keys.Beam=flare*smile*(1-style)
  keys.Cry=flare*(1-smile)*(1-style)
  // The far corner of the crying mouth is lower than the laughing mouth
  // when bowing with roll. Pull that shape toward its smaller frown as
  // the collar approaches. No change to the cheeks or head silhouette.
  const tuck=keys.Cry*smooth(0,30,pressure)*.64
  keys.Nod+=keys.Cry*smooth(0,30,pressure)*.72
  keys.Cry-=tuck
  keys.Protest+=tuck
  keys.Wry_L=f.crook>0?style:0
  keys.Wry_R=f.crook<0?style:0
  keys.Blush=sat(f.blush)
  keys.Tears=sat(f.tears)
  for(const side of ['L','R']){
    const brow=Math.max(-1,Math.min(1,f.brow+(side==='L'?1:-1)*f.bias))
    const mood=Math.abs(brow)
    const t=sat(f['blink'+side])
    const style=Math.abs(f.arc)
    const full=Math.max(0,2*t-1)
    const part=2*(t-full)
    keys['Half_'+side]=part*(1-mood)
    keys['Blink_'+side]=full*(1-style)
    keys['Joy_'+side]=full*Math.max(0,f.arc)
    keys['Rest_'+side]=full*Math.max(0,-f.arc)
    const pressure=1-full-(1-part-full)*t
    keys['Glare_'+side]=Math.max(0,brow)*pressure
    keys['Plead_'+side]=Math.max(0,-brow)*pressure
  }
  return keys
}

const drivers=new WeakMap()
export function faceDriver(model){
  if(drivers.has(model))return drivers.get(model)
  const surfaces=[]
  model.traverse(mesh=>{
    if(mesh.isSkinnedMesh&&mesh.name!=='Blue'&&mesh.morphTargetInfluences)
      surfaces.push([mesh.morphTargetInfluences,Object.entries(mesh.morphTargetDictionary).filter(([name])=>!name.startsWith('Surface_'))])
  })
  const apply=solveFace(name=>model.getObjectByName(name),surfaces)
  drivers.set(model,apply)
  return apply
}

// Use identical rig math both in the viewport and while writing a custom
// expression into a clip. The exporter supplies detached bone transforms.
export function solveFace(boneFor,surfaces){
  const controls=faceNames.map(name=>{
    const bone=boneFor(name)
    const {origin,faceKeys={}}=bone.userData
    return {name,bone,rest:new Vector3(...origin),deltas:Object.entries(faceKeys).map(
      ([key,delta])=>[key,new Vector3(...delta)])}
  })
  const eyes=[1,-1].map(s=>({s,bone:boneFor(s===1?'Eye_L':'Eye_R'),n:normalAt(s,eyeX,eyeY)}))
  let current=neutral,pressure=0
  function apply(values){
    const f=current={...neutral,...values},weights=faceWeights(f,pressure)
    for(const {bone,rest,deltas} of controls){
      bone.position.copy(rest)
      for(const [key,delta] of deltas)if(weights[key])bone.position.addScaledVector(delta,weights[key])
      if(bone.name==='TongueRoot'){
        // The curled lip almost closes one side of the bowl. Scale the
        // tongue's travel by the actual mix of lip shapes, not just the
        // aperture slider. This preserves a full stroke on the open smile.
        const room=(1-.78*sat(Math.abs(f.crook))*(1-smooth(.72,.95,f.open)))*
          (1-.66*sat(-f.width))*(f.tongue<0?.67:.92)
        const t=f.tongue*px*room*smooth(.05,.58,f.open)*(1-.7*f.round)*(.26+.74*smooth(-.85,.55,f.smile))
        bone.position.y+=t*9;bone.position.z+=t*5
      }
    }
    for(const {s,bone,n} of eyes){
      const blink=f[s===1?'blinkL':'blinkR']
      // The two inner corners narrow towards the lower lid. Limit only
      // diagonal travel there, then retract the dome under a closing lid.
      // Scale about the optical centre. Large irises have a shorter safe
      // excursion at the nose; retract the whole dome under a closing lid.
      const size=1+(f.iris>0?.34:.47)*f.iris*(1-smooth(.61,.98,blink))
      bone.scale.setScalar(size)
      const diagonal=(1-.12*Math.max(0,-s*f.lookX)*Math.max(0,-f.lookY))*
        (1-Math.max(0,size-1)*Math.max(0,-s*f.lookX)*.82)
      const x=eyeX+15.2*f.lookX*s*diagonal,y=eyeY-17*f.lookY*diagonal
      const move=eyePoint(s,x,y).sub(eyePoint(s,eyeX,eyeY))
      move.z-=3.25*smooth(.54,.97,blink)+Math.max(0,1-size)*4.15
      move.applyAxisAngle(xAxis,-tilt)
      bone.position.addScaledVector(move,px)
      bone.quaternion.setFromUnitVectors(n,normalAt(s,x,y))
    }
    for(const [influences,channels] of surfaces)
      for(const [key,index] of channels)influences[index]=weights[key]??0
  }
  apply.refresh=value=>{pressure=value;apply(current)}
  return apply
}
