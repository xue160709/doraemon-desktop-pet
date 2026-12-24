import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {affect} from '../src/affect.js'
import {companion,preferences} from '../src/behavior.js'
import {growth} from '../src/growth.js'
import {director} from '../src/stories.js'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const dayTime={hour:()=>12,today:()=>21200}
const startBond=[0,20,5]
const all={rememberStories:true,rememberGrowth:true}
function fixture({stored=null,story=null,prefs=all,random=.3}={}) {
  let day=21200,pet
  const memory={
    today:()=>day,hour:()=>12,
    read:()=>story,write:v=>story=structuredClone(v),
    readGrowth:()=>stored,writeGrowth:v=>stored=structuredClone(v)
  }
  function restart() {
    if(pet) prefs=preferences(pet.state)
    pet=companion(catalog,prefs,()=>random,memory)
  }
  restart()
  const command=(type,value)=>pet.command({type,value})
  const step=dt=>pet.tick(dt)
  const id=()=>pet.state.scene??(pet.state.mode==='playing'?catalog.moves[pet.state.index].id:pet.state.mode)
  const finish=()=>{
    const take=[...catalog.moves,...catalog.scenes,...catalog.affect].find(s=>s.id===id())
    assert.ok(take,id())
    step(take.duration-pet.state.elapsed+.001)
  }
  function until(target) {
    for(let i=0;i<18 && id()!==target;i++) finish()
    assert.equal(id(),target)
  }
  function choose(key) {
    command('choice',key)
    assert.equal(pet.state.story,'choice')
    until('idle')
  }
  return {get pet(){return pet},get state(){return pet.state},get mood(){return pet.state.affect},
    get saved(){return stored},get story(){return story},next:(n=1)=>day+=n,restart,command,step,id,finish,until,choose}
}

test('V and A decay independently, release hysteresis, and cannot be pumped by polling',()=>{
  const mind=affect(dayTime)
  mind.event('hello')
  assert.deepEqual([mind.summary().v,mind.summary().a],[17,-6])
  for(let i=0;i<300;i++) mind.event('hello')
  assert.equal(mind.summary().v,17)
  mind.advance(45)
  assert.equal(mind.summary().a,-9)
  mind.advance(105)
  assert.equal(mind.summary().v,15)
  mind.advance(2000)
  assert.equal(mind.summary().mood,'neutral')
  mind.advance(600,true)
  assert.equal(mind.summary().a,-32)
  mind.advance(600,false)
  assert.equal(mind.summary().mood,'neutral')
  for(let i=0;i<80;i++) mind.event('jump')
  assert.equal(mind.summary().a,100)
  assert.equal(mind.summary().v,100)
})

test('one completed gesture, one cause. A double tap, drag cancel and four quick pokes never train ordinary touch',()=>{
  const f=fixture()
  const cancel=f.pet.touch('head',0,null,'R',true)
  assert.equal(typeof cancel,'function')
  f.pet.jump()
  f.step(4)
  assert.deepEqual(f.mood.bond,[1,20,5])
  assert.deepEqual(f.saved.days[0].counts,{jump:1})
  f.pet.drag();f.pet.drop(false)
  assert.equal(f.mood.cause,'playful')
  f.command('forget')
  for(let i=0;i<4;i++) f.pet.touch('nose',5000+i*700)
  assert.equal(f.id(),'Angry')
  assert.equal(f.mood.v,-27)
  assert.equal(f.mood.a,47)
  assert.equal(f.mood.mood,'angry')
  f.step(5)
  assert.equal(f.saved,null)
  f.pet.touch('hand',10000,null,'L')
  assert.equal(f.id(),'HandRetryL')
  f.step(2.6)
  f.pet.touch('hand',12600,f.pet.replyToken(),'R')
  assert.equal(f.id(),'HandRetryL')
  f.pet.touch('hand',12800,f.pet.replyToken(),'L')
  assert.equal(f.id(),'Moved')
  assert.equal(f.mood.cause,'relieved')
  f.finish();assert.equal(f.id(),'idle')
  for(let i=0;i<4;i++) f.pet.touch('nose',20000+i*700)
  f.pet.touch('head',23000)
  assert.equal(f.id(),'MakePeace')
  f.finish();assert.equal(f.id(),'Bashful')
  f.finish()
  assert.deepEqual(f.mood.bond,startBond)
  assert.equal(f.saved,null)
})

