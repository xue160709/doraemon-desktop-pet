import test from 'node:test'
import assert from 'node:assert/strict'
import {motionClock} from '../src/cadence.js'
const idle={mode:'idle',gaze:true}

test('a pointer outside the body can drive the eyes at display cadence, then settle',()=>{
  const c=motionClock()
  assert.equal(c.rate(idle,0),14)
  c.move(-32,121,256,288,50)
  assert.equal(c.rate(idle,50),60)
  assert.ok(c.aim.x<-.8)
  assert.equal(c.pollDelay(60),12)
  c.move(288,110,256,288,130)
  assert.ok(c.aim.x>.8)
  assert.equal(c.rate(idle,540),60)
  c.move(288,110,256,288,620)
  assert.equal(c.pollDelay(680),32)
  assert.equal(c.rate(idle,680),14)
  c.move(1400,500,256,288,700)
  c.move(1800,670,256,288,1290)
  assert.equal(c.rate(idle,1290),14,'same saturated target is at rest')
})

test('motion, sleep, reduced power and disabled gaze have separate budgets',()=>{
  const c=motionClock()
  c.move(25,25,192,216,1)
  assert.equal(c.rate({...idle,gaze:false},30),14)
  assert.equal(c.rate({...idle,mode:'sleep'},30),8)
  for(const mode of ['idle','playing','drag']) {
    assert.equal(c.rate({...idle,mode},30),60)
    assert.equal(c.rate({...idle,mode,world:{conserve:true}},30),30)
  }
  assert.equal(c.rate({...idle,world:{conserve:true}},590),6)
})

test('switching clips on a jittery 60 Hz display does not drop a refresh',()=>{
  const c=motionClock(), state={mode:'playing'}
  for(let i=0;i<600;i++){
    const now=1000*i/60-2*Math.sin(i*.54)
    assert.ok(c.paint(state,now,i%25===0),'missed refresh '+i)
  }
})

test('fractional deadlines tolerate refresh jitter and do not burst after a stalled frame',()=>{
  for(const hz of [60,75,90,120,144,240]) {
    const c=motionClock()
    const state={mode:'playing'}
    let painted=0
    for(let i=0;i<hz*5;i++)
      if(c.paint(state,1000*i/hz+.88*Math.sin(i),false)) painted++
    assert.ok(Math.abs(painted-300)<4,hz+' Hz yielded '+painted)
    assert.ok(c.paint(state,7000,false))
    assert.ok(!c.paint(state,7003,false))
    assert.ok(c.paint(state,7005,true))
  }
})
