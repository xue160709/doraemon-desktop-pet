import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {motionClock} from '../src/cadence.js'
import {followController} from '../src/follow.js'
import {handPlay} from '../src/hand-play.js'
import {pointerInput} from '../src/pointer.js'
import {windowCommands} from '../src/window-commands.js'
import {textStore} from '../src/storage.js'

const {moves}=JSON.parse(readFileSync('dist/catalog.json'))
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve))
function deferred(){
  let resolve,reject
  const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail})
  return {promise,resolve,reject}
}

test('only a distant, stationary pointer backs off and a local move wakes it',()=>{
  const clock=motionClock()
  clock.move(-2000,30,256,288,10)
  assert.equal(clock.pollDelay(50),12)
  assert.equal(clock.pollDelay(300),32)
  assert.equal(clock.pollDelay(800),80)
  assert.equal(clock.pollDelay(800,true),32)
  clock.move(140,80,256,288,900)
  assert.equal(clock.pollDelay(901),12)
  assert.equal(clock.pollDelay(3000),32)
})

test('gestures respect display and power budgets, even on a high refresh panel',()=>{
  for(const hz of [60,90,120,144,240])for(const conserve of [true,false]){
    const clock=motionClock()
    let draws=0
    for(let i=0;i<hz*4;i++){
      if(clock.paint({mode:'idle',world:{conserve}},1000*i/hz,i===0,true))draws++
    }
    assert.ok(Math.abs(draws-4*(conserve?30:60))<=1,`${hz} Hz: ${draws}`)
  }
  const hand=handPlay(()=>{})
  hand.enable(true,42,true)
  const first=hand.frame(36,true)
  assert.equal(first.t,0)
  assert.equal(first.u,0)
})

test('local moves coalesce without another native read and invalidate pending samples',async()=>{
  const calls=[],samples=[],read=deferred()
  const input=pointerInput(name=>{calls.push(name);return read.promise},(...args)=>samples.push(args))
  const pending=input.frame(0,32)
  input.frame(40,32)
  input.move(1,2,0)
  input.move(3,4,1)
  input.frame(42,12)
  read.resolve({x:7,y:8,buttons:0})
  await pending
  assert.deepEqual(calls,['pointer'])
  assert.deepEqual(samples,[[3,4,1]])
})

test('a stale rejection cannot change click-through, and cannot release a newer read',async()=>{
  const old=deferred(),fresh=deferred(),pending=[old,fresh],calls=[],samples=[]
  const input=pointerInput(name=>{calls.push(name);return pending.shift().promise},x=>samples.push(x))
  const first=input.frame(0,32)
  input.reset()
  const second=input.frame(1,32)
  old.reject(Error('hidden'))
  await first
  input.frame(100,32)
  assert.deepEqual(calls,['pointer','pointer'])
  fresh.resolve({x:3,y:7})
  await second
  assert.deepEqual(samples,[3])
})

test('bad samples back off, leave recovery clickable and retry a failed hit change',async()=>{
  const calls=[]
  const input=pointerInput(async(name,args)=>{
    calls.push([name,args?.ignore])
    if(calls.length===2)throw Error('interrupted')
    return {x:Infinity}
  },()=>assert.fail('invalid input'))
  await input.frame(0,32)
  await input.frame(300,32)
  assert.equal(calls.length,2)
  await input.setHit(true)
  await input.setHit(true)
  await input.frame(401,32)
  assert.deepEqual(calls,[['pointer',undefined],['hit_test',false],['hit_test',false],['pointer',undefined]])
})