test('an ordinary burst earns once and forget cancels pending credit',()=>{
  const f=fixture()
  const commit=f.pet.touch('head',0,null,'L',true)
  commit();commit()
  f.pet.touch('head',800)
  f.pet.touch('head',1500)
  assert.equal(f.mood.v,26)
  assert.equal(f.saved,null)
  f.step(4)
  assert.deepEqual(f.saved.bond,[1,21,5])
  f.pet.touch('hand',6500)
  f.command('forget')
  f.step(6)
  assert.equal(f.saved,null)
  assert.deepEqual(f.mood.bond,startBond)
})

test('all eight choices have opposite evidence, equal paired credit and no early rewards',()=>{
  for(const [i,pair] of [['together','beside'],['explore','familiar'],['comfort','solve'],['planned','improvise']].entries()) {
    const actors=pair.map(key=>{
      const f=fixture()
      f.command('choice',key);f.finish()
      assert.equal(f.saved,null)
      f.command('stop')
      assert.equal(f.saved,null)
      for(let day=0;day<3;day++) {
        if(day) {f.next();f.restart()}
        f.choose(key)
        if(day<2) assert.equal(f.mood.traits[i],i===2?15:0)
      }
      const result=structuredClone(f.mood)
      f.restart()
      assert.deepEqual(f.mood.traits,result.traits)
      assert.deepEqual(f.mood.bond,result.bond)
      return result
    })
    assert.ok(actors[0].traits[i]>actors[1].traits[i])
    assert.deepEqual(actors[0].bond,actors[1].bond)
  }
})

test('daily caps, same-day cancellation, three dates in seven, retention and opposite MBTI profiles',()=>{
  let day=1,saved
  const g=growth(()=>day,v=>saved=v,true)
  for(let d=0;d<3;d++,day++) {
    for(let n=0;n<20;n++) for(const key of ['comfort','solve','together','beside','planned','improvise']) g.reward(key)
    assert.deepEqual(saved.days.at(-1).earned,[6,4,3])
    assert.deepEqual(g.traits,[0,0,15,0])
  }
  for(const [keys,expected] of [[['together','explore','comfort','planned'],'ENFJ'],[['beside','familiar','solve','improvise'],'ISTP']]) {
    const f=fixture()
    for(let i=0;i<42;i++) {
      if(i) f.next()
      for(const key of keys) f.choose(key)
      if(i%2===0) f.restart()
    }
    assert.equal(f.mood.lean,expected)
    assert.equal(f.saved.days.length,7)
    const before=structuredClone(f.mood)
    f.next(90);f.restart()
    assert.deepEqual(f.mood.traits,before.traits)
    assert.deepEqual(f.mood.bond,before.bond)
    assert.equal(f.saved.days.length,1,'drop stale daily data on load, before another interaction')
    f.choose(keys[0])
    assert.deepEqual(f.mood.traits,before.traits)
    assert.equal(f.saved.days.length,1)
  }
})

test('a quiet request suppresses free play, yields to a reminder and remains reversible',()=>{
  const f=fixture()
  f.choose('beside')
  assert.ok(f.state.beside)
  f.step(1)
  assert.equal(f.id(),'QuietCompany')
  f.step(40)
  assert.equal(f.id(),'QuietCompany')
  f.pet.timing({stage:'reminder',status:'due'},true)
  f.step(.1)
  assert.equal(f.state.story,'reminder')
  f.pet.timing(null,true)
  f.command('endCompany')
  assert.equal(f.state.beside,false)
  f.choose('beside')
  f.step(601)
  assert.equal(f.state.beside,false)
})

test('tapping the praise cue trains only the performed move, at most once per day. Invisible cues are ordinary taps',()=>{
  const f=fixture()
  f.choose('together')
  assert.equal(f.state.praise,'Dance')
  f.pet.touch('bell',10000)
  assert.deepEqual(f.saved.likes,{Dance:{day:21200,level:1}})
  f.choose('together')
  assert.equal(f.state.praise,null)
  f.next()
  f.choose('together')
  f.pet.touch('bell',30000,null,'R',false,false)
  assert.equal(f.id(),'Cheer')
  assert.equal(f.saved.likes.Dance.level,1)
  const g=growth(()=>21207,null,true,f.saved)
  assert.equal(g.level('Dance'),0)
})

