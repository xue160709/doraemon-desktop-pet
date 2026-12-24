import {arms,tau} from '../../tracks.js'
import {actFace,idle,still,calm,low,bored,cross,letDown,alone} from './expressions.js'
import {zero,at,wave,span,result,stance,step} from './physical.js'

const {sin,cos}=Math

export function discouraged(t){
  // The eyes fall first, then the head. The arms reach their low point
  // last and swing only once, with no crying or hand-to-face gesture.
  const drop=wave(t,[0,0],[.43,.04],[.71,0],[1.36,1],[1.67,.92],[2.82,.97],[3.2,.84],[4.16,.11],[4.6,0])
  const release=wave(t,[0,0],[.47,-.26],[.77,-.33],[1.51,1],[1.93,.79],[2.31,.94],[2.91,.92],[3.38,.74],[4.6,0])
  const head=at(t,[0,...zero],[.6,-2,2,0],[.84,1,2,0],[1.34,24,1,1],[1.68,21,1,1],
    [2.37,25,-3,2],[2.97,23,-4,2],[3.61,10,-3,.4],[4.19,1,0,0],[4.6,...zero])
  const swing=wave(t,[0,0],[.81,1],[1.48,12],[1.96,-3],[2.4,5],[3.32,2],[4.6,0])
  const settle=wave(t,[0,0],[.87,.1],[1.39,2.7],[1.71,1.93],[2.59,2.25],[3.51,1.35],[4.5,0])
  return result({Head:head,Spine:[6.2*drop,-1.3*drop,.46*drop],
    ...arms([-swing,-5-9*release,-36-16*release],[0,-4*release,-1.5*release]),
    ...stance(0,0,settle),Bell:[-8*drop-.38*swing,0,1.5*drop],Tail:[10*drop,2*drop,0]},
    actFace(t,[[0,idle],[.38,still,{lookY:-.58}],[.76,low,{open:0,smile:-.56}],[1.32,low,{open:.28}],
      [1.99,low],[2.4,low,{open:.06,lookX:-.37}],[2.87,low,{open:0,lookX:-.44}],[3.41,low,{lookY:-.37,open:.09}],
      [3.81,still,{lookY:-.32,smile:-.17}],[4.6,calm]],[[.41,.11],[1.29,.134],[3.59,.157]],[[.41,3.59,low]]))
}

export function boredOut(t){
  // Open, wandering eyes throughout the hold. A toe swings out lazily
  // and another half swing trails off instead of turning into a march.
  const swing=wave(t,[0,0],[1.08,0],[1.48,.38],[1.91,.95],[2.27,.71],[2.67,.25],[2.91,.13],
    [3.35,.68],[3.65,.55],[4.18,0],[5.6,0])
  const lean=span(t,.35,1.32,4.02,5.38)
  const head=at(t,[0,...zero],[.41,2,2,1],[.92,4,12,-5],[1.61,4,14,-5],
    [2.19,8,10,-4],[2.82,11,7,-3],[3.56,7,9,-4],[4.08,3,4,-2],[4.57,-3,-12,3],[5.09,-2,-7,1],[5.6,...zero])
  const hips=stance(swing,39,0,12,12)
  return result({...hips,Head:head,Spine:[.84*lean,2*lean,-.65*swing],
    UpperArm_L:[2*swing,-5-6*lean,-36+7*swing],UpperArm_R:[-4*swing,5+7*lean,36-10*swing],
    Tail:[2*lean,lean*17*sin(tau*(t-.67)/2.25),0],Bell:[-1.5*lean,0,-3*swing]},
    actFace(t,[[0,idle],[.37,still,{lookX:.57}],[.91,bored],[1.68,bored,{lookY:-.09}],
      [2.04,bored,{lookY:-.38,lookX:.4}],[2.79,bored,{lookY:-.61,lookX:.32,crook:.09}],
      [3.51,bored,{lookX:.59,lookY:-.01}],[3.98,bored,{lookX:-.81,lookY:.23}],
      [4.46,still,{lookX:-.73,lookY:.24,open:.12,round:.78}],[5.07,still,{lookX:.13}],[5.6,calm]],
      [[.48,.1],[2.85,.097],[4.18,.092]]))
}

export function irritated(t){
  // Three shortening stamps. The same foot comes back to its mark and
  // the bell reacts just after impact. No two-arm angry shout.
  const stamp=wave(t,[0,0],[.55,0],[.87,.86],[.97,.77],[1.1,0],[1.21,0],[1.43,.74],[1.6,0],
    [1.68,0],[1.86,.71],[2,0],[3.6,0])
  const shock=wave(t,[0,0],[1.02,0],[1.13,1],[1.32,0],[1.54,0],[1.64,.84],[1.82,0],[1.97,0],[2.04,.79],[2.33,0])
  const tighten=span(t,.19,.72,2.39,3.29)
  const head=at(t,[0,...zero],[.33,0,-7,0],[.73,3,-12,3],[1.16,5,-11,1],
    [1.52,2,-8,1],[1.97,4,-8,1],[2.22,3,-10,1],[2.52,-2,11,-3],[2.8,1,13,-2],[3.21,5,4,0],[3.6,...zero])
  head[0]+=shock*2.4
  return result({...stance(-stamp,26,shock*1.85,5,1.5),Head:head,Spine:[tighten*1.9+shock*2.1,-1.5*tighten,.54*stamp],
    UpperArm_L:[-5*tighten,-5+6*tighten,-36+10*tighten+2*shock],
    UpperArm_R:[7*tighten,5+4*tighten,36-6*tighten+4*stamp],Forearm_R:[0,7*tighten,-6*tighten],
    Bell:[-2*tighten-7*shock+2*stamp,0,3.6*stamp],Tail:[4*tighten+5*shock,23*tighten*sin(tau*(t-.15)*1.49),0]},
    actFace(t,[[0,idle],[.31,still,{lookX:-.89,smile:-.31}],[.68,cross],[1.14,cross,{lookX:-.43,lookY:-.32}],
      [1.69,cross,{lookX:-.85,open:.02}],[2.08,cross,{lookX:-.52}],[2.38,cross,{lookX:.9}],
      [2.79,cross,{lookX:.66,blush:.21}],[3.09,still,{round:.47,open:.09,smile:-.48}],[3.6,calm]],
      [[.36,.085],[2.27,.088],[2.96,.132]],[[.36,2.96,cross]]))
}

