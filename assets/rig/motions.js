import {neutral} from './face-rig.js'
import {rest} from './poses.js'
import {smooth,sat} from './geometry.mjs'

import {track,mirrored,arms,both,blink,speech,still,tau} from './tracks.js'
import {active} from './active.js'
import {gestures} from './gestures.js'
import {reactions} from './reactions.js'

const {sin,cos,PI}=Math
export const motionGroups=['活力','互动','日常','神态']
const daily=[
  {
    id:'Wave',label:'挥手问好',duration:3.2,poster:.32,view:[-12,4,5],
    pose(t){
      const arm=track(t,[[0,0,5,36],[.075,-8,10,39],[.25,-4,4,-43],[.39,0,-1,-49],
        [.52,-6,4,-26],[.64,0,-3,-48],[.77,-5,4,-27],[.95,0,5,36],[1,0,5,36]])
      const wave=track(t,[still,[.19,2,14,-7],[.33,-2,-7,-2],[.46,0,13,-12],
        [.60,4,-8,5],[.75,-1,10,-12],[.94,0,0,0]])
      const head=track(t,[still,[.12,4,-4,3],[.35,-5,-5,8],[.69,-2,4,4],[.93,3,0,-1],[1,0,0,0]])
      return {body:{Head:head,Spine:[0,head[1]*.39,head[2]*.23],UpperArm_R:arm,Forearm_R:wave,
        Tail:[-3*sin(tau*t),17*sin(2*tau*t),0],Bell:[-3*head[2]/8,0,-head[2]*.6]},
        face:{...both(blink(t,[.147],[.775])),open:speech(t,[[0,.07],[.16,.23],[.29,.98],[.43,.33],[.6,1],[.8,.85],[1,.07]]),
          lookX:-.06*head[1],lookY:-.02*head[0]}}
    }
  },
  {
    id:'Nod',label:'点头答应',duration:2.8,poster:.33,view:[-31,-19,4.5],
    pose(t){
      const pitch=speech(t,[[0,0],[.12,-6],[.33,22],[.51,-2],[.665,15],[.85,-3],[1,0]])
      const delay=speech(t,[[0,0],[.15,1],[.36,6],[.54,-1],[.705,4],[1,0]])
      const lid=blink(t,[.33,.08],[.665,.067])
      return {body:{Head:[pitch,0,0],Spine:[delay*.65,0,0],Bell:[-delay*1.8,0,0],
        ...arms([-delay*1.6,-5,-36+delay*.52]),Tail:[delay*.75,0,0]},
        face:{open:speech(t,[[0,.04],[.18,.6],[.33,1],[.48,.08],[.66,.76],[.9,.14],[1,.04]]),
          lookY:.021*pitch,...both(lid),arc:.74}}
    }
  },
  {
    id:'Cheer',label:'跳起欢呼',duration:2.4,poster:.395,view:[10,-9,5],
    pose(t){
      const stretch=track(t,[[0,0,-5,-36],[.145,-18,-14,-39],[.305,-4,-4,33],[.395,-2,2,50],
        [.515,-8,-6,17],[.625,-20,-15,-15],[.772,-6,-2,24],[1,0,-5,-36]])
      const lean=speech(t,[[0,0],[.15,10],[.31,-4],[.41,-6],[.59,9],[.77,-2],[1,0]])
      const u=sat((t-.295)/.204)
      const height=4*u*(1-u)*58
      const knees=.445*Math.max(0,lean)
      return {lift:height,body:{...arms(stretch,[0,-knees*.65,Math.max(0,stretch[2])*.16]),
        Head:[lean*.82,0,0],Spine:[lean*.65,0,0],Bell:[-Math.abs(lean),0,0],Tail:[-lean*1.9,0,0],
        Thigh_L:[-knees*2.4,0,0],Thigh_R:[-knees*2.4,0,0],
        Shin_L:[knees*4.2,0,0],Shin_R:[knees*4.2,0,0],
        Foot_L:[-knees*1.8+height*.18,0,0],Foot_R:[-knees*1.8+height*.18,0,0]},
        face:{open:speech(t,[[0,.19],[.15,.045],[.315,.93],[.5,1],[.61,.55],[.78,.98],[1,.19]]),
          ...both(speech(t,[[0,0],[.13,1],[.17,1],[.26,0],[.33,1],[.53,1],[.64,0],[1,0]])),arc:1}}
    }
  },
  {
    id:'March',label:'原地踏步',duration:2.4,poster:.125,view:[39,22,6],
    pose(t){
      const phase=2*tau*t,step=sin(phase),weight=sin(phase-.68)
      const limb=s=>{
        const lift=Math.max(0,s*step)**1.8
        const sweep=Math.max(0,s*step)
        return [s*step*22-5*sweep,-s*(7+step*s*6),s*(-33+5*sweep),lift]
      }
      const body={Head:[1-2*cos(phase*2),-6*step,2*weight],Spine:[4,8*step,3*weight],
        Bell:[-2-2*cos(phase*2-.8),0,6*weight],Tail:[-7*step,14*weight,0]}
      for(const [side,s] of [['L',1],['R',-1]]){
        const [x,y,z,u]=limb(s)
        body['UpperArm_'+side]=[x,y,z]
        body['Forearm_'+side]=[-4,-s*(8-6*step*s),3*s]
        body['Thigh_'+side]=[-32*u,0,4*s*u]
        body['Shin_'+side]=[15*u,0,0]
        body['Foot_'+side]=[16*u,0,0]
      }
      return {body,face:{lookX:.21*step,open:.66+.17*Math.cos(phase*2),...both(blink(t,[.435,.051]))}}
    }
  },
  {
    id:'LookAround',label:'左右张望',duration:4,poster:.27,view:[-9,10,4],
    pose(t){
      const [yaw,lean]=track(t,[[0,0,0],[.095,0,0],[.255,-29,6],[.405,-24,3],[.585,31,-6],
        [.72,30,-3],[.815,19,-5],[.94,-3,1],[1,0,0]])
      const [lookX,lookY]=track(t,[[0,0,0],[.048,0,0],[.10,-.96,.29],[.29,-.43,.71],[.377,-.53,-.59],
        [.435,.92,.02],[.61,.37,.43],[.705,.68,.81],[.83,-.12,.35],[.89,-.4,.18],[1,0,0]])
      const round=speech(t,[[0,.05],[.16,1],[.81,.86],[1,.05]])
      return {body:{Head:[-5*lookY,yaw,lean],Spine:[0,yaw*.34,-lean*.26],
        ...arms([-6*round,-5,-36+round*9]),Tail:[0,-yaw*.78,0],Bell:[-3*round,0,lean]},
        face:{open:.08+.52*round,round,lookX,lookY,brow:-.2*round,...both(blink(t,[.416,.03],[.876,.033]))}}
    }
  },
  {
    id:'Wink',label:'歪头眨眼',duration:2.8,poster:.46,view:[9,-5,6],
    pose(t){
      const k=speech(t,[[0,0],[.12,.06],[.34,1],[.54,.92],[.72,.76],[.92,-.06],[1,0]])
      const lid=speech(t,[[0,0],[.27,0],[.349,1],[.528,1],[.60,0],[1,0]])
      const blink2=blink(t,[.84,.048])
      return {body:{Head:[-3*k,7*k,-18*k],Spine:[0,-5*k,-3*k],UpperArm_L:[-16*k,-5-10*k,-36+39*k],
        Forearm_L:[0,-17*k,26*k],Bell:[-5*k,0,7*k],Tail:[-8*k,19*k,0]},
        face:{blinkL:Math.max(lid,blink2),blinkR:blink2,arc:1,lookX:-.38*k,lookY:.12*k,
          open:speech(t,[[0,.08],[.22,.84],[.45,.49],[.72,.98],[1,.08]])}}
    }
  },
  {
    id:'Disagree',label:'摇头抗议',duration:3.2,poster:.46,view:[-16,4,6],
    pose(t){
      const yaw=speech(t,[[0,0],[.123,2],[.25,-23],[.39,24],[.53,-22],[.665,18],[.8,-5],[1,0]])
      const mood=smooth(.04,.18,t)*(1-smooth(.75,.98,t))
      return {body:{Head:[4*mood,yaw,-yaw*.18],Spine:[-3*mood,-yaw*.26,0],
        ...arms([-8*mood,-5-17*mood,-36+23*mood],[0,-24*mood,11*mood]),
        Bell:[-6*mood,0,-yaw*.54],Tail:[0,-yaw*.8,0]},
        face:{lookX:-yaw*.02,lookY:-.32*mood,smile:.42-1.42*mood,brow:mood,open:.05+.8*mood*(.54+.46*cos(tau*t*5)),
          ...both(blink(t,[.1,.046],[.859,.058]))}}
    }
  },
  {
    id:'Yawn',label:'打个哈欠',duration:4.4,poster:.505,view:[25,6,4.6],
    pose(t){
      const y=speech(t,[[0,0],[.135,.08],[.40,.93],[.54,1],[.67,.82],[.78,.12],[.93,0],[1,0]])
      const lid=speech(t,[[0,.28],[.106,.85],[.207,.54],[.353,1],[.718,1],[.81,.46],[.874,1],[.965,.22],[1,.28]])
      const tilt=speech(t,[[0,0],[.21,5],[.46,-14],[.64,-9],[.795,11],[.895,6],[1,0]])
      return {body:{Head:[tilt,5*y,-5*y],Spine:[.34*tilt,0,0],Bell:[-2*y,0,0],
        ...arms([-7*y,-5-8*y,-36+68*y],[0,-13*y,16*y]),Tail:[5*y,8*y,0]},
        face:{open:.06+.94*y,round:.2+.77*y,smile:.48,arc:-.7,...both(lid),lookY:-.48*(1-y)}}
    }
  }
]
export const motions=[...active,...gestures,...daily,...reactions]
export function posterView(clip){
  const [a,b,elevation]=clip.view
  return [(a+b)/2,elevation]
}
export function sampleMotion(clip,phase){
  const result=clip.pose(sat(phase))
  return {body:{...rest,...result.body},face:{...neutral,...result.face},lift:result.lift??0}
}

export const bodyControls=['Head','Spine','Hips','Tail','Bell',
  ...['L','R'].flatMap(side=>['UpperArm','Forearm','Thigh','Shin','Foot'].map(k=>k+'_'+side))]
const allControls=['Root',...bodyControls]
export function setBody(bones,body){
  for(const key of allControls){
    const [x,y,z]=body[key]??[0,0,0]
    bones[key].rotation.set(x*PI/180,y*PI/180,z*PI/180)
  }
}

// Used only when previewing consecutive clips. Each exported clip retains
// its own authored timing. Take the short way home after a whole turn.
export function blendMotion(from,to,fraction){
  const weight=smooth(0,1,fraction),face={},body={}
  for(const key in neutral)face[key]=from.face[key]*(1-weight)+to.face[key]*weight
  for(const key of allControls){
    body[key]=[0,1,2].map(i=>{
      const a=from.body[key]?.[i]??0,b=to.body[key]?.[i]??0
      const d=b-a
      return a+(d-360*Math.round(d/360))*weight
    })
  }
  return {body,face,lift:from.lift*(1-weight)+to.lift*weight}
}
