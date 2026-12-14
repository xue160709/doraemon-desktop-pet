import {Vector3, Euler, Quaternion} from 'three'
import {P, smooth,px} from './geometry.mjs'
import {rest, poses} from './poses.js'

export const shoulder=P(160,1030,0)
export const hand=P(337,1070,12)
export const armAxis=hand.clone().sub(shoulder).normalize()
export const elbowFraction=.51
export const shortening=.158
export const targetNames=['ArmLower_L','ArmRaise_L','ArmLower_R','ArmRaise_R',
  'ArmForward_L','ArmBack_L','ArmForward_R','ArmBack_R','ArmFull_L','ArmFull_R']
// Canonical swings in a mirrored, left-shoulder frame.
export const swings=[[-30,-8,-35],[43,15,-34]]
export const orientation=angles=>new Quaternion().setFromEuler(new Euler(...angles.map(v=>v*Math.PI/180)))
export const raised=poses[0][1].UpperArm_R
export const lowered=rest.UpperArm_L
// Pose-space test path. Interpolate rotations, not the 2D contour or the rendered image.
export function armSweep(t){
  const lo=orientation(lowered)
  const hi=orientation([raised[0],-raised[1],-raised[2]])
  const q=lo.slerp(hi,t)
  return [q,new Quaternion(q.x,-q.y,-q.z,q.w)]
}

// Read the swing of the humerus in local space. Twist about the sleeve's axis
// must not open or close the armpit. The shape keys are relative to the bind pose.
const y0=armAxis.y
const hanging=armAxis.clone().applyQuaternion(orientation(lowered))
const low=hanging.y
const high=armAxis.clone().applyQuaternion(orientation([raised[0],-raised[1],-raised[2]])).y
const reach=swings.map(a=>armAxis.clone().applyQuaternion(orientation(a)))
export function shoulderWeights(left,right,foreL,foreR,full=true){
  const result=[],depth=[],support=[]
  for(const [q,s,elbow] of [[left,1,foreL],[right,-1,foreR]]){
    const direction=armAxis.clone()
    direction.x*=s
    const {y,z}=direction.applyQuaternion(q)
    result.push(1-smooth(low,y0,y),smooth(y0,high,y))
    // A straight-down arm and a rearward swing put pressure on distinct
    // areas of the armpit. Fade out each key away from its authored pose.
    const match=i=>1-smooth(.025,.225,Math.abs(y-reach[i].y))
    depth.push(match(0)*smooth(.145,reach[0].z,z),match(1)*smooth(.10,-reach[1].z,-z))
    // Ease the inner arm's extra volume out before the elbow closes into
    // the flank. The other socket keys and the arm length stay independent.
    const turn=elbow?2*Math.acos(Math.min(1,Math.abs(elbow.w))):0
    const swing=Math.hypot(s*direction.x-hanging.x,y-low,z-hanging.z)
    support.push(full?(1-smooth(.06,.52,swing))*(1-smooth(.08,.85,turn)):0)
  }
  return result.concat(depth,support)
}

// Shorten the actual segments when the arm hangs, keeping the palm spherical.
// The corresponding longitudinal compression is part of the lower-arm keys.
export function reachFactor(name,weights){
  if(!/^(Forearm|Hand)_/.test(name))return 1
  return 1-shortening*weights[name.endsWith('_L')?0:2]
}
// At the lowest elevations the round rib cage pushes the upper arm out.
// Apply less lateral clearance when a front/back swing already clears it.
function shoulderSlide(bone,correct=true){
  const side=bone.name.endsWith('_L')?1:-1
  const direction=armAxis.clone()
  direction.x*=side
  direction.applyQuaternion(bone.quaternion)
  const contact=.623-side*direction.x-.13*direction.z**2
  const clearance=correct?79*contact*smooth(0,.055,contact):0
  // A small inward turn of the elbow also closes the palm-to-flank gap.
  // Let the shoulder glide on the ribs before the ball hits the hip.
  const forearm=bone.children.find(child=>child.name.startsWith('Forearm_'))
  let support=0
  if(correct&&forearm){
    const distal=armAxis.clone()
    distal.x*=side
    distal.applyQuaternion(forearm.quaternion).applyQuaternion(bone.quaternion)
    const inward=(direction.x-distal.x)*side
    support=11.5*smooth(0,.16,inward)*(1-smooth(.17,.57,Math.abs(distal.z)))*
      (1-smooth(-.66,-.35,direction.y))
  }
  return [side*(shoulder.x+clearance+support)*px,1.45*support*px]
}
export function shoulderX(bone,correct=true){
  return shoulderSlide(bone,correct)[0]
}
export function setReach(bones,weights,correct=true){
  for(const bone of bones){
    if(bone.name.startsWith('UpperArm_')){
      const [x,z]=shoulderSlide(bone,correct)
      bone.position.x=x;bone.position.z=z
    }
    if(!/^(Forearm|Hand)_/.test(bone.name))continue
    const span=bone.name.startsWith('Forearm')?elbowFraction:1-elbowFraction
    bone.position.copy(hand).sub(shoulder).multiplyScalar(px*span*reachFactor(bone.name,weights))
    if(bone.name.endsWith('_R'))bone.position.x*=-1
  }
}

// Shared by the area-weighted normal reconstruction and the diagnostic viewer.
export function getPosition(mesh,i,out,scratch){
  out.fromBufferAttribute(mesh.geometry.attributes.position,i)
  const targets=mesh.geometry.morphAttributes.position
  if(targets)for(let j=0;j<targets.length;j++){
    const weight=mesh.morphTargetInfluences[j]
    if(weight)out.addScaledVector(scratch.fromBufferAttribute(targets[j],i),weight)
  }
  return out
}
