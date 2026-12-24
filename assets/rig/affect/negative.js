// Additional single-shot reactions. Kept outside the numbered bank and
// the first affect pack so existing indices and entry points stay stable.
import {sat} from '../geometry.mjs'
import {negativeExpressions} from './negative/expressions.js'
import {sadness,anxious,afraid} from './negative/contact.js'
import {discouraged,boredOut,irritated,disappointed,lonely} from './negative/attitude.js'
export {negativeExpressions}

const takes=[
  ['Sadness',5.8,sadness,1.75,[[.8,'sad.gather'],[1.8,'sad.hold'],[3.1,'sad.wipe',{node:'Hand_L'}],[3.7,'sad.dry'],[5.4,'sad.recover']]],
  ['Discouraged',4.6,discouraged,2.3,[[.8,'spirit.drop'],[1.5,'arms.drop'],[2.9,'breath.release'],[4.2,'spirit.recover']]],
  ['Bored',5.6,boredOut,1.9,[[.9,'bored.glance'],[1.9,'bored.swing',{node:'Foot_L'}],[3.4,'bored.swing',{node:'Foot_L'}],[4.2,'bored.plant',{node:'Foot_L'}]]],
  ['Anxious',4.8,anxious,2.4,[[.4,'anxious.scan'],[1.2,'palms.meet'],[1.5,'palms.rub'],[3.6,'palms.release'],[4.4,'anxious.settle']]],
  ['Afraid',4.4,afraid,1.8,[[.5,'fear.start'],[.9,'fear.retreat'],[1.4,'fear.cover'],[1.6,'fear.shiver'],[2.9,'fear.peek'],[4.2,'fear.safe']]],
  ['Irritated',3.6,irritated,1.4,[[1.1,'stamp',{node:'Foot_R'}],[1.6,'stamp',{node:'Foot_R'}],[2,'stamp',{node:'Foot_R'}],[2.5,'irritated.turn']]],
  ['Disappointed',4.8,disappointed,2.86,[[1,'hope.offer',{node:'Hand_R'}],[1.5,'hope.wait'],[2.4,'hope.fade'],[2.6,'hope.lower'],[4.1,'hope.rest']]],
  ['Lonely',6.4,lonely,2.1,[[.4,'alone.look'],[1.6,'alone.far'],[3.9,'alone.lower'],[4.5,'alone.breathe'],[6.1,'alone.recover']]]
]

export const negativeMotions=takes.map(([id,duration,perform,poster,cues],i)=>({
  id,label:negativeExpressions[i][0],duration,poster:poster/duration,view:[0,0,4.5],loop:false,props:[],
  markers:cues.map(([at,event,detail])=>({at,event,...detail})),
  pose:t=>perform(sat(t)*duration)
}))
