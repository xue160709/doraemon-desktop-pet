import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {flightDirector} from '../src/flight.js'
import {sceneScore} from '../src/score.js'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const scores=Object.fromEntries(catalog.scenes.filter(c=>c.flight || c.portal).map(c=>[c.id,sceneScore(c)]))
const doors=Object.fromEntries(catalog.scenes.filter(c=>c.portal).map(c=>[c.id,c]))
function rig(random=()=>0) {
  const history=[],events=[],drawn=[],cues=[]
  const spin={rotation:{y:0}}
  const controller=flightDirector({scores,doors,random,
    draw(frame,dt,rotor){
      rotor(spin)
      assert.equal(spin.rotation.y,frame.rotor)
      drawn.push(frame)
      history.push('draw '+frame.id)
    },
    commit:(generation,cut)=>{events.push([generation,cut]);history.push('commit '+generation)},
    cue:s=>cues.push(s),
    leave:()=>history.push('left'),
    land:returned=>history.push(returned?'returned':'reversed')
  })
  function request(n,visible,animated=true) {controller.request({generation:n,visible},animated)}
  function confirm(n,visible,immediate=false) {return controller.confirmed({generation:n,visible,immediate})}
  function run(t,hz=60) {for(let n=Math.ceil(t*hz),i=0;i<n;i++)controller.step(t/n)}
  return {controller,history,events,drawn,cues,request,confirm,run}
}

test('finish the last airborne frame before hiding and prime an invisible frame before showing',()=>{
  const f=rig()
  f.request(1,false)
  f.run(1.94)
  assert.deepEqual(f.events,[])
  f.run(.26)
  assert.deepEqual(f.history.slice(-2),['draw FlyOut','commit 1'])
  assert.equal(f.drawn.at(-1).time,2.2)
  assert.equal(f.controller.active(),true)
  f.confirm(1,false)
  assert.equal(f.controller.active(),false)
  f.request(2,true)
  assert.deepEqual(f.history.slice(-3),['left','draw FlyIn','commit 2'])
  assert.equal(f.drawn.at(-1).time,0)
  f.confirm(2,true)
  f.run(2.2)
  assert.deepEqual(f.cues,['takeoff','approach','land'])
  assert.equal(f.history.at(-1),'returned')
  assert.equal(f.controller.active(),false)
})

test('a late hide acknowledgment cannot win a newer in-flight return',()=>{
  const f=rig()
  f.request(1,false)
  f.run(2.2)
  f.request(2,true)
  assert.equal(f.confirm(1,false),false)
  f.confirm(2,true)
  f.run(2.2)
  assert.equal(f.history.at(-1),'reversed')
  assert.ok(!f.history.includes('left'))
  assert.equal(f.controller.current().hidden,false)
})

test('braking never teleports the actor or reverses the rotor under repeated rapid toggles',()=>{
  for(const hz of [30,60,120,144]) {
    const f=rig()
    for(const [i,t] of [1.14,.21,.48,.07,.19,.32,.55,2.3].entries()) {
      f.request(i+1,i%2===1)
      if(i%2) f.confirm(i+1,true)
      f.run(t,hz)
    }
    const phase=p=>p.id==='FlyOut'?p.time:2.2-p.time
    for(let i=1;i<f.drawn.length;i++){
      const a=f.drawn[i-1],b=f.drawn[i]
      assert.ok(Math.abs(phase(b)-phase(a))<=1/hz+1e-7)
      assert.ok(b.rotor>=a.rotor)
    }
    assert.equal(f.history.at(-1),'reversed')
    assert.deepEqual(f.events.map(e=>e[0]),[2,4,6,8])
    assert.equal(f.cues.filter(s=>s==='land').length,1)
  }
})

test('no effects and a renderer watchdog can complete without relying on another frame',()=>{
  const f=rig()
  f.request(1,false,false)
  assert.equal(f.drawn.length,0)
  assert.deepEqual(f.events,[[1,true]])
  f.confirm(1,false,true)
  f.request(2,true)
  assert.equal(f.drawn.at(-1).time,0)
  f.confirm(2,true,true)
  assert.equal(f.controller.active(),false)
  f.request(3,false)
  f.run(.3)
  f.confirm(3,false,true)
  f.run(8)
  assert.deepEqual(f.events.map(e=>e[0]),[1,2])
  assert.equal(f.controller.current().hidden,true)
})

