import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {buildSync} from 'esbuild'
import {sceneScore,score,soundtrack} from '../src/score.js'
import {alarmSound} from '../src/timers.js'
import {preferences,zones} from '../src/behavior.js'

const typingAndFlight=['keyleft','keyright','enter','takeoff','approach']
const samples=b=>new Int16Array(b.buffer,b.byteOffset+44,(b.length-44)/2)

test('silent preparation uses a null desktop action and never opens browser audio',async()=>{
  const {outputFiles}=buildSync({entryPoints:['src/sounds.js'],bundle:true,write:false,
    format:'iife',globalName:'player'})
  const source=outputFiles[0].text+'\nplayer'
  const calls=[]
  const invoke=(name,args)=>calls.push([name,{...args}])
  const desktop=runInNewContext(source,{isTauri:true,window:{__TAURI_INTERNALS__:{invoke}}})
  await desktop.prepareSound()
  await desktop.playSound('keyright','action')
  await desktop.playSound('reminder')
  await desktop.stopSound('action')
  assert.deepEqual(calls,[
    ['play_sound',{name:null,action:true}],
    ['play_sound',{name:'keyright',action:true}],
    ['play_sound',{name:'reminder',action:false}],
    ['stop_sound',{action:true}],
  ])
  const browser=runInNewContext(source,{window:{}})
  assert.equal(browser.prepareSound(),undefined)
})

test('timer and interaction settings are independent, old mute is respected',()=>{
  assert.equal(preferences({sound:false}).alarmSound,false)
  assert.equal(preferences({sound:false,alarmSound:true}).alarmSound,true)
  assert.equal(preferences({sound:true,alarmSound:false}).sound,true)
  const scheduled=(stage,round)=>alarmSound({stage,round,options:{rounds:4}})
  assert.deepEqual([scheduled('reminder'),scheduled('focus',1),scheduled('short'),scheduled('focus',4),scheduled('long')],
    ['reminder','done','back','finish','finish'])
})

test('all cues are distinct, embedded, have headroom and fade to silence',()=>{
  const rust=readFileSync('src-tauri/src/alarm.rs','utf8')
  const clips=new Set()
  const names=[...new Set([...Object.keys(zones),...Object.values(score).flat().map(([,name])=>name),
    'drop','wake','focus','rest','later','reminder','done','back','finish','praise',
    'rustle','split','bite','gulp','fold','stamp','pencil','aiask','aiapprove',...typingAndFlight])]
  const files=readdirSync('assets/sounds').filter(f=>f.endsWith('.wav')).sort()
  assert.deepEqual(names.map(name=>name+'.wav').sort(),files)
  const embedded=rust.split('clips!(')[1].split(')')[0]
  assert.deepEqual([...embedded.matchAll(/"([a-z0-9]+)"/g)].map(m=>m[1]+'.wav').sort(),files)
  for(const name of names) {
    const b=readFileSync('assets/sounds/'+name+'.wav')
    assert.equal(b.toString('ascii',8,12),'WAVE')
    assert.equal(b.readUInt16LE(20),1)
    assert.equal(b.readUInt16LE(22),1)
    assert.equal(b.readUInt32LE(24),24000)
    assert.equal(b.readUInt16LE(34),16)
    assert.equal(b.readUInt32LE(40),b.length-44)
    const data=samples(b)
    const peak=data.reduce((m,v)=>Math.max(m,Math.abs(v)),0)
    // Interactive sounds have a lighter master than actual deadlines.
    const alert=['reminder','done','back','finish','aiask','aiapprove'].includes(name)
    const [min,max]=alert ? [17500,23500] : typingAndFlight.includes(name) ? [2000,5200] : [4500,10000]
    assert.ok(peak>min && peak<max,name)
    assert.ok(data[0]===0 && Math.abs(data.at(-1))<3)
    // Check edge transients and the relative high-frequency energy with a
    // second difference. Allow more texture specifically for moving paper.
    let dc=0,power=0,edge=0,high=0
    for(let i=0;i<data.length;i++) {
      dc+=data[i]
      power+=data[i]**2
      if(i>0) edge=Math.max(edge,Math.abs(data[i]-data[i-1]))
      if(i>1) high+=(data[i]-2*data[i-1]+data[i-2])**2
    }
    assert.ok(Math.abs(dc/data.length)<5,name+' DC offset')
    assert.ok(edge<.26*32768,name+' abrupt transition')
    const limit=['pencil','rustle','fold'].includes(name)?.48:.25
    assert.ok(Math.sqrt(high/power)<limit,name+' excess treble')
    if(['land','drop','step','stomp','stomp2','stomp3','stamp'].includes(name)) {
      // Four milliseconds of smoothing isolates a long, low thud in the
      // footfalls. Avoid turning a repeated light contact into a bass drum.
      let low=0,sum=0
      for(let i=0;i<data.length;i++) {
        sum+=data[i]-(i>=96?data[i-96]:0)
        low+=(sum/96)**2
      }
      assert.ok(low/power<.034,name+' excess bass')
    }
    if(name==='bite') assert.ok(data.length<=24000*.85)
    clips.add(b.toString('base64'))
  }
  assert.equal(clips.size,names.length)
})

