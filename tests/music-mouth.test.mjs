import test from 'node:test'
import assert from 'node:assert/strict'
import {musicMouth} from '../src/music-mouth.js'
import {preferences} from '../src/behavior.js'
import {solveFace,faceNames} from '../assets/rig/face-rig.js'
import {Vector3} from 'three'

test('opt in, low/high bands and silent output',async()=>{
  assert.equal(preferences({}).musicMouth,false)
  let bands=[8000,50,10]
  const lips=musicMouth(async()=>bands)
  let t=100
  async function step(n){
    for(let i=0;i<n;i++){
      lips.sample('NetEase',t+=34)
      await new Promise(resolve=>setImmediate(resolve))
    }
    return lips.sample('NetEase',t)
  }
  const low=await step(10)
  assert(low.open>.5 && low.round>.8 && low.width<0)
  bands=[10,20,9000]
  const high=await step(10)
  assert(high.width>.45 && high.round<.1)
  bands=[0,0,0]
  assert((await step(9)).open<.02)
  assert.deepEqual(await step(50),{open:0,round:0,width:0,tongue:0,smile:.97})
  bands=null
  assert.equal(await step(11),null)
})
test('late responses are ignored after stopping',async()=>{
  let resolve
  const calls=[]
  const lips=musicMouth(name=>{calls.push(name);return name?new Promise(r=>resolve=r):Promise.resolve()})
  lips.sample('Spotify',100)
  lips.stop()
  resolve([1000,2000,100])
  await new Promise(r=>setImmediate(r))
  assert.equal(lips.sample('',145),null)
  assert.deepEqual(calls,['Spotify',''])
})
test('music touches lips and tongue but leaves gaze, blush and eyelids alone',()=>{
  const bones=new Map(faceNames.map(name=>[name,{name,position:new Vector3(1,2,3),userData:{origin:[0,0,0]}}]))
  const morph=[.6,.7,.8]
  const face=solveFace(name=>bones.get(name),[[morph,[['Blush',0],['Joy_L',1],['Ooh',2]]]])
  face.mouth({open:.3,round:1},0)
  assert.deepEqual(morph,[.6,.7,.7])
  assert.deepEqual(bones.get('Eye_L').position.toArray(),[1,2,3])
  assert.deepEqual(bones.get('Jaw').position.toArray(),[0,0,0])
})
test('brief gaps do not alternate between live and authored lips',async()=>{
  let bands=[3000,5000,1300]
  const lips=musicMouth(async()=>bands)
  lips.sample('Spotify',100)
  await new Promise(r=>setImmediate(r))
  bands=null
  const held=lips.sample('Spotify',134)
  assert.ok(held)
  await new Promise(r=>setImmediate(r))
  assert.equal(lips.sample('Spotify',250),held)
  assert.equal(lips.sample('Spotify',450),null)
})
test('accent, soft accompaniment and sustained note span the full range without snapping',async()=>{
  let bands=[0,0,0],t=100,previous=0
  const lips=musicMouth(async()=>bands)
  async function advance(n){
    let pose
    for(let i=0;i<n;i++){
      t+=34
      lips.sample('Spotify',t)
      await new Promise(r=>setImmediate(r))
      pose=lips.sample('Spotify',t)
      assert(Math.abs((pose?.open??0)-previous)<=.271)
      previous=pose?.open??0
    }
    return pose
  }
  assert.equal(await advance(10),null)
  bands=[6000,12000,500]
  assert((await advance(14)).open>.9)
  bands=[1200,400,100]
  assert.equal((await advance(12)).open,0)
  bands=[4000,13000,2000]
  assert((await advance(18)).open>.9)
})
