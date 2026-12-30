import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mousePlayer} from '../src/mouse.js'
const {moves,scenes}=JSON.parse(readFileSync(new URL('../dist/catalog.json',import.meta.url)))
function fixture(){
  const player=mousePlayer(moves)
  const at=(t,x=0,buttons=0)=>{
    player.sample({point:{x,y:200},buttons},t)
    return player.pose(t).serial
  }
  at(1000)
  return {at,player}
}
test('a late invitation cannot inherit sleep from the page uptime',()=>{
  const player=mousePlayer(moves)
  for(const now of [50,14500,90000])assert.equal(player.pose(now).serial,'mouse-idle')
})
test('speed, flight, braking and return to idle',()=>{
  const {at,player}=fixture()
  assert.equal(at(1020,5),'mouse-March')
  assert.equal(at(1040,25),'mouse-Run')
  assert.equal(at(1060,100),'mouse-FlyOut')
  assert.ok(scenes.some(m=>m.id===player.pose(1100).scene))
  for(let t=1080;t<=1520;t+=20)at(t,100)
  assert.equal(at(1540,100),'mouse-Balance')
  assert.equal(at(2100,100),'mouse-idle')
})
test('button edges take priority over locomotion',()=>{
  const {at}=fixture()
  assert.equal(at(1016,90,1),'mouse-Nod')
  at(1050,90)
  assert.equal(at(1130,90,1),'mouse-Jump')
  assert.equal(at(1450,120,1),'mouse-drag')
  assert.equal(at(1500,120),'mouse-Relief')
  assert.equal(at(1600,120,2),'mouse-Curious')
  assert.equal(at(1700,120,4),'mouse-Cheer')
})
test('rest and wake without changing story state',()=>{
  const {at,player}=fixture()
  for(let t=1100;t<=20000;t+=100)at(t)
  assert.equal(player.pose(20000).mode,'sleep')
  assert.equal(at(20020,10),'mouse-Startle')
})
test('reversals trigger the existing spin clip',()=>{
  const {at}=fixture()
  for(let i=0;i<5;i++)at(1100+i*100,i%2?40:-40)
  assert.equal(at(1600,40),'mouse-Spin')
})

test('native chase distance owns takeoff, hovering, landing and return',()=>{
  const player=mousePlayer(moves)
  let now=1000
  function sample(x,speed,flight=0,landing=false,returning=false){
    player.sample({point:{x,y:220},buttons:0,motion:{speed,flight,landing,direction:-1,lean:.5,returning}},now+=20)
    return player.pose(now)
  }
  sample(0,0)
  assert.equal(sample(80,1).serial,'mouse-March','a fast pointer alone cannot force flight')
  assert.equal(sample(90,5).serial,'mouse-Run')
  assert.equal(sample(90,5,.1).scene,'FlyOut')
  const cruise=sample(90,10,1)
  assert.equal(cruise.mouseYaw,48)
  assert.equal(cruise.elapsed,.87)
  assert.equal(cruise.mouseFlight.lean,.5)
  const approach=sample(90,0,.5,true)
  assert.equal(approach.scene,'FlyIn')
  assert.ok(approach.elapsed>1.5 && approach.elapsed<2.2)
  const home=sample(90,0,0,true,true)
  assert.ok(home.returning)
  assert.equal(home.scene,null)
})
