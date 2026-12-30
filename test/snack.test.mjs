import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {companion} from '../src/behavior.js'
import {sceneScore} from '../src/score.js'
import {snackTakes} from '../src/snack.js'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const clips=new Map(catalog.scenes.map(c=>[c.id,c]))
const fixture=(opts={},saved=null)=>{
  let day=21567,pet
  function restart() {
    pet=companion(catalog,{rememberStories:true,...opts},()=>.5,{
      today:()=>day,read:()=>saved,write:data=>{saved=structuredClone(data)}
    })
  }
  restart()
  const run=()=>pet.command({type:'snack'})
  function advance(seconds) {
    while(seconds>1e-5){pet.tick(Math.min(seconds,.05));seconds-=.05}
  }
  function until(id) {
    for(let i=0;pet.state.scene!==id && i<650;i++) pet.tick(.05)
    assert.equal(pet.state.scene,id)
  }
  return {get pet(){return pet},get state(){return pet.state},get saved(){return saved},
    get phase(){return pet.state.snack},advance,restart,run,until,days:n=>day+=n}
}

test('one pastry survives an interruption between physical contacts, without duplicating it',()=>{
  const f=fixture()
  f.run()
  assert.equal(f.state.scene,'SnackTake')
  assert.equal(f.saved,null)
  f.advance(1.35)
  assert.equal(f.saved,null)
  f.advance(.1)
  assert.equal(f.phase,'whole')
  f.restart()
  f.run()
  assert.equal(f.state.scene,'SnackSplit')
  f.pet.tick(2.01)
  assert.equal(f.phase,'split')
  f.pet.timing({status:'due',stage:'reminder'},true)
  assert.equal(f.state.scene,null)
  f.run()
  assert.equal(f.state.scene,null)
  f.pet.timing(null)
  f.run()
  assert.equal(f.state.scene,'SnackTaste')
  f.advance(1.65)
  assert.equal(f.phase,'split')
  f.advance(.1)
  assert.equal(f.phase,'kept')
  f.pet.command({type:'stop'})
  f.run()
  assert.equal(f.state.scene,'SnackOffer')
  f.advance(2.65)
  f.pet.touch('snack',6000)
  assert.equal(f.state.scene,'SnackGive')
  f.advance(.95)
  assert.equal(f.phase,'kept')
  f.pet.command({type:'sleep'})
  f.advance(2)
  assert.equal(f.phase,'kept')
  f.restart()
  f.run()
  f.advance(2.9)
  f.pet.touch('hand',9000,f.pet.replyToken(),'L')
  f.advance(1.1)
  assert.equal(f.phase,'shared')
  f.restart()
  f.run()
  assert.equal(f.state.scene,null,'no second pastry on the same day')
  f.days(1)
  f.restart()
  f.advance(15)
  assert.equal(f.state.scene,null,'booting is not an invitation')
  f.pet.touch('head',10000)
  f.until('PaperBlank')
  f.until('PaperFold')
  assert.equal(f.phase,'empty')
  f.advance(2.3)
  assert.equal(f.phase,'paperSaved')
  assert.equal(f.state.snackReady,false)
})

test('ignored offer is wrapped, actually unwrapped on return, then left alone',()=>{
  const f=fixture()
  f.pet.touch('belly',500)
  f.until('SnackTake')
  f.until('SnackOffer')
  f.until('SnackRetract')
  f.until('SnackStow')
  assert.equal(f.phase,'packing')
  f.advance(4.8)
  assert.equal(f.phase,'packing')
  f.advance(.2)
  assert.equal(f.phase,'wrapped')
  assert.equal(f.state.snackReady,false)
  f.days(5)
  f.restart()
  f.advance(25)
  assert.equal(f.phase,'wrapped')
  assert.equal(f.state.scene,null)
  f.pet.touch('nose',28000)
  f.until('SnackOpen')
  f.advance(3.9)
  assert.equal(f.phase,'wrapped')
  f.advance(.2)
  assert.equal(f.phase,'kept')
  f.until('SnackOffer')
  f.until('SnackStow')
  f.advance(6)
  assert.equal(f.phase,'wrapped')
  f.days(1)
  f.restart()
  f.pet.touch('head',34000)
  f.advance(20)
  assert.equal(f.state.scene,null,'no third automatic request')
  f.run()
  assert.equal(f.state.scene,'SnackOpen')
  f.pet.command({type:'forget'})
  assert.equal(f.phase,null)
  assert.equal(f.saved,null)
})

