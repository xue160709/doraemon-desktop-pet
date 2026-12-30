import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {companion} from '../src/behavior.js'
import {sceneScore} from '../src/score.js'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const sing=catalog.scenes.find(t=>t.id==='Sing')
const make=()=>companion(catalog,null,()=>.4)

test('automatic singing keeps the mic and the same scene across repeated loops',()=>{
  const c=make()
  c.act('Sing')
  const serial=c.state.serial
  for(let i=1;i<=2400;i++){
    c.tick(.125)
    assert.equal(c.state.scene,'Sing')
    assert.equal(c.state.serial,serial)
    assert.equal(c.state.elapsed,i*.125%sing.duration)
  }
  c.command({type:'pause'})
  c.tick(13)
  assert.equal(c.state.elapsed,4)
  c.command({type:'pause'})
  c.tick(4.25)
  assert.equal(c.state.elapsed,.25)
  c.command({type:'set',value:{autonomous:false}})
  assert.equal(c.state.scene,null)
})

test('the hand mic has a named animated track and no extra backing audio',()=>{
  const mic=catalog.props.find(p=>p.id==='Microphone')
  assert.equal(mic.anchor,'Hand_R')
  const bytes=readFileSync('dist/story/'+mic.file)
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  assert.deepEqual(doc.animations.map(a=>a.name),['StageMic','Sing'])
  const clip=doc.animations.find(a=>a.name===sing.id)
  const rotation=clip.channels.find(c=>doc.nodes[c.target.node].name===mic.root && c.target.path==='rotation')
  const times=doc.accessors[clip.samplers[rotation.sampler].input]
  assert.ok(times.count>2)
  assert.equal(times.max[0],sing.duration)
  assert.deepEqual(sceneScore(sing),[])
  assert.deepEqual(sing.expressions.map(e=>e.at*30),[34,64,176])
})

test('singing plays once with its own face, pauses and releases the mic on exit',()=>{
  const c=make()
  c.command({type:'face',value:34})
  c.command({type:'sing'})
  assert.ok(c.state.manual)
  assert.equal(c.state.scene,'Sing')
  c.tick(2)
  c.command({type:'set',value:{autonomous:false}})
  c.command({type:'pause'})
  c.tick(12)
  assert.equal(c.state.elapsed,2)
  c.command({type:'pause'})
  c.tick(6)
  assert.equal(c.state.mode,'idle')
  assert.equal(c.state.face,34)
  assert.equal(c.state.scene,null)
  for(const cancel of [()=>c.drag(),()=>c.depart(),()=>c.command({type:'stop'}),()=>c.command({type:'face',value:32}),()=>c.command({type:'sleep'}),()=>c.command({type:'play',value:0})]){
    c.command({type:'sing'})
    c.tick(1)
    assert.equal(c.state.scene,'Sing')
    cancel()
    assert.equal(c.state.scene,null)
  }
  c.act('Sing')
  assert.equal(c.state.manual,false)
  c.finishSong()
  assert.equal(c.state.mode,'idle')
  c.act('Dance')
  c.finishSong()
  assert.equal(c.state.mode,'playing')
})

test('the actual hand and microphone stay raised through breaths and three loop seams',async()=>{
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
  const {lazySampler}=await import('../src/sampler.js')
  const {micBridge}=await import('../src/singing.js')
  const {Vector3}=await import('three')
  const load=file=>new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('dist/'+file)).buffer,'')
  const [{scene:model},{animations},mic]=await Promise.all([
    load('pet.glb'),load('story/'+catalog.takes.file),load('story/'+catalog.props.find(p=>p.id==='Microphone').file)
  ])
  const take=animations.find(clip=>clip.name===sing.id)
  const hand=model.getObjectByName('Hand_R')
  hand.add(mic.scene)
  const root=mic.scene.getObjectByName('StageMicRoot')
  const sample=lazySampler(model,take),prop=lazySampler(mic.scene,mic.animations.find(a=>a.name==='Sing'))
  function pose(t,bridge){
    sample(t,bridge);prop(t,bridge)
    return root.getWorldPosition(new Vector3())
  }
  const down=pose(0,null)
  let prev,rotation,min=Infinity,jump=0,angle=0
  for(let i=0;i<=1440;i++){
    const t=(i%480)/60
    const p=pose(t,micBridge(t))
    min=Math.min(min,p.y-down.y)
    if(prev)jump=Math.max(jump,prev.distanceTo(p))
    if(rotation)angle=Math.max(angle,rotation.angleTo(root.quaternion))
    rotation=root.quaternion.clone()
    prev=p
  }
  console.log({min,jump,angle})
  assert.ok(min>.12 && jump<.04 && angle<.15)
})
