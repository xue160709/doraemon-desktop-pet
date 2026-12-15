import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {aiChimes,activityBook,activityMonitor,selectedSources,sources,waiting} from '../src/activity.js'
import {translate} from '../src/i18n.js'

function setup() {
  const book=activityBook()
  book.select(sources)
  const event=(kind,at=100,session='s',request='r',source='codex')=>book.ingest({events:[{kind,at,session,request,source}]},at)
  return {...book,event}
}

test('only opted-in sources, strings and time-limited reminders',()=>{
  assert.deepEqual(selectedSources(null),[])
  assert.deepEqual(selectedSources(['codex','other','codex']),['codex'])
  const a=setup()
  a.select(['codex'])
  a.event('question',100,'s','c','claude')
  assert.equal(a.snapshot(100).items.length,0)
  a.event('finished')
  assert.equal(a.snapshot(150).notice.kind,'finished')
  assert.equal(a.snapshot(10100).notice,undefined)
  a.event('failed',11100)
  assert.equal(a.snapshot(11100).notice.kind,'failed')
  a.select([])
  assert.deepEqual(a.snapshot(12000).items,[])
})

test('concurrent requests stay separate, delayed automated approval never rings',()=>{
  const a=setup()
  a.event('approval')
  assert.equal(a.snapshot(1600).notice,undefined)
  a.event('resolved',1800)
  assert.equal(a.snapshot(5100).notice,undefined)
  a.event('approval',5500,'a')
  a.event('question',5600,'b')
  a.event('question',5700,'b','second')
  a.event('work',5800,'b')
  a.event('finished',6000,'x')
  a.event('resultReady',6200,'b','other')
  const s=a.snapshot(8200)
  assert.equal(s.notice.kind,'question')
  assert.equal(s.items.filter(waiting).length,3)
  a.dismiss(s.notice.key,8300,true)
  assert.equal(a.snapshot(8400).notice.at,5700)
  a.event('resolved',8500,'b','second')
  assert.equal(a.snapshot(8500).notice.kind,'approval')
  assert.equal(a.snapshot(310000).notice.at,5600)
  a.event('cancelled',312000,'b')
  a.event('resolved',315000,'a')
  assert.equal(a.snapshot(316000).notice,undefined)
})

test('async receipts and DSH deferred questions outlive a tool result and turn',()=>{
  const a=setup()
  a.event('asyncQuestion')
  a.event('resultReady',110)
  a.event('work',120)
  a.event('finished',200)
  assert.equal(a.snapshot(300000).notice.kind,'question')
  a.event('reply',301000)
  assert.equal(a.snapshot(301000).notice,undefined)
  const d=(type,at)=>a.event(type,at,'d','q','deepseek')
  d('question',302000);d('continued',303000);d('finished',304000);d('start',305000)
  assert.equal(a.snapshot(305000).notice.source,'deepseek')
  d('resolved',308000)
  assert.equal(a.snapshot(308001).notice,undefined)
})

test('chat burst, clear, permission loss and taskbar pulses',()=>{
  const a=setup()
  const chat=(n,at,mode='ready')=>a.ingest({status:{wechat:mode},badges:{wechat:n}},at)
  chat(1,100)
  assert.equal(a.snapshot(100).notice.count,1)
  chat(5,5000)
  assert.equal(a.snapshot(5000).notice.at,100)
  assert.equal(a.snapshot(9100).notice,undefined)
  chat(6,15000)
  assert.equal(a.snapshot(15000).notice.count,6)
  chat(0,16000)
  assert.equal(a.snapshot(16000).items.length,0)
  chat(-1,17000,'flash')
  chat(undefined,18100,'flash')
  assert.equal(a.snapshot(18100).items.length,1)
  chat(undefined,20000,'permission')
  assert.equal(a.snapshot(20000).items.length,0)
})

test('only sustained player output is shown, never mere foreground presence',()=>{
  const a=setup()
  a.ingest({player:'NetEase'},10)
  assert.equal(a.snapshot(11).items.length,0)
  a.ingest({player:'NetEase'},2010)
  assert.equal(a.snapshot(2011).items[0].kind,'playing')
  a.ingest({player:null},4200)
  assert.equal(a.snapshot(4201).items.length,0)
})

test('in-flight state is discarded on opt-out',async()=>{
  let resolve,view
  const read=list=>list.length?new Promise(done=>resolve=done):Promise.resolve({})
  const monitor=activityMonitor(read,s=>view=s)
  monitor.select(['wechat'])
  monitor.select([])
  resolve({status:{wechat:'ready'},badges:{wechat:4}})
  await new Promise(done=>setImmediate(done))
  assert.deepEqual(view.active,[])
  assert.deepEqual(view.items,[])
})

test('all new labels available in all locales',()=>{
  for(const file of ['activity-labels','activity-panel','system-panel','main','panel']){
    for(const [,key] of readFileSync('src/'+file+'.js','utf8').matchAll(/\b(?:t|tr)\('([^']+)'\)/g)){
      for(const lang of ['zh','en','ja','ko']) assert.ok(translate(lang,key))
    }
  }
})

