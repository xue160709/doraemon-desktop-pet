// Additive performances. Import this entry separately from the numbered
// catalogue. Durations and cue times are seconds, pose() takes phase 0..1.
import {sat} from './geometry.mjs'
import {nuzzle,quiet,makePeace,invite,recognize} from './affect/acting.js'
import {point,gift,heldProps,ink} from './affect/held.js'
export {applyAffectProp} from './affect/held.js'
export {affectExpressions} from './affect/faces.js'

function motion(id,label,duration,pose,poster,cues,loop=false){
  const prop=heldProps[id]
  return {id,label,duration,poster:poster/duration,view:[0,0,4.5],loop,
    props:prop?[prop.id]:[],markers:cues.map(([at,event,extra])=>({at,event,...extra})),
    pose:t=>pose(sat(t)*duration)}
}
const brush=[[.3,'nuzzle.look'],[.7,'nuzzle.lean'],[1.6,'nuzzle.rub'],[2.4,'nuzzle.rest']]
export const affectMotions=[
  motion('NuzzleL','轻抚 · 左',2.4,t=>nuzzle(t,-1),.9,brush,true),
  motion('NuzzleR','轻抚 · 右',2.4,t=>nuzzle(t,1),.9,brush,true),
  motion('QuietCompany','安静陪伴',12,quiet,5.6,[[4.3,'company.look'],[6.2,'company.nod']],true),
  motion('MakePeace','慢慢和好',4.6,makePeace,3.7,[[.7,'peace.look'],[2.2,'peace.soften'],[2.7,'peace.halfStep'],[3.8,'peace.near']]),
  motion('PointClue','指着线索求助',heldProps.PointClue.duration,point,2.4,
    [[1.1,'map.open'],[2.4,'map.point',{node:'Hand_L',part:'MapEast',offset:[...ink]}],[3.1,'map.ask'],[4.5,'map.close']]),
  motion('InviteSoft','轻轻邀请',3.4,invite,1.1,[[1.1,'invite.beckon'],[1.6,'invite.wait'],[2.3,'invite.release']]),
  motion('Recognize','认出老朋友',3.8,recognize,1.9,[[.8,'recognize.eyes'],[1.4,'recognize.smile'],[2,'recognize.wave']]),
  motion('ReceiveGift','接住小半块',heldProps.ReceiveGift.duration,gift,3.4,
    [[1.6,'gift.receive',{node:'Small',hands:['Hand_L','Hand_R']}],[2.4,'gift.hold'],[3.3,'gift.look'],[4,'gift.thanks']])
]
