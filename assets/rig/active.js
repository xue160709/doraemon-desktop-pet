import {smooth,sat} from './geometry.mjs'
import {track,arms,both,blink,speech,still,tau} from './tracks.js'

const {sin,cos,max,min,abs}=Math
const sides=[['L',1],['R',-1]]
const flight=(t,start,end,peak)=>{
  const u=sat((t-start)/(end-start))
  return peak*4*u*(1-u)
}
// All leg tracks use local XYZ angles. Cancel the knee at the shoe on
// support, leaving the small toe-off and airborne arcs under direct control.
function stance(b,side,hip,knee,toe=0,spread=0){
  const s=side==='L'?1:-1
  b['Thigh_'+side]=[hip,0,spread*s]
  b['Shin_'+side]=[knee,0,0]
  b['Foot_'+side]=[min(30,max(-30,toe-hip-knee)),0,-.82*spread*s]
}
function squat(k,spread=0,toe=0){
  const b={}
  for(const [side] of sides)stance(b,side,-.56*k,k,toe,spread)
  return b
}

export const active=[
  {
    id:'Jump',label:'原地跳跃',duration:2,poster:.474,view:[-30,-12,4],
    pose(t){
      // Crouch, release, float, catch the weight, then recover with a
      // smaller counter-swing. Apex and limb extension are staggered.
      const [k,lean,pitch]=track(t,[still,[.12,8,4,3],[.255,32,14,9],[.345,2,1,-9],
        [.46,22,-4,-11],[.53,16,-4,-4],[.605,1,2,0],[.685,32,12,9],[.84,6,-1,-4],[1,0,0,0]])
      const a=track(t,[[0,0,-5,-36],[.24,23,7,-37],[.346,-28,-18,-10],[.49,-6,-7,25],
        [.61,-15,-8,6],[.7,-20,-10,-22],[.93,1,-5,-37],[1,0,-5,-36]])
      const air=flight(t,.347,.599,124)
      const smile=speech(t,[[0,.12],[.26,0],[.41,.99],[.56,.92],[.686,0],[.87,.55],[1,.12]])
      return {lift:air,body:{Head:[pitch,0,0],Spine:[lean,0,0],...squat(k,air*.045,air*.065),
        ...arms(a,[0,-air*.072,air*.066]),Bell:[-max(0,lean)-air*.085,0,0],Tail:[pitch*.9,0,0]},
        face:{open:smile,lookY:.52*air/124,blush:.36*smile,iris:.19,
          ...both(blink(t,[.252,.056],[.69,.046])),arc:.85}}
    }
  },
  {
    id:'Angry',label:'生气跺脚',duration:3.4,poster:.514,view:[14,-9,5],
    pose(t){
      const mad=speech(t,[[0,0],[.06,.1],[.2,1],[.79,1],[.94,.23],[1,0]])
      const [wind,stamp,shout]=track(t,[still,[.156,0,0,.35],[.288,1,0,.05],[.333,0,1,1],
        [.39,0,0,.54],[.503,-1,0,.17],[.553,0,1,.97],[.62,0,0,.41],
        [.695,.86,0,.07],[.74,0,1,.9],[.825,0,0,.11],[1,0,0,0]])
      const tilt=6*wind,effort=abs(wind)
      const body={Head:[6*mad+9*stamp-7*effort,wind*9,-tilt],Spine:[3*mad+6*stamp,-wind*6,tilt],
        Bell:[-stamp*14-2*mad,0,-7*wind],Tail:[12*stamp,24*wind,0]}
      for(const [side,s] of sides){
        const up=max(0,s*wind),arm=max(0,-s*wind)
        stance(body,side,-35*up-stamp*8,15*up+stamp*15,-4*up,up*5)
        body['UpperArm_'+side]=[-17*mad+9*up,-s*(5+7*mad+12*arm),s*(-36+16*mad+15*arm-7*stamp)]
        body['Forearm_'+side]=[-7*mad,-s*(23*mad+7*arm),s*(23*mad+15*arm-7*stamp)]
      }
      return {body,face:{brow:mad,iris:-.18*mad,lookX:-.35*wind,lookY:-.25*mad,
        smile:-.35-.65*mad,open:.87*shout,blush:.88*mad,width:-.78*mad*(1-shout),...both(blink(t,[.105,.031],[.887,.044]))}}
    }
  },
  {
    id:'Run',label:'快速跑步',duration:2.4,poster:16/72,view:[48,20,4.5],
    pose(t){
      // Four strides at 30 fps. The second leg follows the first half a
      // stride later. Contact ends BEFORE the opposite shoe touches down.
      const cycle=(4*t)%1,phase=tau*cycle,step=(2*cycle)%1
      const swing=cos(phase+.19),roll=sin(phase+.72)
      const air=flight(step,.64,1,16)
      // Lower the support hip before contact. Without this counter-rotation
      // the trailing toe becomes the lowest point for the first two frames.
      const settle=-6.6*cos(phase-.94)
      const body={Head:[-6+1.6*cos(phase*2-.9),-6*swing,-2.5*roll],
        Spine:[12.7+2*cos(phase*2-.3),7.5*swing,2*roll-.45*settle],Hips:[0,-3.5*swing,settle],
        Bell:[-7-6*sin(phase*2-.91),0,8*roll],Tail:[6-9*cos(phase*2),22*swing,0]}
      for(const [side,s] of sides){
        const p=(cycle+(s===1?0:.5))%1
        const [hip,knee,toe]=track(p,[[0,-34,17,-7],[.105,-21,31,0],[.22,5,13,0],
          [.32,18,9,7],[.405,23,16,14],[.53,10,33,13],[.65,-22,45,0],[.777,-49,33,-7],
          [.89,-52,16,-13],[1,-34,17,-7]])
        stance(body,side,hip,knee,toe,3+max(0,-hip-20)*.1)
        body['Foot_'+side][2]-=settle
        const f=cos(tau*p+.28),front=.5-.5*f
        body['UpperArm_'+side]=[37*f-1,-s*(4-18*f),s*(-34+10*front)]
        body['Forearm_'+side]=[-10-6*front,-s*(8+26*front),s*(5+14*front)]
      }
      return {lift:air,body,face:{open:.47+.14*cos(2*phase-.65),round:.14,brow:.73,iris:.14,
        lookY:-.12,lookX:-.12*swing,...both(blink(t,[.347,.043],[.831,.036]))}}
    }
  },
  {
    id:'Jacks',label:'开合跳',duration:2.8,poster:.21,view:[-11,12,5],
    pose(t){
      const u=(t*2)%1
      const [spread,knee,lean]=track(u,[still,[.095,0,16,7],[.15,0,1,-1],[.305,19,3,-3],
        [.36,20,17,5],[.49,20,3,0],[.57,20,15,5],[.65,19,2,-2],[.8,0,2,-1],[.866,0,16,7],[1,0,0,0]])
      const pulse=speech(u,[[0,0],[.09,0],[.275,.88],[.435,1],[.592,.92],[.795,.18],[.86,0],[1,0]])
      const air=flight(u,.14,.327,48)+flight(u,.63,.82,48)
      return {lift:air,body:{...squat(knee,spread,air*.12),...arms([-4*pulse,-5,-36+82*pulse],[0,0,5*pulse]),
        Head:[-6*pulse+.37*lean,0,0],Spine:[lean,0,0],Tail:[-lean,0,0],Bell:[-air*.18,0,0]},
        face:{open:.1+.84*pulse,width:.53*pulse,blush:.28,...both(blink(u,[.092,.062],[.86,.071])),arc:1}}
    }
  },
  {
    id:'Kick',label:'向前踢腿',duration:2.6,poster:.411,view:[-56,-25,6],
    pose(t){
      const [hip,knee,toe]=track(t,[still,[.134,9,11,5],[.236,12,24,10],[.336,-36,26,0],
        [.41,-52,2,-21],[.478,-41,13,-10],[.61,-21,21,1],[.753,2,1,0],[.86,-2,1,0],[1,0,0,0]])
      const prep=speech(t,[[0,0],[.233,1],[.368,-.93],[.472,-.83],[.745,.25],[1,0]])
      const support=smooth(.04,.22,t)*(1-smooth(.57,.82,t))
      const body={Head:[3*prep+6*support,-11*support,4*prep],Spine:[7*prep,8*prep,-7*support],
        UpperArm_L:[-22*prep,-5-14*support,-36+18*support],UpperArm_R:[23*prep,5,36-30*support],
        Forearm_L:[0,-10*support,6*support],Bell:[-7*support,0,9*prep],Tail:[-9*prep,18*support,0]}
      stance(body,'R',hip,knee,toe,6*support)
      return {body,face:{brow:.67*support,lookX:-.54*support,lookY:-.45*support,
        open:.06+.83*smooth(.32,.4,t)*(1-smooth(.445,.69,t)),...both(blink(t,[.256,.038],[.79]))}}
    }
  },
  {
    id:'Balance',label:'单脚平衡',duration:4,poster:.423,view:[26,-20,4.5],
    pose(t){
      const hold=smooth(.065,.276,t)*(1-smooth(.68,.91,t))
      const wobble=sin(tau*(t*3-.13))*hold
      const lean=hold*10+wobble*4
      const body={Spine:[2*hold,3*wobble,lean],Head:[-3*hold,-11*wobble,-lean*.83],
        UpperArm_L:[-5*hold,-5,-36+48*hold+15*wobble],UpperArm_R:[5*hold,5,36-48*hold+15*wobble],
        Bell:[-6*hold,0,-wobble*11],Tail:[6*hold,-26*wobble,0]}
      stance(body,'L',-35*hold,19*hold,-6*hold,21*hold)
      return {body,face:{lookX:.77*wobble,lookY:-.37*hold,bias:.44*wobble,
        round:.93*hold,open:.31+.15*hold+.32*wobble,...both(blink(t,[.2],[.615],[.866]))}}
    }
  },
  {
    id:'Spin',label:'转圈亮相',duration:3.2,poster:.746,view:[-8,5,4],
    pose(t){
      const [yaw,twist,lean]=track(t,[still,[.18,-13,-11,7],[.28,8,13,-3],[.433,182,11,0],
        [.594,355,5,0],[.676,372,-9,6],[.77,357,3,-3],[.928,360,0,0],[1,360,0,0]])
      const turn=smooth(.12,.31,t)*(1-smooth(.53,.68,t))
      const finish=smooth(.54,.726,t)*(1-smooth(.843,1,t))
      const bend=speech(t,[[0,0],[.197,22],[.282,0],[.59,0],[.665,18],[.78,0],[1,0]])
      return {lift:flight(t,.358,.484,88),body:{Root:[0,yaw,0],Spine:[lean,.69*twist,4*finish],
        Head:[-5*finish,twist*1.2,-14*finish],Bell:[-6*turn,0,twist],Tail:[-9*turn,-2*twist,0],
        UpperArm_L:[-6*turn,-5,-36+44*turn+61*finish],UpperArm_R:[3*turn,5,36-44*turn-25*finish],
        ...squat(bend,turn*2)},face:{lookX:.32*turn,blinkL:blink(t,[.226],[.616,.05]),arc:1,
          blinkR:max(blink(t,[.226],[.616,.05]),finish),open:.09+.51*turn+.65*finish,blush:.45*finish}}
    }
  },
  {
    id:'Dance',label:'摇摆舞',duration:3.2,poster:.125,view:[-18,14,4],
    pose(t){
      const a=tau*2*t,side=sin(a),bounce=sin(a*2),sway=sin(a-.52),tap=cos(a*2)
      const body={Head:[3*bounce,-12*sway,-13*sway],Spine:[3+3*tap,-6*side,8*side],
        Tail:[6*bounce,24*sway,0],Bell:[-6-4*tap,0,-12*sway]}
      for(const [key,s] of sides){
        const hit=.5+.5*s*side
        body['UpperArm_'+key]=[-4-7*hit-4*s*bounce,-s*5,s*(-25+58*hit)]
        body['Forearm_'+key]=[-5,-s*(9+7*tap),s*(8+8*hit)]
        const pop=max(0,s*side)**2
        stance(body,key,-6*(1+tap)-pop*21,9*(1+tap)+12*pop,-4*pop,5*pop)
      }
      return {body,face:{open:.31+.51*side**2,lookX:-.51*side,arc:1,blush:.38,width:.4,
        ...both(blink(t,[.125,.09],[.372,.082],[.876,.09]))}}
    }
  }
]
