// Offline asset build. Reuses the studio's corrective solver and writes
// only the new clips, never the base model, catalogue or public directory.
import {readFileSync,mkdirSync,renameSync,writeFileSync} from 'node:fs'
import {Vector3} from 'three'
import {strict as assert} from 'node:assert'
import validator from '../../../../model-studio/node_modules/gltf-validator/index.js'
import {loadGltf,hash,baseDigest,fps} from '../../../../model-studio/story-src/common.mjs'
import {sourceTracks} from '../../../../model-studio/story-src/project.mjs'
import {gripPlayer} from '../../../../model-studio/story-src/grips.mjs'
import {animationAsset} from '../../../../model-studio/story-src/gltf.mjs'
import {affectMotions} from '../affect.js'

const file=path=>new URL(path,import.meta.url)
const bytes=readFileSync(file('../../Doraemon-Actions.glb'))
assert.equal(hash(bytes),baseDigest,'Studio and pet must share the same surface basis')
const base=await loadGltf(bytes),ref=base.animations[0].tracks.map(t=>[t.name,t.getValueSize()])
const {scene}=await loadGltf(readFileSync(file('../../../../model-studio/Doraemon.glb')))
const args=process.argv.slice(2),negative=args.includes('--negative')
// The new cross-body gestures need a stronger shoulder fit in the existing
// 54-surface basis. The first bank keeps the original solver weighting.
const play=gripPlayer(scene),tracks=sourceTracks(scene,base,negative?20:5)
const root=tracks.findIndex(tr=>tr.name==='Root'&&tr.path==='translation')
const ankles=['Foot_L','Foot_R'].map(k=>scene.getObjectByName(k))
// Solve the planar root path backwards from the final standing mark.
// The lower shoe supports the turn. A switch takes place at double contact.
function plant(frames,poses){
  for(let i=frames.length-2;i>=0;i--){
    const p=poses[i],next=poses[i+1]
    const support=p[0].y+next[0].y<=p[1].y+next[1].y?0:1
    frames[i][root][0]=frames[i+1][root][0]+next[support].x-p[support].x
    frames[i][root][2]=frames[i+1][root][2]+next[support].z-p[support].z
  }
}
const bank=negative?(await import('./negative.js')).negativeMotions:affectMotions
const chosen=args.filter(arg=>arg!=='--negative')
const plantNegative=new Set(['Discouraged','Bored','Afraid','Irritated','Lonely'])
assert.ok(chosen.every(id=>bank.find(m=>m.id===id)))
mkdirSync(file('baked/'),{recursive:true})
for(const clip of bank){
  if(chosen.length&&!chosen.includes(clip.id))continue
  const begin=performance.now(),frames=[],poses=[],n=Math.round(clip.duration*fps)
  assert(Math.abs(clip.duration*fps-n)<1e-6)
  for(let i=0;i<=n;i++){
    const phase=i/n
    play(clip,phase)
    const frame=tracks.map(tr=>tr.sample())
    if(clip.id==='MakePeace'||plantNegative.has(clip.id))poses.push(ankles.map(b=>b.getWorldPosition(new Vector3())))
    frames.push(frame)
  }
  if(poses.length)plant(frames,poses)
  const data=animationAsset(clip,tracks,frames)
  const {issues}=await validator.validateBytes(new Uint8Array(data))
  assert.equal(issues.numErrors+issues.numWarnings,0,JSON.stringify(issues.messages.slice(0,4)))
  const {animations,parser}=await loadGltf(data),[anim]=animations
  assert.equal(animations.length,1)
  assert.equal(anim.name,clip.id)
  assert(Math.abs(anim.duration-clip.duration)<1e-5)
  assert.deepEqual(anim.tracks.map(t=>[t.name,t.getValueSize()]),ref)
  assert.deepEqual(parser.json.animations[0].extras.markers,clip.markers)
  assert(anim.tracks.every(tr=>tr.values.every(Number.isFinite)))
  const dest='baked/'+clip.id+'.glb',tmp=dest+'.'+process.pid+'.part'
  writeFileSync(file(tmp),data)
  renameSync(file(tmp),file(dest))
  console.log(clip.id,frames.length,'frames,',anim.tracks.length,'tracks,',data.length,'bytes in',((performance.now()-begin)/1000).toFixed(2),'s')
}