test('an early click, the empty hand and a drag cannot accept; the real last frame can',()=>{
  for(const event of ['early','other','drag','late']) {
    const f=fixture({autonomous:false},{version:1,snack:{phase:'kept',day:21567}})
    f.run()
    f.advance(event==='early'?2:event==='late'?3.95:2.8)
    const token=f.pet.replyToken()
    f.pet.tick(.2,false,token)
    if(event==='drag') {f.pet.drag(token);f.pet.drop()}
    else if(event==='other') f.pet.touch('hand',3000,token,'R')
    else f.pet.touch('snack',3000,token)
    f.advance(1.5)
    assert.equal(f.phase,event==='late'?'shared':'kept',event)
    assert.equal(f.state.ending,null)
  }
})

test('return with both a wrapped half and a duet plays one at a time and preserves both memories',()=>{
  const f=fixture({}, {version:1,snack:{phase:'wrapped',day:21566},duet:{ending:'head',day:21566}})
  f.pet.touch('head',0)
  f.advance(5.15)
  assert.equal(f.state.scene,'SnackOpen')
  f.until('SnackOffer')
  f.advance(2.55)
  f.pet.touch('snack',10000)
  f.advance(2.55)
  assert.equal(f.saved.snack.phase,'shared')
  assert.equal(f.saved.duet.ending,'head')
  assert.equal(f.state.scene,null)
  f.until('PatWait')
  f.pet.command({type:'set',value:{rememberStories:false}})
  assert.equal(f.saved,null)
  assert.equal(f.phase,'shared')
  f.restart()
  assert.equal(f.phase,null)
  assert.equal(f.state.ending,null)
})

test('the red cross brings back the shared cue exactly once, after the map ending',()=>{
  for(const [ending,drawn,manual] of [['head',true,true],['bell',false,false],['drop',true,false]]) {
    const f=fixture({autonomous:!manual},{version:1,snack:{phase:'paperSaved',day:21566,drawn},
      duet:{ending,day:21565}})
    if(manual) f.run()
    else f.pet.touch('head',0)
    f.until('PaperMap')
    f.advance(3.3)
    assert.equal(f.phase,'mapped')
    assert.equal(f.saved.duet.asked,null)
    f.advance(5)
    assert.equal(f.state.story,'map')
    assert.equal(catalog.moves[f.state.index].id,drawn?'Cheer':'LookAround')
    f.until(ending==='head'?'PatWait':'TapWait')
    assert.equal(f.state.story,'yesterday')
    assert.equal(f.state.recall,ending)
    f.advance(8)
    assert.equal(f.saved.duet.asked,21567)
    assert.equal(f.saved.snack.phase,'mapped')
    f.pet.touch('bell',30000)
    f.advance(18)
    assert.equal(f.state.scene,null)
  }
})

test('no new invitation on an already answered day, during a quarrel or after an interrupted map',()=>{
  for(const route of ['asked','angry','interrupted']) {
    const f=fixture({}, {version:1,snack:{phase:'paperSaved',day:21566},
      duet:{ending:'head',day:21565,asked:route==='asked'?21567:null}})
    if(route==='angry') for(let i=0;i<4;i++) f.pet.touch('nose',i*450)
    f.run()
    f.advance(3.5)
    if(route==='interrupted') f.pet.command({type:'stop'})
    f.advance(12) // The blank map also has a four-second search and a nod.
    assert.notEqual(f.state.scene,'PatWait')
    if(route!=='asked') assert.equal(f.saved.duet.asked,null)
    if(route==='angry') assert.equal(f.state.scene,'SulkPeek')
  }
})

test('the local date changes even with autonomous scenes disabled and the panel open',()=>{
  const f=fixture({autonomous:false},{version:1,snack:{day:21567,phase:'wrapped'},duet:{day:21567,ending:'bell'}})
  f.pet.tick(.1,true)
  assert.equal(f.state.snackReady,false)
  f.days(8)
  f.pet.tick(11,true)
  assert.equal(f.state.snackReady,true)
  assert.equal(f.state.ending,null)
  assert.equal(f.state.scene,null)
  f.run()
  assert.equal(f.state.scene,'SnackOpen')
})

test('every snack scene uses the correct prop clocks, marker cues and a connected pose',()=>{
  for(const id of snackTakes) {
    const take=clips.get(id)
    assert.ok(take,id)
    for(const prop of take.props) assert.ok(catalog.props.find(p=>p.id===prop).clips.includes(id))
    for(const [at] of sceneScore(take)) assert.ok(at>=0 && at<take.duration)
  }
  for(const path of [
    ['SnackTake','SnackSplit','SnackTaste','SnackOffer','SnackGive'],
    ['SnackOpen','SnackOffer','SnackRetract','SnackStow'],['PaperBlank','PaperFold']
  ]) for(let i=1;i<path.length;i++) assert.equal(clips.get(path[i-1]).exit,clips.get(path[i]).entry)
  assert.deepEqual(sceneScore(clips.get('SnackTaste')).map(c=>c[1]),['bite','gulp'])
  assert.deepEqual(sceneScore(clips.get('SnackStow')).map(c=>c[1]),['rustle','fold','stamp'])
})
