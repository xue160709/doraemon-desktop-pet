import {Euler,Quaternion,Vector3} from 'three'
import {arms,track,speech,tau} from '../tracks.js'
import {smooth} from '../geometry.mjs'
import {faceAt,idle} from './faces.js'

const zero=[0,0,0]
const {sin,cos,PI}=Math
const deg=PI/180
const q=angles=>new Quaternion().setFromEuler(new Euler(...angles.map(v=>v*deg)))
const angles=q=>new Euler().setFromQuaternion(q).toArray().slice(0,3).map(v=>v/deg)
const finish=(body,face,extra)=>({body,face,lift:0,...extra})

// Sign is screen-space. Positive head roll sends the crown to the left.
// The eyes lead the turn and reopen before another stroke can start.
export function nuzzle(t,sign){
  const [pitch,yaw,lean]=track(t,[[0,0,0,0],[.23,-2,4,1],[.64,-8,12,9.5],[.91,-9,11,10],
    [1.27,-5,7,6.2],[1.56,-8,10,8.4],[1.82,-7,10,8],[2.18,-1,3,2],[2.4,0,0,0]])
  const sway=lean/10,tail=sin(t*tau/2.4)**2
  return finish({
    Head:[pitch,sign*yaw,-sign*lean],Spine:[-.85*sway,1.4*sign*sway,-sign*sway],
    Bell:[sway,0,2*sign*sway],Tail:[-2*tail,sign*13*tail,0],
    ...arms([-3*sway,-5-6*sway,-36+5*sway],[0,-6*sway,1.5*sway])
  },faceAt(t,[[0,idle],[.24,'专心听',{lookX:sign*.72,lookY:.74}],[.48,'专心听',{lookX:sign*.56,lookY:.86,open:.12,blush:.13}],
    [.69,'舒服'],[.98,'舒服',{open:.29}],[1.29,'舒服',{open:.1,blush:.37}],[1.64,'舒服',{open:.26}],
    [1.78,'舒服'],[2.02,'专心听',{lookX:sign*.4,lookY:.39,blush:.23,smile:.89}],[2.4,idle]]))
}

export function quiet(t){
  const breath=sin(t*tau/4),settle=1-cos(t*tau/6)
  const [pitch,yaw,roll]=track(t,[[0,1.4,-5,.4],[1.6,2,-6,.7],[3.6,3.4,-11,1.8],[4.33,2.8,-11,1.8],
    [4.96,-2,1,-2],[5.83,-1.7,.3,-2.1],[6.19,2.9,0,-.8],[6.54,0,.4,-.8],
    [8.21,.4,4,-1],[9.35,1.8,5,-.5],[10.08,1.7,-4,.4],[11.3,1.4,-5,.4],[12,1.4,-5,.4]])
  return finish({Head:[pitch+.68*breath,yaw,roll],Spine:[.5+.66*breath,.12*yaw,.28*roll],
    Bell:[-.75*breath,0,.6*settle],Tail:[-1.8*breath,5*sin(t*tau/6),0],
    ...arms([-1.4*breath,-7-1.4*settle,-39+1.5*breath],[0,-2.5-.9*breath,0])},
    faceAt(t,[[0,'专心听',{lookX:-.29,lookY:-.06}],[2.59,'专心听',{lookX:-.33,lookY:-.09}],
      [2.87,'专心听',{lookX:-.66,lookY:-.27}],[4.04,'专心听',{lookX:-.56,lookY:-.17}],
      [4.32,'专心听',{lookX:.2,lookY:.18}],[4.95,'专心听'],[5.96,'专心听',{smile:.76,blush:.12}],
      [6.55,'专心听',{smile:.86,blush:.14}],[7.5,'专心听'],[7.86,'专心听',{lookX:.25,lookY:.08}],
      [9.36,'专心听',{lookX:.28,lookY:-.1}],[9.86,'专心听',{lookX:-.29,lookY:-.06}],[12,'专心听',{lookX:-.29,lookY:-.06}]],
      [2.13,.117],[6.18,.125],[9.73,.111]))
}

