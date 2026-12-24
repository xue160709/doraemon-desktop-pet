// Run against the actual exported animation and production prop players.
// Optional clip ids restrict a repair pass. No changes to host state or files.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {Matrix4,Vector3,Triangle} from 'three'
import {audit} from '../../../../model-studio/src/audit.mjs'
import {loadGltf,hash,baseDigest,fmt,fps} from '../../../../model-studio/story-src/common.mjs'
import {affectMotions,affectExpressions,applyAffectProp} from '../affect.js'
import {floorSolver} from '../ground.js'
import {faceDriver,neutral} from '../face-rig.js'
import {px} from '../geometry.mjs'
import {lazySampler} from '../../../src/sampler.js'

const file=p=>new URL(p,import.meta.url)
const read=p=>readFileSync(file(p))
const bytes=read('../../Doraemon-Actions.glb')
assert.equal(hash(bytes),baseDigest)
const {scene,animations}=await loadGltf(bytes)
const node=id=>scene.getObjectByName(id)
const floor=floorSolver(scene),face=faceDriver(scene)
const args=process.argv.slice(2)
const quick=args.includes('--quick'),chosen=args.filter(id=>!id.startsWith('--'))
const manifest=JSON.parse(read('../../story/manifest.json'))
const objects=[]
const snapshot=object=>{
  const state=[]
  object.traverse(n=>state.push([n.name,n.visible,...n.position.toArray(),...n.quaternion.toArray(),...n.scale.toArray()]))
  return state
}
let restores=0
for(const [id,motion] of [['Wrapper','PointClue'],['Dorayaki','ReceiveGift']]){
  const spec=manifest.props.find(p=>p.id===id)
  const {scene:object,animations:anims}=await loadGltf(read('../../story/'+spec.file))
  const players=new Map(spec.clips.map(k=>[k,lazySampler(object,anims.find(a=>a.name===k))]))
  node(spec.anchor).add(object)
  objects.push({id,object,players})
  for(const clip of anims.filter(a=>players.has(a.name))){
    const play=players.get(clip.name)
    for(const t of [0,clip.duration*.51,clip.duration]){
      object.visible=true
      play(t)
      const before=snapshot(object)
      assert(applyAffectProp(motion,.55,objects))
      assert(applyAffectProp(motion,.02,objects))
      object.visible=true
      play(t)
      assert.deepEqual(snapshot(object),before,clip.name+' failed to restore '+id)
      restores++
    }
  }
  object.visible=false
}
console.log('Restored',restores,'original prop states')
const count=r=>r.zero+r.split+r.fold+r.opposed
const flagsOf=report=>Object.entries(report).filter(([,r])=>count(r)).map(([part,r])=>({part,count:count(r),worst:r.worst}))
const expressions=[]
for(const [label,values] of affectExpressions){
  assert.deepEqual(Object.keys(values),Object.keys(neutral))
  lazySampler(scene,animations.find(a=>a.name==='Wave'))(0)
  face(values,0)
  const flags=flagsOf(audit(scene))
  expressions.push({label,flags})
  if(flags.length)console.warn(label,flags)
}
const vec=new Vector3(),inv=new Matrix4()
const world=b=>b.getWorldPosition(new Vector3())
const small=objects[1].object.getObjectByName('Small'),large=objects[1].object.getObjectByName('Large')
const paper=objects[0].object.getObjectByName('Paper')
const hands=['L','R'].map(s=>node('Hand_'+s))
const feet=['L','R'].map(s=>node('Foot_'+s))
const samples=[],ref=animations[0].tracks.map(t=>[t.name,t.getValueSize()])
// Distance to the actual triangulated surfaces including the irregular
// bean layer. Measuring to the nearest vertex or crust misses its bulge.
function triangles(nodes){
  const result=[]
  for(const mesh of nodes){
    const {index,attributes}=mesh.geometry
    const v=i=>new Vector3().fromBufferAttribute(attributes.position,index.getX(i))
    for(let k=0;k<index.count;k+=3)result.push(new Triangle(v(k),v(k+1),v(k+2)))
  }
  return result
}
const pastry=triangles(small.children),cross=triangles([paper.getObjectByName('MapEast')])
function surfaceGap(v,facets){
  let best=Infinity
  for(const tri of facets)best=Math.min(best,tri.closestPointToPoint(v,vec).distanceToSquared(v))
  return (Math.sqrt(best)-.06945)*1000
}
for(const clip of affectMotions){
  if(chosen.length&&!chosen.includes(clip.id))continue
  const bin=read('baked/'+clip.id+'.glb')
  const {animations:[a],parser}=await loadGltf(bin)
  assert.equal(a.name,clip.id)
  assert.deepEqual(parser.json.animations[0].extras.markers,clip.markers)
  assert.deepEqual(a.tracks.map(t=>[t.name,t.getValueSize()]),ref)
  assert(Math.abs(a.duration-clip.duration)<1e-5)
  const play=lazySampler(scene,a),n=Math.round(clip.duration*fps)
  let planted=0,headGap=Infinity,lipGap=Infinity,flags=0,worst=0,prev,checked=0,loopError=0
  let lastFeet,slip=0
  const problems=[],contacts={}
  if(clip.loop){
    for(const tr of a.tracks){
      const len=tr.getValueSize()
      for(let k=0;k<len;k++)loopError=Math.max(loopError,Math.abs(tr.values[k]-tr.values[tr.values.length-len+k]))
    }
  }
  const pointAt=clip.markers.find(m=>m.event==='map.point')?.at
  const takeAt=clip.markers.find(m=>m.event==='gift.receive')?.at
  for(let i=0;i<=n;i++){
    const t=i/fps,s=i/n
    for(const slot of objects)slot.object.visible=false
    play(t)
    const applied=applyAffectProp(clip.id,s,objects)
    assert.equal(applied,clip.props.length>0)
    const low=floor(null)
    planted=Math.max(planted,Math.abs(Math.min(...low.map(v=>v.y))*1000))
    const shoes=feet.map(world)
    if(lastFeet){
      const support=shoes[0].y+lastFeet[0].y<=shoes[1].y+lastFeet[1].y?0:1
      const old=lastFeet[support],now=shoes[support]
      slip=Math.max(slip,Math.hypot(now.x-old.x,now.z-old.z)*1000)
    }
    lastFeet=shoes
    if(clip.id==='MakePeace'){
      if(i===81)contacts.halfStepMm=fmt((shoes[1].z-shoes[0].z)*1000,3)
      if(i===90)assert(Math.abs(shoes[1].z-shoes[0].z-.048)<.001)
      if(i===n)assert(Math.abs(shoes[1].z-shoes[0].z)<.001)
    }
    if(i===27&&clip.id.startsWith('Nuzzle')){
      contacts.crownXMm=fmt(world(node('Crown')).x*1000,2)
      assert((clip.id==='NuzzleL'?-1:1)*contacts.crownXMm>25)
    }
    const path=hands.map(world)
    if(prev)worst=Math.max(worst,...path.map((v,j)=>v.distanceTo(prev[j])*1000))
    prev=path
    inv.copy(node('Head').matrixWorld).invert()
    for(const p of path){
      vec.copy(p).applyMatrix4(inv).divideScalar(px)
      headGap=Math.min(headGap,(Math.hypot(vec.x,vec.y-7,vec.z)-322.5)*1000*px)
    }
    if(t===pointAt){
      const v=paper.worldToLocal(path[0].clone())
      contacts.mapLocal=v.toArray().map(x=>fmt(x,6))
      contacts.mapOffsetMm=fmt(v.distanceTo(new Vector3(.096,.042,.07145))*1000)
      contacts.mapInkGapMm=fmt(surfaceGap(v,cross),4)
      assert(contacts.mapOffsetMm<.1)
      assert.equal(paper.getObjectByName('MapEast').scale.x,1)
    }
    if(takeAt!=null){
      assert.equal(large.scale.lengthSq(),0)
      assert.equal(small.scale.x,1)
      const gaps=path.map(v=>surfaceGap(small.worldToLocal(v.clone()),pastry))
      if(t===takeAt)contacts.receiveGapMm=gaps.map(v=>fmt(v,4))
      if(t>=takeAt)contacts.worstHeldGapMm=Math.max(contacts.worstHeldGapMm??0,...gaps.map(g=>fmt(Math.abs(g),4)))
      else contacts.minApproachGapMm=Math.min(contacts.minApproachGapMm??Infinity,...gaps.map(g=>fmt(g,4)))
    }
    if(quick&&i%10&&i!==n&&!clip.markers.some(marker=>marker.at===t))continue
    const posed=new Map(),issues=flagsOf(audit(scene,posed))
    for(const issue of issues){
      flags+=issue.count
      if(problems.length<12)problems.push({frame:i,...issue})
    }
    inv.copy(node('Spine').matrixWorld).invert()
    for(const name of ['Mouth','Tongue']){
      const {points}=posed.get(node(name))
      for(let j=0;j<points.length;j+=3)lipGap=Math.min(lipGap,(vec.fromArray(points,j).applyMatrix4(inv).y-136.1*px)*1000)
    }
    checked++
  }
  const row={id:clip.id,frames:n+1,checked,flags,maxFloorErrorMm:fmt(planted),minHeadToHandMm:fmt(headGap,3),
    minMouthAboveCollarMm:fmt(lipGap,3),maxPalmStepMm:fmt(worst,2),maxPlantSlipMm:fmt(slip,6),loopError:fmt(loopError,7),...contacts}
  console.log(JSON.stringify(row))
  if(problems.length)console.warn(JSON.stringify(problems.slice(0,3)))
  samples.push({...row,sha256:hash(bin),problems})
}
const pass=!expressions.some(e=>e.flags.length)&&samples.length>0&&samples.every(row=>!row.flags&&
  row.maxFloorErrorMm<.05&&row.maxPlantSlipMm<.05&&row.minHeadToHandMm>0&&row.minMouthAboveCollarMm>0&&row.loopError<1e-5&&
  (row.worstHeldGapMm??0)<.05&&(row.minApproachGapMm??1)>0&&Math.abs(row.mapInkGapMm??0)<.05)
if(!quick&&!chosen.length){
  mkdirSync(file('review/'),{recursive:true})
  writeFileSync(file('review/checks.json'),JSON.stringify({pass,baseDigest,restores,expressions,samples},null,2)+'\n')
}
assert(pass,'Review flagged frames or contact')
console.log('Pass',samples.length,'clips,',samples.reduce((n,r)=>n+r.checked,0),'poses')