test('coalesced requests, out-of-order completions and duplicate callbacks are harmless',()=>{
  const f=rig()
  f.request(2,true)
  assert.equal(f.drawn.length,0)
  assert.deepEqual(f.events,[[2,true]])
  assert.equal(f.confirm(2,true,true),true)
  f.request(1,false)
  assert.equal(f.controller.active(),false)
  f.request(3,false)
  f.run(2.2)
  assert.equal(f.confirm(3,false),true)
  assert.equal(f.confirm(3,false),false)
  assert.equal(f.history.filter(s=>s==='left').length,1)
})

test('each departure and return independently selects a prop at the 50% boundary',()=>{
  for(const out of [.49999,.5]) for(const back of [.49999,.5]) {
    const draws=[out,back]
    const f=rig(()=>draws.shift())
    f.request(1,false)
    assert.equal(f.drawn[0].id,out<.5?'FlyOut':'DoorOut')
    f.run(out<.5?2.2:3.4)
    assert.deepEqual(f.events,[[1,false]])
    f.confirm(1,false)
    f.request(2,true)
    assert.equal(f.drawn.at(-1).id,back<.5?'FlyIn':'DoorIn')
    assert.equal(f.drawn.at(-1).time,0)
    f.confirm(2,true)
    f.run(back<.5?2.2:2.9)
    assert.equal(f.history.at(-1),'returned')
    assert.equal(draws.length,0)
  }
})

test('reversing a door trip keeps the same take and cancels the hide',()=>{
  let picks=0
  const f=rig(()=>{picks++;return .8})
  f.request(1,false)
  f.run(2.4)
  const t=f.drawn.at(-1).time
  f.request(2,true)
  assert.equal(f.drawn.at(-1).time,t)
  f.confirm(2,true)
  f.run(3)
  assert.equal(picks,1)
  assert.ok(f.drawn.every(frame=>frame.id==='DoorOut'))
  assert.equal(f.drawn.at(-1).time,0)
  assert.deepEqual(f.events,[[2,false]])
  assert.equal(f.history.at(-1),'reversed')
})

test('an immediate quiet hide still delivers the note after an animated return',()=>{
  const f=rig()
  f.request(1,false,false)
  assert.equal(f.confirm(1,false,true),true)
  f.request(2,true)
  f.confirm(2,true)
  f.run(2.3)
  assert.equal(f.history.at(-1),'returned')
  assert.equal(f.history.filter(s=>s==='returned').length,1)
})

test('a slow first propeller frame catches up without skipping the entire climb or repeating a cue',()=>{
  const f=rig()
  f.request(1,false)
  f.controller.step(.8)
  assert.ok(Math.abs(f.drawn.at(-1).time-.15)<1e-6,'first delayed frame stays bounded')
  f.run(.32)
  assert.ok(Math.abs(f.drawn.at(-1).time-1.12)<1e-6,'caught up by midair')
  for(let i=1;i<f.drawn.length;i++)assert.ok(f.drawn[i].time-f.drawn[i-1].time<=.15+1e-6)
  f.run(1.08)
  assert.deepEqual(f.events,[[1,false]])
  assert.deepEqual(f.cues,['takeoff'])
})

test('reversing drops the previous flight delay and a long suspension never replays it',()=>{
  const f=rig()
  f.request(1,false)
  f.controller.step(.7)
  f.request(2,true)
  f.confirm(2,true)
  const start=f.drawn.at(-1).time
  f.run(1/60)
  assert.ok(Math.abs(f.drawn.at(-1).time-start)<=1/60+1e-6)
  f.run(.5)
  assert.equal(f.history.at(-1),'reversed')
  f.request(3,false)
  f.controller.step(45)
  f.run(.3)
  assert.ok(f.drawn.at(-1).time<=.45+1e-6)
  assert.ok(f.controller.active())
})