// The whole character turns. The belly stays square to the pelvis. The
// supports below are defined on the floor, independent of the camera.
const footRadius=.14186,up=new Vector3(0,1,0)
const footprint=(angle,side)=>new Vector3(side*footRadius,0,0).applyAxisAngle(up,angle*deg)
const stride=(s,a,b)=>Math.max(0,Math.min(1,(s-a)/(b-a)))
// A short right step stops with the feet staggered. The other foot only
// moves once the hesitation ends, then the trailing foot catches up.
const steps=[[2.32,2.70,-1],[3.03,3.41,1],[3.41,3.8,-1]]
function turn(t){
  const rotating=t<1.94,u=5*stride(t,.68,1.94),k=Math.min(4,Math.floor(u))
  const [start,end,flight]=steps.find(([,stop])=>t<=stop)??steps.at(-1)
  const p=rotating?u-k:stride(t,start,end),sign=rotating?(k%2?-1:1):flight
  const at=i=>-146*(1-smooth(0,5,i))
  const yaw=at(u),motion=sin(p*PI)**2
  const right=-.116+.048*smooth(2.34,2.68,t)+.068*smooth(3.43,3.78,t)
  const left=-.116+.116*smooth(3.05,3.39,t),z=(right+left)*.5
  const cant=3.8*motion*sign,body={Root:[0,yaw,0],Hips:[0,0,cant]}
  for(const side of [1,-1]){
    const step=side===sign,tag=side===1?'L':'R',swing=step?motion:0
    const a=at(k+(step?-.5:.5)),b=at(k+(step?1.5:.5))
    const w=smooth(.07,.93,p)
    const pos=rotating?footprint(a,side).lerp(footprint(b,side),w).applyAxisAngle(up,-yaw*deg):
      new Vector3(side*footRadius,0,(side===1?left:right)-z)
    const fade=rotating?smooth(0,.46,u)*(1-smooth(4.54,5,u)):1,bend=26*swing
    const reach=Math.max(-.61,Math.min(.61,pos.z/.12856))
    const pitch=-Math.asin(reach)*fade/deg-.43*bend
    const roll=Math.min(5,Math.max(-5,(pos.x-side*footRadius)*305))*fade+side*2*swing-cant
    body['Thigh_'+tag]=[pitch,0,roll]
    body['Shin_'+tag]=[bend,0,0]
    const calf=q(body.Hips).multiply(q(body['Thigh_'+tag])).multiply(q([bend,0,0]))
    const toe=rotating?Math.max(-9,Math.min(9,a*(1-w)+b*w-yaw))*fade:0
    body['Foot_'+tag]=angles(calf.invert().multiply(q([swing*3, toe, 0])))
  }
  return {body,offsetZ:z,swing:motion*sign}
}

export function makePeace(t){
  const {body,offsetZ,swing}=turn(t)
  const head=track(t,[[0,4,-6,0],[.31,4,-6,0],[.76,2,29,-1],[1.26,0,24,-2],[1.85,5,10,-1],
    [2.21,11,4,0],[2.65,8,2,1],[2.89,7,2,1],[3.36,0,0,-2],[3.75,-4,0,-2.5],[4.01,4,0,-1],[4.34,-2,0,0],[4.6,0,0,0]])
  const [pitch,twist,relax]=track(t,[[0,0,0,0],[.69,1,3,0],[1.49,2,2.3,.2],[1.92,1,0,.34],
    [2.43,3,0,.46],[2.9,2,0,.59],[3.43,4,0,.83],[3.82,2.8,0,1],[4.6,0,0,1]])
  const offer=speech(t,[[0,0],[2.7,0],[3.3,.42],[3.68,1],[4.09,.8],[4.6,0]])
  const face=faceAt(t,[[0,'气消一半',{brow:.87,lookX:-.7,smile:-.93}],[.42,'气消一半',{lookX:.97,brow:.76}],
    [1.19,'气消一半',{lookX:1,brow:.72}],[1.78,'气消一半'],[2,'气消一半',{lookX:.38}],
    [2.25,'小失落',{smile:-.71}],[2.73,'小失落',{smile:-.47}],
    [3.05,'专心听',{smile:.04,lookY:.31}],[3.59,'专心听',{smile:.64,blush:.32}],
    [3.91,'专心听',{smile:.84,blush:.44}],[4.34,'专心听',{smile:.82,blush:.24}],[4.6,idle]],
    [1.61,.1],[2.28,.115],[4.01,.13])
  // Release the lid shape during the blink, not over a long transition
  // through a thin sliver at the top of the eye white.
  const soften=1-smooth(2.24,2.32,t)
  face.brow=soften*speech(t,[[0,.89],[1.22,.74],[2.24,.60]])
  face.bias=-.035*soften
  return finish({...body,Head:head,Spine:[pitch,twist,0],Bell:[-pitch,0,-1.4*swing],
    Tail:[3*(1-relax),12*swing,0],UpperArm_R:[-6*swing,5+offer*27,31+relax*5-17*offer],
    Forearm_R:[0,14*offer,0],UpperArm_L:[6*swing,-5-offer*16,-31-relax*5+6*offer],
    Forearm_L:[0,-5*offer,0]},face,{offsetZ})
}