test('an explicit decline never changes the old ending or counts a missed cue',()=>{
  const f=fixture()
  f.command('duet');f.step(2);f.pet.touch('bell',1000)
  f.command('duet')
  const serial=f.state.serial
  f.command('later',serial-1)
  assert.equal(f.id(),'TapWait')
  f.command('later',serial)
  assert.equal(f.id(),'Nod')
  assert.equal(f.story.duet.ending,'bell')
  assert.deepEqual(f.saved.days[0].counts,{beatBell:1})
  assert.equal(f.state.invitation,false)
})

test('share and give back each commit at contact exactly once, including across interruptions and restart',()=>{
  const f=fixture({story:{version:1,snack:{phase:'kept',day:21200}}})
  f.command('snack');f.step(2.4)
  f.pet.touch('snack',1000)
  assert.equal(f.saved,null)
  f.until('idle')
  assert.deepEqual(f.saved.days[0].counts,{share:1})
  assert.equal(f.state.canGive,true)
  f.command('give');f.step(1.58)
  f.command('stop');f.restart()
  assert.equal(f.state.canGive,true)
  f.command('give');f.step(1.61)
  assert.equal(f.story.snack.gifted,true)
  assert.equal(f.story.snack.phase,'shared')
  f.restart();f.command('give')
  assert.equal(f.id(),'idle')
  assert.deepEqual(f.saved.days[0].counts,{share:1,gift:1})
  f.next();f.command('snack')
  assert.equal(f.id(),'PaperBlank')
})

test('the watch distinguishes an explicit keep from no answer, and a bite from an interrupted reach',()=>{
  for(const key of ['hand','belly','none','cancel']) {
    const f=fixture({story:{version:1,snack:{day:21200,phase:'wrapped'}}})
    f.command('watch')
    f.until('SnackOffer');f.step(2.5)
    if(key!=='none') f.pet.touch(key==='cancel'?'belly':key,2000)
    if(key==='cancel') {f.until('SnackFinish');f.command('stop')}
    else f.until('idle')
    assert.deepEqual(f.saved?.days[0].counts,key==='belly'?{feed:1}:key==='hand'?{keep:1}:undefined)
  }
})

test('a missed return gift cannot be fabricated on a later day, but a started transfer can finish across midnight',()=>{
  const shared={version:1,snack:{day:21200,phase:'shared'}}
  const later=fixture({story:shared})
  later.next();later.command('give')
  assert.equal(later.id(),'idle')
  assert.equal(later.state.canGive,false)
  assert.equal(later.state.gifted,false)
  assert.equal(later.saved,null)
  later.command('snack');assert.equal(later.id(),'PaperBlank')
  const started=fixture({story:shared})
  started.command('give');started.step(1.5)
  started.next();started.step(.2)
  assert.equal(started.state.gifted,true)
  assert.deepEqual(started.saved.days.at(-1).counts,{gift:1})
  started.restart();assert.equal(started.state.canGive,false)
})

test('legacy consent, deletion, corrupt input and canceled stroke are isolated from stories',()=>{
  const f=fixture({prefs:{rememberStories:true}})
  f.choose('together')
  assert.equal(f.saved,null)
  f.command('set',{rememberGrowth:true})
  assert.deepEqual(f.saved.bond,[2,21,6])
  f.command('set',{rememberStories:false})
  assert.equal(f.saved,null)
  assert.deepEqual(f.mood.bond,[2,21,6])
  f.restart()
  assert.deepEqual(f.mood.bond,startBond)
  f.command('set',{rememberStories:true})
  f.pet.stroke('L');f.pet.endStroke(false)
  assert.equal(f.saved,null)
  f.pet.stroke('R');f.step(7);f.pet.endStroke(true)
  assert.deepEqual(f.saved.days[0].counts,{stroke:1})
  f.command('forget')
  assert.equal(f.saved,null)
  assert.equal(f.story,null)
  const damaged=fixture({stored:{version:1,days:{at:'not callable'},base:[Infinity,'bad',0,1000],bond:[-2,null,9]}})
  assert.deepEqual(damaged.mood.bond,[0,20,9])
  assert.deepEqual(damaged.mood.traits,[0,0,0,85])
})

