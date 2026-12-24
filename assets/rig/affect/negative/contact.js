import {tau} from '../../tracks.js'
import {smooth} from '../../geometry.mjs'
import {actFace,idle,still,calm,sad,tense,scared} from './expressions.js'
import {zero,at,wave,span,blend,headSpace,result,reachArm,retreat} from './physical.js'

const {sin,cos}=Math,rest=[0,-5,-36]
export function sadness(t){
  // One bead forms and the eyes try to stay open. A catch in the breath
  // precedes the long blink. Follow the cheek in Head space during the wipe.
  const head=at(t,[0,...zero],[.56,-3,0,1],[1.03,0,0,1.6],[1.42,-4,1,1],
    [1.95,3,3,-1],[2.39,16,10,-5],[2.91,35,19,-10],[3.14,36,19,-9],
    [3.63,32,14,-6],[4.04,24,10,-4],[4.43,18,4,-2],[4.92,10,2,-2],[5.47,-1,0,0],[5.8,...zero])
  const shoulder=wave(t,[0,0],[.65,.6],[1.45,1.1],[1.8,.4],[2.08,2.9],[2.95,5.3],
    [3.61,5.1],[4.19,4.1],[4.41,3.1],[4.52,4.1],[4.84,2.6],[5.8,0])
  const lift=span(t,1.94,2.88,3.75,4.72),lock=span(t,2.12,2.73,3.98,4.6)
  const cheek=headSpace(head,at(t,[2.75,.139,.123,.472],[3.03,.118,.142,.4368],
    [3.14,.119,.141,.4366],[3.39,.164,.143,.4247],[3.62,.21,.141,.406],[3.89,.222,.119,.449]))
  const arc=at(t,[2.1,.395,-.052,.149],[2.53,.43,.142,.316],[2.79,.378,.287,.419],
    [3.8,.41,.289,.38],[4.23,.409,.118,.274],[4.63,.386,-.063,.108])
  const aim=blend(arc,cheek,span(t,2.6,3.03,3.62,4.1))
  const left=reachArm('L',[-6,-63,11],[-.34,.92,.19],rest,lift,aim,lock,.072)
  const face=actFace(t,[[0,idle],[.41,still,{lookY:.29,smile:-.15}],[.83,sad,{tears:.14,smile:-.58}],
    [1.32,sad,{tears:.73,lookY:.43,iris:.79}],[1.78,sad],[2.11,sad,{width:-.66,lookY:-.67}],
    [2.55,sad,{blinkL:.18,blinkR:.18}],[2.9,sad,{blinkL:1,blinkR:1,arc:-.48}],
    [3.14,sad,{blinkL:1,blinkR:1,arc:-.55,tears:.97}],[3.44,sad,{blinkL:1,blinkR:1,arc:-.53,tears:.24}],
    [3.72,sad,{blinkL:1,blinkR:1,arc:-.47,tears:0}],[4.14,sad,{tears:0,iris:.32,lookY:-.82,smile:-.74}],
    [4.55,still,{open:.11,round:.36,lookY:-.48,smile:-.56}],[5.01,still,{smile:-.19}],[5.8,calm]],
    [[.42,.1],[1.93,.121],[4.8,.145]],[[.42,2.95,sad],[3.71,4.8,sad]])
  return result({Head:head,Spine:[shoulder,.36*shoulder,-.14*shoulder],Bell:[-1.3*shoulder,0,-.3*head[2]],
    UpperArm_R:[-shoulder,5+shoulder,36+shoulder*.6],Tail:[1.5*shoulder,0,0],...left.body},face,left.grip)
}