export function disappointed(t){
  // Keep the outstretched palm still for the whole change of expression.
  // Its descent lags behind the gaze and outlasts the head movement.
  const want=span(t,.12,.92,2.1,3.98)
  const arm=at(t,[0,0,5,36],[.22,-2,9,37],[.62,-6,29,9],[.99,-8,49,-11],[1.53,-8,51,-11],
    [2.18,-8,51,-11],[2.57,-7,50,-9],[3.12,-5,41,8],[3.66,-3,21,29],[4.07,0,7,38],[4.8,0,5,36])
  const fore=at(t,[0,...zero],[.55,0,4,0],[.97,-2,19,-14],[2.29,-2,19,-14],[2.87,0,15,-5],[3.96,...zero])
  const head=at(t,[0,...zero],[.45,-4,-5,2],[1.03,-3,-5,2],[1.37,-4,-4,2],[1.83,-4,-5,2],[2.32,1,-6,1],
    [2.86,11,-9,1],[3.33,14,-11,2],[3.83,10,-9,2],[4.27,2,-4,0],[4.8,...zero])
  const tilt=wave(t,[0,0],[.89,3.2],[2.14,3.2],[2.95,1.44],[3.54,2.41],[4.8,0])
  const hope={open:.47,width:-.39,lookY:.62,iris:.82,blush:.32}
  return result({Head:head,Spine:[tilt,-1.9*want,.58*want],UpperArm_R:arm,Forearm_R:fore,
    UpperArm_L:[-3*want,-5-3*want,-36+6*want],Tail:[-4*want,11*want,0],Bell:[-tilt,0,-2*want]},
    actFace(t,[[0,idle],[.46,hope],[1.08,hope,{smile:1,lookX:-.17}],[1.44,hope,{open:.36}],
      [1.84,still,{lookX:-.22,lookY:.32,smile:.86,iris:.65,blush:.14}],[2.12,still,{smile:.45,iris:.35}],
      [2.38,still,{smile:-.29,lookX:-.42,lookY:-.51}],[2.75,letDown,{lookX:-.64}],[3.21,letDown,{lookX:-.64}],
      [3.7,letDown,{lookX:-.29,lookY:-.83}],[4.11,still,{smile:-.12,lookY:-.27}],[4.8,calm]],
      [[.25,.085],[2.32,.11],[3.97,.132]],[[2.32,3.97,letDown]]))
}

export function lonely(t){
  // Follow a distant point with the eyes, then turn with two small
  // planted steps. Leave the silhouette still for a full breath.
  const turn=span(t,18/30,46/30,146/30,174/30)
  const swing=step(t,18/30,32/30,1)+step(t,32/30,46/30,-1)+step(t,146/30,160/30,-1)+step(t,160/30,174/30,1)
  const head=at(t,[0,...zero],[.42,-2,12,-1],[.91,-2,20,-1],[1.6,-2,23,-2],[2.64,-3,23,-2],
    [3.32,1,22,-1],[3.93,11,20,1],[4.41,8,18,1],[4.83,2,-4,0],[5.5,-1,-9,1],[6.07,1,0,0],[6.4,...zero])
  const breathe=span(t,1.25,1.72,4.48,4.99)*cos(tau*(t-1.62)/2.48)
  const reach=span(t,.78,1.63,2.68,3.78)
  return result({...stance(.69*swing,16,0,2,2),Root:[0,26*turn,0],Head:head,
    Spine:[1.45*turn-.95*breathe,1.2*turn,0],UpperArm_L:[-7*reach,-5-16*reach,-36+10*reach],
    UpperArm_R:[-2*turn,5+3*turn,36+4.1*turn],Tail:[9*turn,6*breathe,0],Bell:[.72*breathe-1.8*turn,0,-.7*swing]},
    actFace(t,[[0,idle],[.35,still,{lookX:.84,lookY:.38}],[1.17,alone],[2.01,alone,{lookX:.66}],[2.71,alone,{lookY:.29}],
      [3.33,alone,{lookX:.34,lookY:-.34}],[3.92,alone,{lookX:-.18,lookY:-.78}],
      [4.18,still,{smile:-.33,blinkL:1,blinkR:1,arc:-.62}],[4.47,still,{smile:-.1,blinkL:1,blinkR:1,arc:-.61}],
      [4.81,still,{lookX:-.81,lookY:.17}],[5.45,calm,{lookX:-.28}],[5.98,calm,{iris:.19}],[6.4,calm]],
      [[.63,.097],[3.04,.125],[5.68,.106]]))
}
