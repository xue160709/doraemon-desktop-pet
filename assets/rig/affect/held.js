import {Euler,Quaternion,Vector3} from 'three'
import {smooth,sat} from '../geometry.mjs'
import {track} from '../tracks.js'
import {faceAt,idle} from './faces.js'

const zero=[0,0,0],deg=Math.PI/180
const blend=(a,b,w)=>a.map((x,i)=>x+(b[i]-x)*w)
const ramp=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t))
function transform([x,y,z,rx,ry,rz],scale=1){
  const rotation=new Quaternion().setFromEuler(new Euler(rx*deg,ry*deg,rz*deg,'YXZ'))
  const translation=new Vector3(x,y,z)
  const at=offset=>new Vector3(...offset).applyQuaternion(rotation).add(translation).toArray()
  return {translation,rotation,scale,at}
}

// Degrees set the soft bend. Reach is applied after the existing sleeve
// correctives, sharing the residual between shoulder and forearm. Targets
// are positions of rigid sphere centres, in metres relative to Spine.
function held(head,spine,face,palms,reach,share){
  const body={Head:head,Spine:spine,Bell:[-spine[0],0,-head[2]*.45],Tail:[0,-head[1]*.72,0]}
  const grip={}
  for(const [side,sign] of [['L',1],['R',-1]]){
    const point=palms[side],[x,y]=point
    const lateral=smooth(.228,.305,Math.abs(x)),up=smooth(-.028,.137,y)
    const mirror=([a,b,c])=>[a,b*sign,c*sign]
    const u=blend([-2,-74,-6],[0,-62,-8],lateral)
    u[0]-=3.5*up;u[2]+=5.5*up
    const f=[0,-44+9*lateral,-3+6*up]
    const wing=smooth(0,.83,reach)
    body['UpperArm_'+side]=mirror(blend([0,-5,-36],u,wing))
    body['Forearm_'+side]=mirror(blend(zero,f,wing))
    const amount=smooth(.37,1,reach)
    if(amount>0)grip[side]={point,amount,share:share[side]}
  }
  return {body,face,grip,lift:0}
}

const mapPose=[.052,-.065,.330,-6,-1,-3]
const pocket=[0,.003,.104,90,0,0]
const paperShare=.1+.18*smooth(.228,.305,.241)
const palmRadius=.06945,pageEdge=.171,edge=pageEdge+palmRadius
export const ink=[.096,.042,.002]
function paper(t){
  // A folded page comes out edge first at the lip of the pocket.
  // Switch it off only when the full sheet is inside the body.
  const fold=1-ramp(t,.67,1.1,3.5,3.91),a=Math.PI*fold
  const scale=t<.35||t>4.27?0:1
  const root=track(t,[[0,...pocket],[.35,...pocket],[.44,0,.003,.155,90,0,0],
    [.55,0,.003,.233,78,0,0],[.69,0,-.048,.322,12,0,0],
    [.83,.003,-.05,.34,-9,1,3],[1.17,0,-.047,.371,-6,0,1],
    [1.42,.003,-.05,.36,-7,1,1],[2.18,...mapPose],[2.66,...mapPose],[3.14,.001,-.042,.366,-3,0,0],
    [3.5,0,-.04,.37,-2,0,0],[3.77,.003,-.05,.34,-9,1,3],[3.91,0,-.048,.322,12,0,0],
    [4.05,0,.003,.233,78,0,0],[4.16,0,.003,.155,90,0,0],[4.27,...pocket]])
  root[0]+=.0855*smooth(0,.53,fold)
  return {...transform(root,scale),fold,a,lip:.107*(1-ramp(t,.48,.68,3.92,4.12))}
}
function rollLeaf(p){
  // Roll the sphere over the back of PageEast, then pinch the closed
  // crease. The .003 m hinge offset matches the shipped paper thickness.
  const {a,fold}=p,arc=Math.PI/2*smooth(0,.205,fold)
  const extra=.005*Math.sin(2*arc)
  const d=pageEdge*(1-smooth(.145,.49,fold))+(palmRadius+extra)*Math.cos(arc)
  const z=-(.0858+extra)*Math.sin(arc)-.003
  const slide=[d*Math.cos(a)-z*Math.sin(a),0,.003+d*Math.sin(a)+z*Math.cos(a)]
  return blend(slide,[.0755+.015*(1-smooth(.64,1,fold)),0,.004],smooth(.38,.55,fold))
}