export function anxious(t){
  // Roll the two spheres around their common centre. An extra 0.46 mm
  // per side keeps the interpolated chords clear between 30 Hz samples.
  // Looking both ways and rubbing the palms have deliberately different beats.
  const weight=span(t,.16,1.19,3.53,4.64),rub=span(t,1.15,1.48,3.18,3.62)
  const phase=tau*(2.06*(t-1.2)+.07*sin(3*t)),osc=sin(phase)
  const head=at(t,[0,...zero],[.35,0,-12,1],[.65,1,-14,1],[1.02,-2,10,-1],[1.36,0,13,-1],
    [1.75,8,2,0],[2.03,8,1,0],[2.38,0,-13,2],[2.69,1,-12,1],[3.03,-1,10,-1],[3.32,0,10,-1],
    [3.66,4,1,0],[4.01,7,0,0],[4.43,-1,0,0],[4.8,...zero])
  const breath=weight*(2.8+.63*sin(phase*.5))
  const body={Head:head,Spine:[breath,.16*head[1],.19*head[2]],Bell:[-breath,0,1.6*rub*osc],
    Tail:[-2*weight,18*weight*sin(1.15*tau*t),0]}
  const grip={}
  const amp=span(t,.18,1.2,3.6,4.7)
  const gap=.069913+.172*(1-amp)
  const angle=.46*osc*rub,zAngle=.22*cos(phase)*rub
  const centre=[.012*sin(phase*.5)*rub,-.024+.009*osc*rub,.398+.008*sin(.51*phase)*rub]
  for(const [s,sign] of [['L',1],['R',-1]]){
    const pt=[centre[0]+sign*gap*cos(angle)*cos(zAngle),centre[1]+sign*gap*sin(angle),
      centre[2]+sign*gap*cos(angle)*sin(zAngle)]
    const arm=reachArm(s,[-2,-74,-6],[-.61,.08,.79],rest,smooth(0,.83,weight),pt,smooth(.37,1,weight),.036)
    Object.assign(body,arm.body);Object.assign(grip,arm.grip)
  }
  const face=actFace(t,[[0,idle],[.23,still,{lookX:-.85}],[.44,tense,{lookX:-.91}],[.62,tense],
    [.84,tense,{lookX:.94,open:.11}],[1.29,tense,{lookX:.81,lookY:.12}],[1.57,tense,{lookX:0,lookY:-.95,round:.16,open:.05}],
    [1.98,tense,{lookX:-.15,lookY:-.89,open:.2}],[2.23,tense],[2.73,tense,{open:.13}],[2.89,tense,{lookX:1,lookY:.24}],
    [3.29,tense,{lookX:.87,lookY:.08,open:.1}],[3.57,tense,{lookX:.03,lookY:.3,iris:.21}],
    [3.98,still,{smile:-.18,round:.47,open:.16}],[4.47,still],[4.8,calm]],
    [[.24,.096],[1.42,.096],[2.13,.09],[3.81,.126]],[[.24,3.81,tense]])
  return result(body,face,grip)
}

export function afraid(t){
  const shake=span(t,1.24,1.54,2.57,3.13)
  const tremor=shake*sin(tau*(5.5*t+.031*sin(13*t)))
  const head=at(t,[0,...zero],[.27,-2,-5,0],[.5,-9,-7,0],[.77,-6,-5,1],[1.22,10,0,0],
    [1.63,15,0,0],[2.61,13,0,0],[2.93,11,0,0],[3.22,3,-6,1],[3.53,0,-8,1],[4.02,3,1,0],[4.4,...zero])
  head[0]+=.82*tremor;head[1]+=1.54*tremor;head[2]+=.75*shake*cos(5.5*tau*t)
  const pitch=wave(t,[0,0],[.5,-3.2],[1.1,1],[1.46,4.3],[2.77,4.1],[3.33,0],[3.9,1.7],[4.4,0])
  const body={...retreat(t),Head:head,Spine:[pitch-1.1*tremor,0,.54*tremor],Bell:[-pitch-2*tremor,0,3.2*tremor],
    Tail:[2*pitch,24*shake*cos(4.1*tau*t),0]}
  const grip={}
  for(const [s,sign] of [['L',1],['R',-1]]){
    const u=t+(sign===1?0:-.045)
    const lift=span(u,.38,1.25,2.96,3.79)
    const lock=span(u,.64,1.28,2.92,3.59)
    const pad=headSpace(head,[sign*.436,-.14,.115])
    const path=at(u,[.58,.462,.045,.062],[.87,.503,.17,.102],[1.1,.501,.302,.099],
      [2.96,.497,.303,.117],[3.24,.5,.234,.121],[3.64,.421,.003,.102])
    path[0]*=sign
    const point=blend(path,pad,span(u,1.01,1.33,2.86,3.25))
    const arm=reachArm(s,[-2,-14,42],[-.12,.97,.21],rest,lift,point,lock,.19)
    Object.assign(body,arm.body);Object.assign(grip,arm.grip)
  }
  const shut={...scared,open:.48,round:.32,width:-.28,blinkL:1,blinkR:1,arc:-.26}
  const face=actFace(t,[[0,idle],[.23,still,{lookX:-.79,lookY:.46}],[.51,scared],[.75,scared,{open:.97,lookX:-.29}],
    [1.02,shut],[1.44,shut,{open:.42}],[1.92,shut,{open:.09}],[2.28,shut,{open:.3}],[2.61,shut,{open:.18}],
    [2.88,shut,{open:.12,blinkL:.22,lookX:-.61,iris:-.67}],[3.13,shut,{blinkL:.04,blinkR:.61,lookX:-.74,open:.18}],
    [3.38,scared,{lookX:-.68,iris:-.39,open:.26}],[3.77,still,{smile:-.44,lookX:-.39}],[4.08,still],[4.4,calm]],
    [[.24,.09],[3.71,.13]],[[.24,1.09,scared],[2.58,3.71,tense]])
  face.open+=.045*tremor
  return result(body,face,grip)
}
