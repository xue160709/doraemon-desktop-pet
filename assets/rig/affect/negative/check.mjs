// Inspect the delivered GLBs with the same sampler that drives the pet.
// An optional id or --quick only diagnoses, never replaces the full report.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {Matrix4,Vector3} from 'three'
import validator from '../../../../../model-studio/node_modules/gltf-validator/index.js'
import {audit} from '../../../../../model-studio/src/audit.mjs'
import {loadGltf,hash,baseDigest,fmt,fps} from '../../../../../model-studio/story-src/common.mjs'
import {lazySampler} from '../../../../src/sampler.js'
import {floorSolver} from '../../ground.js'
import {faceDriver,neutral,expressions as originalFaces} from '../../face-rig.js'
import {px} from '../../geometry.mjs'
import {affectMotions,affectExpressions} from '../../affect.js'
import {negativeExpressions,negativeMotions} from '../negative.js'
import {contactSolver,radius} from './clearance.mjs'

const args=process.argv.slice(2),quick=args.includes('--quick'),chosen=args.filter(a=>a!=='--quick')
const path=f=>new URL(f,import.meta.url),read=f=>readFileSync(path(f))
const bytes=read('../../../Doraemon-Actions.glb')
assert.equal(hash(bytes),baseDigest)
const {scene,animations}=await loadGltf(bytes)
const node=name=>scene.getObjectByName(name)
const floor=floorSolver(scene),face=faceDriver(scene),stand=lazySampler(scene,animations.find(a=>a.name==='Wave'))
const fields=Object.keys(neutral)
const old=JSON.parse(read('../review/checks.json'))
assert(old.pass)
assert.deepEqual(old.samples.map(s=>s.id),affectMotions.map(m=>m.id))
assert.deepEqual(old.expressions.map(e=>e.label),affectExpressions.map(([name])=>name))
for(const s of old.samples)assert.equal(hash(read('../baked/'+s.id+'.glb')),s.sha256)
assert.equal(animations.length,32)
const ids=negativeMotions.map(m=>m.id)
assert.equal(ids.length,8)
assert(chosen.every(id=>ids.includes(id)))
assert.deepEqual(negativeMotions.map(m=>m.label),negativeExpressions.map(([label])=>label))
const labels=[...originalFaces,...affectExpressions,...negativeExpressions].map(([label])=>label)
assert.equal(new Set(labels).size,labels.length)
const allIds=[...animations.map(m=>m.name),...affectMotions.map(m=>m.id),...ids]
assert.equal(new Set(allIds).size,allIds.length)
const count=r=>r.zero+r.opposed+r.fold+r.split
const flagsOf=rows=>Object.entries(rows).filter(([,r])=>count(r)).map(([part,r])=>({part,count:count(r),worst:r.worst}))
const expressions=[]
for(const [label,f] of negativeExpressions){
  assert.deepEqual(Object.keys(f),fields)
  assert(Object.values(f).every(Number.isFinite))
  stand(0);face(f,0)
  const flags=flagsOf(audit(scene))
  expressions.push({label,flags})
  if(flags.length)console.warn(label,flags)
}
const sides=['L','R'],hands=sides.map(s=>node('Hand_'+s)),feet=sides.map(s=>node('Foot_'+s))
const solve=sides.map(s=>contactSolver(scene,s)),getWorld=n=>n.getWorldPosition(new Vector3())
const tracks=anim=>anim.tracks.map(tr=>[tr.name,tr.getValueSize()])
const ref=tracks(animations[0]),inv=new Matrix4(),v=new Vector3()
const samples=[]
for(const clip of negativeMotions){
  const {id,duration,markers}=clip
  if(chosen.length&&!chosen.includes(id))continue
  const bin=read('../baked/'+id+'.glb'),{issues}=await validator.validateBytes(new Uint8Array(bin))
  assert.equal(issues.numErrors+issues.numWarnings,0)
  const {animations:bank,parser}=await loadGltf(bin),[a]=bank
  assert.equal(bank.length,1)
  assert.equal(a.name,id)
  assert.equal(clip.loop,false)
  assert.deepEqual(clip.props,[])
  assert.deepEqual(parser.json.animations[0].extras.markers,markers)
  assert.deepEqual(tracks(a),ref)
  assert(Math.abs(a.duration-duration)<1e-5)
  assert(a.tracks.every(tr=>tr.values.every(Number.isFinite)))
  assert(markers.every(({at,node:name},i)=>at>=0&&at<=duration&&(!i||at>markers[i-1].at)
    &&Math.abs(at*fps-Math.round(at*fps))<1e-6&&(!name||node(name))))
  const play=lazySampler(scene,a),n=Math.round(duration*fps),problems=[],contacts={}
  let flags=0,checked=0,previous,lastFeet,slip=0,groundError=0,interpolatedGroundError=0,mouth=Infinity
  let handStep=0,handsGap=Infinity,maxRub=0,travel=0,closest={mm:Infinity}
  const step=8
  for(let k=0;k<=n*step;k++){
    const i=k/step,t=i/fps
    play(t)
    const low=floor(null),ground=Math.abs(Math.min(...low.map(p=>p.y))*1000)
    const palms=hands.map(getWorld),gap=1000*(palms[0].distanceTo(palms[1])-2*radius)
    handsGap=Math.min(handsGap,gap)
    if(id==='Anxious'&&t>=1.2&&t<=3.6)maxRub=Math.max(maxRub,gap)
    interpolatedGroundError=Math.max(interpolatedGroundError,ground)
    if(k%step)continue
    groundError=Math.max(groundError,ground)
    const root=node('Root').position
    if(!i||i===n)assert(Math.hypot(root.x,root.z)<.0005,id+' entry / exit offset')
    travel=Math.max(travel,-root.z*1000)
    const shoes=feet.map(getWorld)
    if(lastFeet){
      const support=shoes[0].y+lastFeet[0].y<=shoes[1].y+lastFeet[1].y?0:1
      const old=lastFeet[support],now=shoes[support]
      slip=Math.max(slip,Math.hypot(now.x-old.x,now.z-old.z)*1000)
    }
    if(previous)handStep=Math.max(handStep,...palms.map((p,k)=>p.distanceTo(previous[k])*1000))
    lastFeet=shoes;previous=palms
    const cue=markers.find(m=>Math.round(m.at*fps)===i)
    if(cue?.event==='stamp')(contacts.stampHeightMm??=[]).push(fmt(low[0].y*1e3))
    if(cue?.event==='bored.swing')(contacts.swingHeightMm??=[]).push(fmt(low[1].y*1e3))
    if(cue?.event==='bored.plant')contacts.plantHeightMm=fmt(low[1].y*1e3)
    if(quick&&i%9&&i!==n&&!cue)continue
    const posed=new Map(),issues=flagsOf(audit(scene,posed))
    for(const issue of issues){
      flags+=issue.count
      if(problems.length<12)problems.push({frame:i,...issue})
    }
    const near=solve.map((measure,j)=>measure(posed,palms[j]))
    near.forEach(({part,mm},j)=>{
      if(mm<closest.mm)closest={part,mm,side:sides[j],frame:i}
    })
    if(cue?.event==='sad.wipe')contacts.tear={part:near[0].part,mm:fmt(near[0].mm,4)}
    if(id==='Afraid'&&t>=1.4&&t<=2.85){
      contacts.maxCoverGapMm=Math.max(contacts.maxCoverGapMm??0,...near.map(c=>fmt(c.mm,4)))
      assert(near.every(c=>c.part==='Blue'))
    }
    inv.copy(node('Spine').matrixWorld).invert()
    for(const name of ['Mouth','Tongue']){
      const {points}=posed.get(node(name))
      for(let j=0;j<points.length;j+=3)mouth=Math.min(mouth,(v.fromArray(points,j).applyMatrix4(inv).y-136.1*px)*1000)
    }
    checked++
  }
  if(id==='Afraid')contacts.retreatMm=fmt(travel,3)
  if(id==='Anxious')contacts.maxRubGapMm=fmt(maxRub,4)
  const good={Sadness:()=>contacts.tear?.part==='Dew'&&contacts.tear.mm<1,
    Bored:()=>contacts.swingHeightMm.length===2&&Math.min(...contacts.swingHeightMm)>10&&Math.abs(contacts.plantHeightMm)<.05,
    Anxious:()=>maxRub<1.4,Afraid:()=>contacts.maxCoverGapMm<1&&travel>85,
    Irritated:()=>contacts.stampHeightMm.length===3&&contacts.stampHeightMm.every(v=>Math.abs(v)<.05)}
  const pass=!flags&&slip<.05&&groundError<.05&&interpolatedGroundError<1&&mouth>0&&closest.mm>0&&handsGap>=0&&(good[id]?.()??true)
  const row={id,pass,frames:n+1,checked,flags,markers:markers.length,tracks:a.tracks.length,bytes:bin.length,
    maxFloorErrorMm:fmt(groundError),maxInterpolatedFloorErrorMm:fmt(interpolatedGroundError),maxPlantSlipMm:fmt(slip,6),
    minMouthAboveCollarMm:fmt(mouth,3),minHandsGapMm:fmt(handsGap,5),maxPalmStepMm:fmt(handStep,2),
    nearestPalmSurface:{...closest,mm:fmt(closest.mm,4)},...contacts}
  console.log(JSON.stringify(row))
  if(problems.length)console.warn(JSON.stringify(problems.slice(0,3)))
  samples.push({...row,sha256:hash(bin),problems})
}
const pass=expressions.every(e=>!e.flags.length)&&samples.length>0&&samples.every(row=>row.pass)
const checked=samples.reduce((n,row)=>n+row.checked,0)
if(!quick&&!chosen.length){
  mkdirSync(path('review/'),{recursive:true})
  const tmp=path('review/checks.'+process.pid+'.json')
  writeFileSync(tmp,JSON.stringify({pass,baseDigest,previousBankVerified:true,fps,interpolationHz:fps*8,checked,expressions,samples},null,2)+'\n')
  renameSync(tmp,path('review/checks.json'))
}
assert(pass,'Review flagged frames, clearance or contacts')
console.log('Pass',samples.length,'clips,',checked,'poses and',expressions.length,'separate expressions')