export function point(t){
  // The arm driver already eases both segments. Feed it a linear phase
  // and let the elbow clear the body before drawing the palms together.
  const p=paper(t),reach=sat(t/.45)*sat((4.6-t)/.45)
  const clear=ramp(t,1.57,2.1,2.69,3.12)
  const touch=[ink[0],ink[1],ink[2]+palmRadius]
  const free=p.fold>0?rollLeaf(p):track(t,[[1.56,edge,0,0],[1.84,.232,.021,.079],[2.15,.128,.046,.114],
    [2.4,...touch],[2.57,...touch],[2.79,.143,.045,.112],[2.98,.223,.033,.082],[3.17,edge,0,0]])
  const lock=smooth(.57,1,reach)
  const share=.135+lock*(paperShare-.085*smooth(0,.23,p.fold)-.135)
  const approach=(s,[x,y,z])=>blend([s*.246,-.063,.339],p.at([x,y+p.lip,z]),lock)
  // On contact, the centre of Hand_L is one palm radius in front of
  // the actual ink. Hand_R keeps the opposite edge still throughout.
  const pose=held(track(t,[[0,...zero],[.53,12,-2,0],[1.11,9,-7,1],[1.47,8,-8,1.5],[1.96,11,5,-1],
    [2.4,14,9,-1],[2.56,12,8,-1],[2.97,-3,1,-4.5],[3.59,-4,1,-4],[3.97,8,-1,0],[4.6,...zero]]),
    track(t,[[0,...zero],[.57,3,0,0],[1.38,2,-1,0],[2.35,3,2,0],[3.2,1,0,0],[3.9,3,0,0],[4.6,...zero]]),
    faceAt(t,[[0,idle],[.5,'专心听',{lookY:-.97}],[1.03,'思考',{lookY:-.94,lookX:-.56}],
      [1.55,'思考',{lookY:-.88,lookX:-.78}],[1.92,'专心听',{lookX:.74,lookY:-.93,smile:.14}],
      [2.43,'专心听',{lookX:.7,lookY:-1,smile:.21}],[2.59,'专心听',{lookX:.2,lookY:-.21}],
      [2.95,'思考',{lookX:0,lookY:.26,open:.21,iris:.48}],
      [3.46,'思考',{lookX:0,lookY:.19,open:.16,iris:.55}],
      [3.75,'专心听',{smile:.47}],[4.02,'专心听',{lookY:-.92}],[4.6,idle]],
      [.37,.091],[1.73,.09],[2.7,.082],[4.19,.11]),
    {L:approach(1,free),R:approach(-1,[-edge,0,0])},
    reach,{L:share-.084*clear,R:share})
  const scanning=ramp(t,.34,.4,1.7,1.76),asking=ramp(t,2.67,2.73,4.16,4.22)
  pose.face.brow=-.348*scanning-.57*asking
  pose.face.bias=.348*scanning+.032*asking
  return pose
}

// Small is the original left segment of the split cake, with its origin
// still at the centre of the whole. Rotate the cut edge upwards so both
// palms can cup the curved, baked rim. No second bun or hidden copy.
function piece(t){
  return transform(track(t,[[0,0,-.148,.569,15,0,90],[.42,0,-.119,.56,16,0,90],
    [1.15,0,.013,.496,19,0,90],[1.6,0,.046,.451,20,0,90],[1.73,0,.034,.445,21,0,90],
    [2.38,0,.089,.407,24,0,90],[2.75,0,.085,.405,23,0,90],[3.47,0,.083,.405,22,0,90],
    [3.96,0,.071,.403,22,0,90],[4.45,0,.083,.405,22,0,90]]))
}