export function invite(t){
  // A low, inward scoop. Pause with a soft elbow, then lower it even
  // when there is no response. No repeated high reminder wave.
  const upper=track(t,[[0,0,5,36],[.29,-3,13,39],[.74,-4,24,-8],[1.04,-3,44,1],
    [1.29,-3,29,-3],[1.56,-3,34,5],[2.21,-4,34,6],[2.69,-2,21,28],[3.11,0,5,36]])
  const fore=track(t,[[0,...zero],[.6,1,4,-3],[.78,-2,12,-6],[1.05,0,29,-10],[1.31,-2,9,-3],
    [1.62,0,14,-2],[2.25,0,13,-2],[2.87,...zero]])
  const head=track(t,[[0,...zero],[.36,-3,-5,1],[.87,0,-7,2],[1.13,5,-6,2],
    [1.48,-2,-3,-4],[2.22,-2,-3,-4],[2.76,5,-1,0],[3.13,0,0,0]])
  const bow=speech(t,[[0,0],[.8,2.5],[1.11,4],[1.52,2.1],[2.29,2.1],[2.79,3],[3.35,0]])
  return finish({Head:head,Spine:[bow,-.46*bow,.19*head[2]],UpperArm_R:upper,Forearm_R:fore,
    UpperArm_L:[-bow,-5,-36+bow],Tail:[0,2.6*bow,0],Bell:[-bow,0,-.6*head[2]]},
    faceAt(t,[[0,idle],[.4,'专心听',{lookX:-.42}],[.77,'专心听',{lookX:.13,open:.28,smile:.96}],
      [1.1,'专心听',{open:.16}],[1.44,'专心听',{round:.61,open:.14,iris:.63}],
      [1.91,'专心听',{lookY:.25,iris:.69}],[2.25,'专心听',{iris:.6}],[2.66,'专心听',{smile:.73}],
      [3,'专心听',{smile:.86,blush:.13}],[3.4,idle]],[.31,.092],[2.75,.125]))
}

export function recognize(t){
  const head=track(t,[[0,1,-15,0],[.38,1,-14,0],[.73,-3,1,-2],[1.02,-6,2,-3],
    [1.41,0,0,-1],[1.9,-4,0,3],[2.41,-3,-2,3],[2.82,1,0,1],[3.12,6,0,0],[3.54,-1,0,0],[3.8,...zero]])
  const pitch=speech(t,[[0,0],[.81,-1.1],[1.35,5.2],[1.74,4.7],[2.35,2.2],[2.83,.9],[3.09,2.4],[3.56,0]])
  const upper=track(t,[[0,0,5,36],[1.12,0,5,36],[1.36,-5,13,29],[1.73,-6,12,-25],[1.99,-3,20,-31],
    [2.22,-2,7,-20],[2.44,-4,14,-28],[2.71,0,12,-13],[3.14,0,5,35],[3.54,0,5,36]])
  const fore=track(t,[[0,...zero],[1.42,...zero],[1.72,-3,8,-6],[1.98,0,17,-11],[2.23,2,0,4],
    [2.44,-2,13,-8],[2.86,...zero]])
  return finish({Head:head,Spine:[pitch,.16*head[1],.2*head[2]],Bell:[-pitch,0,-.47*head[2]],
    UpperArm_R:upper,Forearm_R:fore,UpperArm_L:[-.73*pitch,-5-pitch,-36+1.2*pitch],
    Tail:[-pitch,4*pitch,0]},faceAt(t,[[0,'专心听',{lookX:-.68,smile:.15,iris:.04}],[.26,'专心听',{lookX:-.66,smile:.16,iris:.07}],
      [.44,'专心听',{lookX:.85,smile:.13,iris:.28}],[.77,'认出你',{open:.19,round:.94,smile:.14,blush:0,iris:1}],
      [.97,'认出你',{open:.32,round:.66,smile:.41,blush:.06}],[1.37,'认出你'],[1.94,'认出你',{open:.74}],
      [2.21,'认出你',{open:.49}],[2.51,'认出你',{open:.65}],[2.96,'专心听',{smile:.94,blush:.36}],
      [3.46,'专心听',{smile:.86,blush:.18}],[3.8,idle]],[.25,.091],[1.18,.094],[3.1,.113]))
}
