import test from 'node:test'
import assert from 'node:assert/strict'
import {handPlay} from '../src/hand-play.js'

test('handoff respects active scenes and disabling clears a gesture',()=>{
  const cues=[],h=handPlay(k=>cues.push(k))
  h.enable(true,0,false)
  assert.equal(h.frame(300,true),null)
  h.enable(true,400,true)
  assert.equal(h.frame(700,true).type,'give')
  h.enable(false,800,true)
  assert.equal(h.frame(850,true),null)
  assert.deepEqual(cues,[1])
})
for(const [area,delay,kind] of [['L',95,3],['R',95,3],['pocket',260,4]]){
  test(area+' must dwell and move away to repeat',()=>{
    const cues=[],h=handPlay(k=>cues.push(k))
    h.enable(true,0,false)
    const move=(t,zone=area,x=30)=>h.move(x,30,t,zone,true)
    move(0);move(delay-1);assert.equal(cues.length,0)
    move(delay);assert.equal(h.frame(delay,true).type,kind===3?'slap':'pocket')
    move(500,'');move(3000);move(3400)
    assert.deepEqual(cues,[kind])
    move(3500,'',65);move(3600);move(4000)
    assert.deepEqual(cues,[kind,kind])
  })
}
test('fast reversals lead to watching, dizziness and recovery',()=>{
  const h=handPlay(()=>{})
  h.enable(true,0,false)
  for(let i=0;i<=7;i++){
    h.move(i%2*80,10,i*110,'',true)
    if(i===4)assert.equal(h.frame(440,true).type,'watch')
  }
  assert.equal(h.frame(800,true).type,'dizzy')
  assert.equal(h.frame(3500,true),null)
})

for(const side of ['L','R']){
  test('ordinary cursor holds '+side+' through the bounce and must actually leave',()=>{
    const h=handPlay(()=>assert.fail('no system cursor change'),{automatic:true})
    const at=(t,x=50,a=side)=>h.move(x,35,t,a,true)
    at(100);at(196)
    assert.equal(h.frame(200,true).type,'slap')
    at(340,51,'');at(499)
    assert.equal(h.frame(499,true).type,'slap')
    at(500)
    assert.equal(h.frame(500,true).type,'hold')
    assert.equal(at(600,58,''),undefined)
    assert.equal(at(620,102,''),'hand')
    assert.equal(h.frame(630,true),null)
    at(1600);at(1750)
    assert.equal(h.frame(1751,true),null,'restoring the window is not a new invitation')
    at(1810,120,'');at(1900);at(2010)
    assert.equal(h.frame(2010,true).type,'slap')
  })
}
test('quick high five, cancelled press, busy scene, stale sample and expired holds never leave',()=>{
  for(const why of ['quick','press','busy','gap','expired']){
    const h=handPlay(()=>{},{automatic:true})
    const at=(t,area='R',free=true)=>h.move(area?50:-30,50,t,area,free)
    at(0);at(100);at(220)
    if(why==='quick')at(270,'')
    else if(why==='press')h.cancel()
    else if(why==='busy')at(280,'R',false)
    else if(why==='gap')at(900)
    else for(let t=400;t<=2700;t+=100)at(t)
    assert.equal(at(why==='expired'?2750:980,''),undefined,why)
  }
})
test('the cursor and actor receive one draw, with no back-to-back repeats',()=>{
  const cues=[]
  const h=handPlay((kind,prize)=>cues.push([kind,prize]),{automatic:true,random:()=>0})
  h.enable(true,0,false)
  for(let i=0;i<4;i++){
    const t=i*2600
    h.move(20,20,t,'pocket',true)
    h.move(20,20,t+140,'pocket',true)
    h.move(20,20,t+260,'pocket',true)
    assert.equal(h.frame(t+300,true).prize,cues[i][1])
    h.move(60,20,t+800,'',true)
  }
  assert.deepEqual(cues,[[4,'snack'],[4,'copter'],[4,'snack'],[4,'copter']])
})

test('an idle invitation is rare, interruptible and never starts a trip by itself',()=>{
  const h=handPlay(()=>assert.fail('no native cue'),{automatic:true,random:()=>0})
  h.invite(10000)
  assert.equal(h.frame(10010,true),null)
  h.invite(45000)
  assert.equal(h.frame(45100,true).type,'invite')
  h.move(30,30,45200,'L',true)
  h.move(30,30,45300,'L',true)
  assert.equal(h.frame(45300,true).type,'slap')
  h.cancel()
  h.invite(75000)
  assert.equal(h.frame(75000,true),null)
})
test('background gap is not a pocket dwell and repeated contact cannot reroll',()=>{
  const h=handPlay(()=>{},{automatic:true})
  const at=t=>h.move(30,30,t,'pocket',true)
  at(100);at(3000)
  assert.equal(h.frame(3000,true),null)
  at(3150);at(3260)
  assert.equal(h.frame(3300,true).prize,'snack')
  at(7000);at(7150);at(7300)
  assert.equal(h.frame(7300,true),null)
})
test('copter departs once across a missed frame, never after an interruption or system sleep',()=>{
  for(const when of ['on time','late','interrupted','asleep']){
    const h=handPlay(()=>{},{automatic:true,random:()=>0})
    for(const start of [0,2600]){
      for(const t of [0,150,260])h.move(20,20,start+t,'pocket',true)
      h.move(100,20,start+400,'',true)
    }
    const reveal=2600+260
    assert.equal(h.frame(reveal+1480,true).prize,'copter')
    if(when==='interrupted')h.frame(reveal+1500,false)
    const t=reveal+({'on time':1570,late:2180,interrupted:2180,asleep:15000}[when])
    assert.equal(!!h.frame(t,true)?.launch,['on time','late'].includes(when),when)
    assert.equal(h.frame(t+20,true),null)
  }
})
