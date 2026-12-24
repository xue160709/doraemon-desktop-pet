import {Euler,Quaternion,Vector3} from 'three'
import {smooth,px} from '../../geometry.mjs'
import {neckLift} from '../../normals.js'
import {track,speech,mirrored} from '../../tracks.js'

export const zero=[0,0,0]
export const at=(t,...keys)=>track(t,keys)
export const wave=(t,...keys)=>speech(t,keys)
export const span=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t))
export const blend=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k)
const deg=Math.PI/180
export const q=angles=>new Quaternion().setFromEuler(new Euler(...angles.map(v=>v*deg)))
const xyz=quat=>new Euler().setFromQuaternion(quat).toArray().slice(0,3).map(v=>v/deg)
const axis=new Vector3(177,-40,12).normalize()

export function headSpace(head,point){
  const rot=q(head),lift=neckLift(rot)
  return new Vector3(...point).applyQuaternion(rot).add(new Vector3(0,(337+lift*.46)*px,lift*.23*px)).toArray()
}
export const result=(body,face,grip={})=>({body,face,grip,lift:0})

// End targets use the same Spine-space, spherical mitten rig as the
// story clips. Align the cuff with the reach instead of bending the hand.
export function reachArm(side,upper,direction,rest,amount,point,lock,share){
  const mirror=side==='L'?a=>a:mirrored
  const u=blend(rest,upper,amount)
  const dest=new Vector3(...direction).normalize().applyQuaternion(q(upper).invert())
  const forearm=new Quaternion().setFromUnitVectors(axis,dest)
  const f=xyz(new Quaternion().slerp(forearm,amount))
  return {body:{['UpperArm_'+side]:mirror(u),['Forearm_'+side]:mirror(f)},
    grip:lock>0?{[side]:{point,amount:lock,share}}:{}}
}

// Foot pitch and roll compensate the hip and calf. The bake pass moves
// the root in XZ to keep the supporting foot planted through each step.
export function stance(lift,forward=0,press=0,heel=0,sideways=0){
  const roll=5*lift,body={Hips:[0,0,roll]},load=12*press
  for(const [side,sign] of [['L',1],['R',-1]]){
    const swing=Math.max(0,sign*lift)
    const tilt=-6*press-forward*swing
    const bend=load+21*swing
    const lateral=sign*sideways*swing+5.6*lift-roll
    const upper=body['Thigh_'+side]=[tilt,0,lateral]
    const lower=body['Shin_'+side]=[bend,0,0]
    const calf=q(body.Hips).multiply(q(upper)).multiply(q(lower))
    body['Foot_'+side]=xyz(calf.invert().multiply(q([heel*swing,0,0])))
  }
  return body
}
export function step(t,a,b,side){
  return t<=a||t>=b?0:side*Math.sin((t-a)/(b-a)*Math.PI)**2
}

// An actual backward step, followed by a smaller, tentative return. The
// forward/rear distances are specified at the soles, not by scaling the pet.
export function retreat(t){
  const steps=[[.56,.91,1],[.91,1.24,-1],[3.34,3.73,-1],[3.73,4.16,1]]
  const lift=steps.reduce((sum,args)=>sum+step(t,...args),0)
  const r=-.095*span(t,.94,1.21,3.37,3.7)
  const l=-.095*span(t,.59,.88,3.76,4.13)
  const dip=span(t,.57,1.36,3.13,3.92)
  const body=stance(lift,0,1.8*dip,2.2,3)
  for(const [id,s] of [['L',1],['R',-1]]){
    const bent=body['Shin_'+id]
    const hip=body['Thigh_'+id]
    hip[0]=-Math.asin(s*(l-r)/.25712)/deg-.46*bent[0]
    const limb=q(body.Hips).multiply(q(hip)).multiply(q(bent))
    body['Foot_'+id]=xyz(limb.invert().multiply(q([Math.max(0,s*lift)*2.2,0,0])))
  }
  return body
}