test('soft key clicks leave room between strikes and flight fades before landing',()=>{
  const {clips}=JSON.parse(readFileSync('assets/story/manifest.json'))
  const scene=id=>clips.find(c=>c.id===id)
  const sound=id=>samples(readFileSync('assets/sounds/'+id+'.wav'))
  const energy=x=>x.reduce((sum,v)=>sum+v*v,0)
  const seconds=id=>sound(id).length/24000
  const typing=scene('Typing')
  const keys=sceneScore(typing)
  const strikes=typing.markers.filter(m=>m.event==='key.down')
  assert.equal(keys.length,16)
  assert.deepEqual(keys.map(([at])=>at),strikes.map(m=>m.at))
  assert.equal(keys.at(-1)[1],'enter')
  for(const [i,[at,name]] of keys.slice(0,-1).entries()) {
    assert.equal(name,strikes[i].node==='Hand_L'?'keyleft':'keyright')
    assert.ok(at+seconds(name)+.04<keys[i+1][0],name+' tail')
  }
  assert.ok(keys.at(-1)[0]+seconds('enter')<typing.duration)
  // Compare total energy per press, so silence after a click cannot mask
  // an overly loud transient. Return has more weight than a normal key.
  const left=energy(sound('keyleft')),right=energy(sound('keyright'))
  const enter=energy(sound('enter')),step=energy(sound('step'))
  assert.ok(Math.max(left,right)<Math.min(left,right)*2)
  assert.ok(Math.max(left,right)<step*.15 && Math.max(left,right)<enter && enter<step*.5)

  const out=sceneScore(scene('FlyOut')),back=sceneScore(scene('FlyIn'))
  assert.deepEqual(out,[[.2,'takeoff']])
  assert.deepEqual(back,[[.1,'approach'],[1.5,'land']])
  assert.ok(Math.abs(seconds('takeoff')-1.45)<.08)
  assert.ok(Math.abs(seconds('approach')-1.25)<.08)
  assert.ok(back[0][0]+seconds('approach')+.06<back[1][0])
  const away=sound('takeoff'),near=sound('approach')
  assert.ok(energy(away.slice(-4800))<energy(away.slice(12000,16800))*.1)
  assert.ok(energy(near.slice(0,4800))<energy(near.slice(12000,16800))*.1)
})

test('every playable movement has ordered, reachable cues, timed against the rig',()=>{
  const {moves}=JSON.parse(readFileSync('dist/catalog.json'))
  assert.deepEqual(Object.keys(score).sort(),moves.map(m=>m.id).sort())
  for(const {id,duration} of moves) {
    let previous=-1
    for(const [at] of score[id]) {
      assert.ok(at>=0 && at<duration && at>previous,id)
      previous=at
    }
  }
  const stamps=score.Angry.slice(1).map(([at])=>at)
  for(const [i,key] of [.333,.553,.74].entries()) assert.ok(Math.abs(stamps[i]-3.4*key)<.002)
  assert.equal(score.Jump.at(-1)[0],.599*2)
  assert.ok(Math.abs(score.Sneeze[1][0]+.06-.541*3.4)<.035)
})

test('movement cues follow the playhead exactly once and cancel on interruption',()=>{
  const history=[]
  const a=soundtrack(s=>history.push(s),()=>history.push('stop'))
  const state={serial:1,sound:true,elapsed:0}
  const frame=(elapsed,patch)=>a.advance(Object.assign(state,{elapsed},patch))
  a.start(state,'Sneeze','nose')
  frame(.48)
  frame(.86)
  frame(.86)
  frame(.86,{paused:true})
  frame(.86)
  frame(1.76,{paused:false})
  assert.deepEqual(history,['nose','sniff','stop','sneeze'])
  frame(1.77,{serial:2})
  assert.equal(history.at(-1),'stop')
  history.length=0
  a.start({...state,elapsed:0},'Jump')
  frame(.24)
  frame(.74)
  frame(.9,{timer:{status:'due'}})
  frame(1.201,{timer:null})
  assert.deepEqual(history,['crouch','jump','stop'])
  for(const patch of [{sound:false},{world:{quiet:true}},{timer:{status:'due'}}]) {
    history.length=0
    a.start({...state,elapsed:0,...patch},'Angry','angry')
    frame(1.14)
    assert.deepEqual(history,[])
  }
})

test('rapid touches and low frame rates never replay a backlog',()=>{
  const events=[]
  const a=soundtrack(s=>events.push(s),()=>{})
  const state={serial:5,sound:true,elapsed:0}
  a.start(state,'Angry','angry')
  a.advance({...state,elapsed:.15})
  a.advance({...state,elapsed:2.55})
  a.advance({...state,elapsed:2.56})
  assert.deepEqual(events,['angry','stomp3'])
  a.start(state,'Run','foot')
  a.advance({...state,elapsed:.35})
  a.cancel()
  a.advance({...state,elapsed:.65})
  assert.deepEqual(events,['angry','stomp3','foot','tip'])
})