export function gift(t){
  const p=piece(t),reach=smooth(.15,1.28,t)
  const [dx,dy,dz]=track(t,[[0,.273,-.064,.288],[.84,.254,-.075,.347],[1.19,.237,-.061,.389],
    [1.4,.225,-.051,.407],[1.6,.217,-.047,.418]])
  const grasp=smooth(1.24,1.6,t)
  // The real filling stands slightly proud of the two sponge layers.
  // The irregular edge has different tangencies on the two sides.
  const palm=s=>blend([s*dx,dy,dz],p.at([-.096,s===1?-.206049:.206938,0]),grasp)
  return held(track(t,[[0,...zero],[.47,9,0,1],[.83,8,0,1],[1.28,14,0,0],[1.6,12,0,0],[1.76,15,0,0],
    [2.48,11,0,1],[2.77,10,0,1],[3.26,-5,0,-3],[3.64,-4,0,-3],[3.99,7,0,0],[4.41,0,0,0],[4.8,0,0,0]]),
    track(t,[[0,...zero],[.47,1,0,0],[1.4,4.1,0,0],[1.74,4.7,0,0],[2.46,.7,0,0],[3.55,.75,0,0],
      [3.97,3,0,0],[4.41,.9,0,0]]),
    faceAt(t,[[0,idle],[.33,'专心听',{lookY:-.86,iris:.38}],[.65,'认出你',{lookY:-.85,round:.92,open:.16,blush:.08}],
      [1.11,'专心听',{lookY:-1,iris:.68}],[1.62,'专心听',{lookY:-.96,smile:.52,blush:.2}],
      [2.31,'专心听',{lookY:-.95,smile:.94,blush:.46}],[2.66,'专心听',{lookY:-.87,smile:.96,blush:.44}],
      [2.97,'专心听',{lookY:.18,blush:.37}],[3.32,'认出你',{open:.36,blush:.45}],
      [3.65,'认出你',{open:.26,blush:.47}],[3.99,'舒服',{open:.08}],[4.31,'专心听',{smile:.94,blush:.38}],
      [4.8,'专心听',{smile:.92,blush:.27}]],[.2,.09],[1.78,.098],[2.82,.094]),
    {L:palm(1),R:palm(-1)},reach,{L:.1,R:.1})
}

export const heldProps={
  PointClue:{id:'Wrapper',node:'Paper',clip:'PaperMap',sampleAt:3.2,duration:4.6,transform:paper},
  ReceiveGift:{id:'Dorayaki',node:'Small',duration:4.8,transform:piece}
}

// The original story players author every property touched here. Never
// change visibility of a child, a material, or an anchor. The next story
// sample (including a seek to frame zero) fully owns the prop again.
export function applyAffectProp(id,t,objects){
  const spec=heldProps[id]
  if(!spec)return false
  const slot=objects.find(item=>item.id===spec.id)
  if(!slot)return false
  const {object,players}=slot
  if(spec.clip){
    const play=players.get(spec.clip)
    if(!play)return false
    play(spec.sampleAt)
  }
  const node=object.getObjectByName(spec.node)
  if(id==='ReceiveGift')object.getObjectByName('Large').scale.setScalar(0)
  const pose=spec.transform(sat(t)*spec.duration)
  if(id==='PointClue'){
    const leaf=object.getObjectByName('PageEast')
    leaf.position.set(.003*Math.sin(pose.a),0,.003*(1-Math.cos(pose.a)))
    leaf.rotation.set(0,-pose.a,0)
  }
  node.position.copy(pose.translation)
  node.quaternion.copy(pose.rotation)
  node.scale.setScalar(pose.scale)
  object.visible=pose.scale>0
  return true
}
