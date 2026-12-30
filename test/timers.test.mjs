import test from 'node:test'
import assert from 'node:assert/strict'
import {timerStep,plan,formatTime,restoreTimer,nextTime,remaining} from '../src/timers.js'
const now=new Date(2026,11,14,15,0).getTime()
const start=p=>timerStep(null,'start',now,p)
const minute=60000

test('pause, reload, resume, snooze and stop use absolute deadlines',()=>{
  let timer=start({minutes:2})
  assert.equal(timerStep(timer,'start',now,{type:'pomodoro'}),timer)
  timer=timerStep(timer,'pause',now+30000)
  assert.equal(remaining(timer,now+10*minute),90000)
  timer=restoreTimer(JSON.parse(JSON.stringify(timer)),now+10*minute)
  timer=timerStep(timer,'resume',now+10*minute)
  assert.equal(timer.end,now+11.5*minute)
  timer=timerStep(timer,'tick',timer.end)
  assert.equal(timer.status,'due')
  assert.equal(timerStep(timer,'tick',timer.end+minute),timer)
  timer=timerStep(timer,'snooze',now+12*minute)
  assert.equal(timer.end,now+17*minute)
  assert.equal(timerStep(timer,'cancel',now+13*minute),null)
})
test('one due notification after sleep, interval resets only on acknowledgement',()=>{
  const later=now+90*minute
  let alarm=restoreTimer(start({type:'every',minutes:15}),later)
  assert.equal(alarm.status,'due')
  alarm=timerStep(alarm,'confirm',later)
  assert.equal(alarm.end,later+15*minute)
  const once=restoreTimer(start({minutes:15}),later)
  assert.equal(timerStep(once,'confirm',later),null)
  assert.equal(nextTime('14:30',now),new Date(2026,11,15,14,30).getTime())
  assert.equal(start({type:'at',at:'15:30'}).end,now+30*minute)
})
test('full Pomodoro sequence only advances when confirmed',()=>{
  let item=start({type:'pomodoro',focus:25,short:5,long:12,rounds:3})
  for(const [stage,round,duration] of [['focus',1,25],['short',1,5],['focus',2,25],['short',2,5],['focus',3,25],['long',3,12]]) {
    assert.deepEqual([item.stage,item.round,item.duration],[stage,round,duration*minute])
    const when=item.end+1000000
    item=restoreTimer(item,when)
    assert.equal(item.status,'due')
    item=timerStep(item,'confirm',when)
  }
  assert.equal(item,null)
})
test('bad preferences and snapshots do not create a false alarm',()=>{
  assert.equal(plan({minutes:0}).minutes,45)
  assert.equal(plan({rounds:0}).rounds,4)
  assert.equal(plan({at:'99:30'}).at,'15:00')
  assert.equal(restoreTimer({...start(),end:NaN},now),null)
  assert.equal(restoreTimer({...start(),stage:'short'},now),null)
  assert.equal(restoreTimer({...start(),status:'paused',left:0},now),null)
  assert.equal(formatTime(1),'00:01')
  assert.equal(formatTime(60*minute),'01:00:00')
})