test('the same random draw distinguishes familiar personalities, a trusted return and a first meeting',()=>{
  for(const e of [-60,60]) {
    const f=fixture({stored:{version:1,base:[e,0,15,0],bond:[15,30,10]},random:.3})
    f.pet.touch('bell',0);f.pet.touch('bell',5000)
    assert.equal(f.id(),e>0?'Dance':'Spin')
    assert.equal(f.pet.decision().choice,f.id())
  }
  for(const bond of [startBond,[20,40,30]]) {
    const mind=affect({...dayTime,readGrowth:()=>({version:1,bond})},true,()=>.4)
    const d=director(()=>.4,mind)
    d.observe({returned:true});d.advance(2)
    assert.equal(d.pick(12,false).id,bond[0]?'Recognize':'LookAround')
  }
})

test('manual playback, locked face, pause, notification and hidden time never grow a bond',()=>{
  const f=fixture()
  f.command('face',5)
  for(const [i,move] of catalog.moves.entries()) {
    f.command('play',i)
    f.step(move.duration)
  }
  f.command('sing');f.step(9)
  f.command('pause');f.command('pause')
  f.pet.observe({woke:true,stable:'files'})
  f.pet.music()
  f.pet.elapse(3600)
  assert.equal(f.saved,null)
  assert.equal(f.state.face,5)
  assert.deepEqual(f.mood.bond,startBond)
})

test('a mature invitation can be declined during the prelude or accepted at the real third beat',()=>{
  for(const later of [false,true]) {
    const f=fixture({stored:{version:1,bond:[25,45,25],base:[40,0,20,0]}})
    f.pet.touch('bell',100);f.finish();f.step(25)
    assert.equal(f.id(),'InviteSoft')
    assert.equal(f.pet.replyToken(),null)
    if(later) {
      f.command('later',f.state.serial)
      assert.equal(f.id(),'Nod')
      assert.equal(f.state.ending,null)
    } else {
      f.finish();assert.equal(f.id(),'TapWait')
      f.step(2);f.pet.touch('bell',30000)
      assert.equal(f.state.ending,'bell')
      assert.equal(f.saved.days[0].counts.beatBell,1)
    }
  }
})

test('declining a snack leaves the physical parcel available and does not train keep',()=>{
  const f=fixture({story:{version:1,snack:{phase:'kept',day:21200}}})
  f.command('snack');f.step(2.5)
  f.command('later',f.state.serial)
  assert.equal(f.id(),'SnackRetract')
  f.until('idle')
  assert.equal(f.story.snack.phase,'wrapped')
  assert.equal(f.saved,null)
})

test('automatic asks share a cooldown, while an explicit request is always available',()=>{
  for(const reply of ['yes','miss','later']) {
    const f=fixture()
    f.pet.touch('bell',0);f.finish();f.step(25)
    assert.equal(f.id(),'TapWait')
    if(reply==='yes') {f.step(2);f.pet.touch('bell',30000)}
    if(reply==='later') f.command('later',f.state.serial)
    f.until('idle')
    f.pet.touch('belly',38000);f.finish();f.step(25)
    assert.notEqual(f.id(),'SnackTake')
    f.command('snack')
    assert.equal(f.id(),'SnackTake')
  }
})

test('each axis changes optional reactions with identical emotions, bond and random samples',()=>{
  for(const [i,pair] of [['Dance','Whistle'],['Curious','LookAround'],['Moved','Shrug'],['March','Spin']].entries()) {
    const counts=[-60,60].map(value=>{
      let draw=0
      const base=[0,0,0,0];base[i]=value
      const a=affect({...dayTime,readGrowth:()=>({version:1,base})},true,()=>draw)
      let hits=0
      for(let j=0;j<1000;j++) {
        draw=(j+.5)/1000
        if(a.choose(pair,null,true)===pair[0]) hits++
      }
      return hits
    })
    assert.deepEqual(counts,[320,680],pair[0])
  }
})