test('a failed drag sample does not reorder the final drop, restore or alarm resize',async()=>{
  const first=deferred(),calls=[]
  const request=windowCommands(async(name,args)=>{
    calls.push([name,args])
    if(calls.length===1)await first.promise
  })
  const move=request('drag_pet',{finish:false})
  const drop=request('drag_pet',{finish:true})
  const stop=request('mouse_mode',{enabled:false})
  const resize=request('resize_pet',{display:384})
  await nextTurn()
  await request('read_activity')
  assert.deepEqual(calls,[['drag_pet',{finish:false}],['read_activity',undefined]])
  first.reject(Error('window closed'))
  await assert.rejects(move,/closed/)
  await Promise.all([drop,stop,resize])
  assert.deepEqual(calls.slice(2),[['drag_pet',{finish:true}],['mouse_mode',{enabled:false}],['resize_pet',{display:384}]])
})

function setup(read) {
  const log=[],draws=[]
  const native=windowCommands((name,args)=>{
    log.push([name,args])
    return read(name,args)
  })
  const follow=followController({moves,native,now:()=>1000,
    stopped:scale=>log.push(['stopped',scale]),
    shrink:()=>({cancel(){},finished:Promise.resolve()}),
    paint:pose=>draws.push(pose.serial)})
  return {follow,log,draws}
}

test('stop during shrink or panel close cannot start a stale trip',async()=>{
  for(const panel of [true,false]) {
    const wait=deferred()
    const {follow,log}=setup(async name=>name==='hit_test'?wait.promise:undefined)
    const start=follow.start('hand',.5,panel?()=>wait.promise:null)
    await nextTurn()
    const stop=follow.stop()
    wait.resolve()
    await Promise.all([start,stop])
    assert.equal(follow.active,false)
    assert.deepEqual(log.filter(([name])=>name==='mouse_mode'),[['mouse_mode',{enabled:false}]])
  }
})

test('rapid follow toggles serialize the window, then ignore a previous trip completion',async()=>{
  const enable=deferred(),step=deferred()
  const {follow,log}=setup(async(name,args)=>{
    if(name==='mouse_mode' && args.enabled)return enable.promise
    if(name==='mouse_step')return step.promise
  })
  const start=follow.start('hand',1)
  await nextTurn()
  const stop=follow.stop()
  const restart=follow.start('manual',1)
  await nextTurn()
  assert.equal(log.filter(([name])=>name==='mouse_mode').length,1)
  enable.resolve()
  await Promise.all([start,stop,restart])
  assert.deepEqual(log.filter(([name])=>name==='mouse_mode').map(([,args])=>args.enabled),[true,false,true])
  follow.frame(1010,false)
  follow.frame(1100,false)
  assert.equal(log.filter(([name])=>name==='mouse_step').length,1)
  await follow.stop()
  await follow.start('hand',1)
  step.resolve({motion:{done:true}})
  await nextTurn()
  assert.equal(follow.active,true)
  assert.equal(follow.automatic,true)
  await follow.stop()
})

test('a failed mode change restores the window and allows a fresh session',async t=>{
  t.mock.method(console,'warn',()=>{})
  let first=true
  const {follow,log}=setup(async name=>{
    if(name==='mouse_mode' && first){first=false;throw Error('failed to resize')}
  })
  await follow.start('manual',1)
  await nextTurn()
  assert.equal(follow.active,false)
  assert.deepEqual(log.at(-1),['mouse_mode',{enabled:false}])
  await follow.start('manual',1)
  assert.equal(follow.active,true)
  await follow.stop()
})

test('denied web storage and quota exhaustion never prevent startup',()=>{
  const area='__blockedPetStorage'
  const store=textStore(area)
  try {
    Object.defineProperty(globalThis,area,{configurable:true,get(){throw Error('denied')}})
    assert.equal(store.get('key'),null)
    assert.equal(store.get('key','off'),'off')
    assert.equal(store.set('key','x'),false)
    Object.defineProperty(globalThis,area,{configurable:true,value:{
      getItem:()=>null,setItem(){throw Error('quota')},removeItem(){}
    }})
    assert.equal(store.get('key','off'),null)
    assert.equal(store.set('key','new'),false)
    assert.equal(store.set('key',null),true)
  } finally {delete globalThis[area]}
})
