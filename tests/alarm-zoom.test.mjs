import {test} from 'node:test'
import assert from 'node:assert/strict'
import {alarmZoom,inset,reminderWidth} from '../src/alarm-zoom.js'

test('only standard sizes grow, and compact reminders still fit the 9:8 frame',()=>{
  for(const [base,full,small] of [[192,288,224],[256,384,296],[320,480,368],[480,480,480],[640,640,640],[960,960,960]]) {
    assert.equal(reminderWidth(base,true,false),full)
    assert.equal(reminderWidth(base,true,true),small)
    assert.equal(reminderWidth(base,false,true),base)
    assert.ok(Number.isInteger(small*1.125))
  }
})

test('return animation respects offsets at either screen edge',()=>{
  const layout={width:384,offset:{x:128,y:0}}
  assert.equal(inset(layout,256,256),'translate(128px,0px) scale('+256/384+')')
  assert.equal(inset(layout,256,296),'translate(88px,0px) scale('+296/384+')')
  layout.offset={x:0,y:144}
  assert.equal(inset(layout,256,296),'translate(0px,99px) scale('+296/384+')')
})

test('sampling does not restart the 30 second wait, and a drag defers zoom',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const calls=[]
  let dragging=true
  const zoom=alarmZoom({selected:()=>256,animated:()=>false,busy:()=>dragging,
    apply:({display})=>{calls.push(display);return {width:display,limit:640}}})
  await zoom.resize(true)
  const alarm={}
  zoom.show(alarm)
  assert.deepEqual(calls,[256])
  dragging=false
  zoom.sync()
  t.mock.timers.tick(29000)
  zoom.show(alarm)
  assert.deepEqual(calls,[256,384])
  t.mock.timers.tick(1000)
  zoom.show(null)
  zoom.show({})
  zoom.show(null)
  t.mock.timers.tick(30000)
  assert.deepEqual(calls,[256,384,296,256,384,256])
})