test('hook and log copies cannot resurrect an answered or dismissed question',()=>{
  const a=setup()
  a.event('question',100)
  a.event('asyncQuestion',102)
  a.event('resultReady',104)
  a.event('work',105)
  assert.equal(a.snapshot(106).items.filter(waiting).length,1)
  a.event('resolved',120)
  a.event('question',110)
  assert.equal(a.snapshot(121).notice,undefined)
  a.event('question',130)
  a.dismiss(a.snapshot(131).notice.key,132)
  a.event('question',130)
  assert.equal(a.snapshot(133).notice,undefined)
  a.event('asyncQuestion',145,'s','q1')
  a.event('asyncQuestion',160,'s','q2')
  a.event('reply',163)
  assert.equal(a.snapshot(165).items.filter(waiting).length,2)
  a.event('resolved',170,'s','q2')
  assert.equal(a.snapshot(170).notice.at,145)
})

test('a noisy source cannot evict pending requests',()=>{
  const a=setup()
  a.event('question')
  for(let i=0;i<300;i++) a.event('work',200+i,'job'+i)
  assert.equal(a.snapshot(600).items.length,128)
  assert.equal(a.snapshot(600).notice.kind,'question')
})

test('excerpts are opt-in, can arrive after the hook and disappear on revocation',()=>{
  const a=setup()
  const signal={source:'codex',session:'s',kind:'question',request:'r',at:110,excerpt:'private'}
  a.ingest({events:[signal]},110)
  assert.doesNotMatch(JSON.stringify(a.snapshot(111)),/private/)
  a.select(['codex'],true)
  a.ingest({events:[signal]},112)
  assert.equal(a.snapshot(113).items[0].excerpt,'private')
  assert.equal(a.snapshot(113).items.length,1)
  a.select(['codex'],false)
  assert.doesNotMatch(JSON.stringify(a.snapshot(114)),/private/)
  assert.equal(a.snapshot(114).notice.kind,'question')
  a.select(['codex'],true)
  assert.doesNotMatch(JSON.stringify(a.snapshot(114)),/private/)
  a.event('resolved',115)
  assert.equal(a.snapshot(115).notice,undefined)
})

test('changing one subscription preserves in-flight events for the others',async()=>{
  let resolve,view,first=true
  const monitor=activityMonitor(async()=>{
    if(!first) return {status:{codex:'ready'}}
    first=false
    return new Promise(done=>resolve=done)
  },s=>view=s)
  monitor.select(['codex','claude'])
  monitor.select(['codex'])
  resolve({events:['codex','claude'].map(source=>({source,session:'s',request:'q',kind:'question',at:Date.now()}))})
  await new Promise(done=>setImmediate(done))
  assert.deepEqual(view.items.map(x=>x.source),['codex'])
  monitor.select([])
})

test('AI sounds group a burst and distinguish new arrivals from a repaint',()=>{
  const cue=aiChimes()
  const ask={kind:'question',key:'a',at:1}, approval={kind:'approval',key:'b',at:2}
  assert.equal(cue([ask,approval],true),'aiask')
  assert.equal(cue([ask,approval],true),undefined)
  assert.equal(cue([ask],true),undefined)
  assert.equal(cue([ask,{...approval,at:3}],true),'aiapprove')
  assert.equal(cue([{...ask,at:4}],false),undefined)
  assert.equal(cue([{...ask,at:4}],true),undefined)
  assert.equal(cue([{kind:'finished'}],true),undefined)
})

test('both AI cues are short, distinct and mastered at notification level',()=>{
  const clip=id=>readFileSync('assets/sounds/'+id+'.wav')
  const rust=readFileSync('src-tauri/src/alarm.rs','utf8')
  for(const name of ['aiask','aiapprove']){
    assert.ok(rust.includes('"'+name+'"'))
    const bytes=clip(name)
    const pcm=new Int16Array(bytes.buffer,bytes.byteOffset+44,(bytes.length-44)/2)
    assert.equal(bytes.readUInt32LE(24),24000)
    assert.ok(pcm.length<24000 && pcm.length>12000)
    const peak=pcm.reduce((a,b)=>Math.max(a,Math.abs(b)),0)
    assert.ok(peak>19000 && peak<23500)
    assert.ok(!bytes.equals(clip('bell')))
  }
  assert.ok(!clip('aiask').equals(clip('aiapprove')))
})

test('Codex child sessions stay quiet but still surface questions, approvals and failures',()=>{
  const a=setup()
  const send=(kind,at,session='child',background=true)=>a.ingest({events:[{kind,session,at,background,source:'codex',request:'test'}]},at)
  send('start',10);send('work',20);send('finished',30)
  assert.deepEqual(a.snapshot(30).items,[])
  send('question',40)
  assert.equal(a.snapshot(40).notice.kind,'question')
  send('resolved',50);send('finished',60)
  assert.deepEqual(a.snapshot(60).items,[])
  send('approval',70)
  assert.equal(a.snapshot(3000).notice.kind,'approval')
  send('failed',3100)
  assert.equal(a.snapshot(3100).notice.kind,'failed')
  send('finished',3200,'main',false)
  assert.ok(a.snapshot(3200).items.some(i=>i.kind==='finished' && i.session==='main'))
})
