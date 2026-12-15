import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { companion, preferences, defaults, zones, selectedWidth } from '../src/behavior.js'
const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const {moves,faces}=catalog
const make=()=>companion(catalog,null,()=>.3)
const active=c=>moves[c.state.index].id

test('extra large defaults to twice large and remembers its own scale',()=>{
  const c=make()
  const set=value=>c.command({type:'set',value})
  set({size:640})
  assert.equal(selectedWidth(c.state),640)
  set({xlWidth:864})
  set({size:320})
  assert.equal(selectedWidth(c.state),320)
  set({size:640})
  assert.equal(selectedWidth(preferences(c.state)),864)
  assert.equal(preferences({xlWidth:10000}).xlWidth,640)
})

test('each authored clip plays once and returns to idle',()=>{
  const raw=readFileSync('dist/pet.glb')
  const doc=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)))
  assert.equal(moves.length,32)
  assert.equal(faces.length,35)
  assert.deepEqual(faces.slice(32),['轻声哼唱','跟拍唱','闭眼高音'])
  assert.deepEqual(doc.animations.map(m=>m.name),moves.map(m=>m.id))
  const c=make()
  for(const [i,m] of moves.entries()) {
    c.command({type:'play',value:i})
    assert.equal(active(c),m.id)
    c.tick(m.duration-.01)
    assert.equal(c.state.mode,'playing')
    c.tick(.02)
    assert.equal(c.state.mode,'idle')
  }
})

test('only user-initiated playback has a stop control, including while paused',()=>{
  const c=make()
  c.act('Wave')
  assert.equal(c.state.manual,false)
  for(const type of ['random','next','play']) {
    c.command({type,value:0})
    c.command({type:'pause'})
    assert.equal(c.state.manual,true)
    c.touch('head',0)
    assert.equal(c.state.manual,false)
  }
  c.command({type:'duet'})
  assert.equal(c.state.manual,true)
  c.command({type:'stop'})
  assert.equal(c.state.manual,false)
})

test('sequence visits all 32 actions in order, pause freezes time, then stops',()=>{
  const c=make()
  c.command({type:'sequence'})
  for(const [index,m] of moves.entries()) {
    assert.equal(c.state.index,index)
    assert.equal(c.state.manual,true)
    c.command({type:'pause'})
    c.tick(5)
    assert.equal(c.state.elapsed,0)
    c.command({type:'pause'})
    c.tick(m.duration)
  }
  assert.equal(c.state.sequence,false)
  assert.equal(c.state.manual,false)
  assert.equal(c.state.mode,'idle')
})

test('all tap reactions map to real clips, including repeated taps and wake',()=>{
  for(const [zone,actions] of Object.entries(zones)) {
    const c=make()
    actions.forEach((id,i)=>{c.touch(zone,i*4000);assert.equal(active(c),id)})
  }
  const c=make()
  for(let i=0;i<4;i++) c.touch('head',i*600)
  assert.equal(active(c),'Angry')
  c.command({type:'sleep'})
  c.tick(360)
  assert.equal(c.state.mode,'sleep')
  c.touch('head',360000)
  assert.equal(active(c),'Startle')
  c.drag()
  assert.equal(c.state.mode,'drag')
  c.drop()
  assert.equal(active(c),'Balance')
})

test('idle timer respects the pocket and preferences, face can be unpinned',()=>{
  const c=make()
  c.tick(100,true)
  assert.equal(c.state.mode,'idle')
  c.tick(100)
  assert.equal(c.state.mode,'playing')
  c.command({type:'set',value:{autonomous:false}})
  c.command({type:'stop'})
  c.tick(500)
  assert.equal(c.state.mode,'idle')
  c.command({type:'face',value:5})
  c.act('Run')
  assert.equal(c.state.face,5)
  c.command({type:'face',value:5})
  assert.equal(c.state.face,-1)
  assert.deepEqual(preferences({size:500,autonomous:'oops',elapsed:3}),defaults)
  assert.equal(preferences({size:192}).size,192)
})
