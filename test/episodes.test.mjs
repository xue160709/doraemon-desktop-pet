import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {companion} from '../src/behavior.js'
import {observer} from '../src/world.js'
import {sceneScore} from '../src/score.js'
import {nightTakes} from '../src/snack.js'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const take=id=>catalog.scenes.find(c=>c.id===id)
function actor({phase=null,hour=23,autonomous=true}={}) {
  let day=24100,saved=phase?{version:1,snack:{day,phase}}:null,pet
  const restart=()=>pet=companion(catalog,{rememberStories:true,autonomous},()=>.72,{
    read:()=>saved,write:value=>saved=structuredClone(value),today:()=>day,hour:()=>hour
  })
  restart()
  const now=()=>pet.state.scene??(pet.state.mode==='playing'?catalog.moves[pet.state.index].id:pet.state.mode)
  const command=(type,value)=>pet.command({type,value})
  function run(s) {for(let i=0,n=Math.ceil(s/.05);i<n;i++)pet.tick(s/n)}
  function until(id) {
    for(let i=0;now()!==id && i<900;i++)pet.tick(.05)
    assert.equal(now(),id)
  }
  return {get pet(){return pet},get saved(){return saved},get state(){return pet.state},restart,command,now,run,until,
    anotherDay(){day++;restart()}}
}

test('typing needs a genuine pause after sustained input, with no access to key events',()=>{
  const f=actor(),sense=observer()
  let t=0
  function read(idleSeconds) {
    f.pet.observe(sense({idleSeconds},t))
    f.run(5)
    t+=5000
  }
  read(24)
  assert.equal(f.now(),'idle','a cold start is not a work session')
  for(let i=0;i<10;i++) read(.3)
  read(5.5);read(10.5)
  assert.notEqual(f.state.story,'typing')
  read(15.5)
  assert.equal(f.now(),'Typing')
  assert.equal(f.state.note,null)
  f.until('Relief')
  assert.equal(f.state.note,'ready')
  f.until('idle')
  f.pet.arrive()
  assert.equal(f.state.note,'ready','a midair reversal cannot deliver a note')
  f.pet.depart()
  assert.equal(f.state.note,'away')
  f.pet.arrive()
  assert.equal(f.now(),'Wink')
  assert.equal(f.state.note,null)
  assert.equal(f.saved,null)
  f.until('idle')
  for(let i=0;i<10;i++) read(.2)
  read(18)
  assert.notEqual(f.state.story,'typing','no second invitation within the cooldown')
})

test('a skipped landing leaves the note ready for the next real flight',()=>{
  const f=actor({autonomous:false})
  f.command('typing')
  f.until('idle')
  f.pet.depart()
  assert.equal(f.state.note,'away')
  f.pet.arrive(false)
  assert.equal(f.state.note,'ready')
  assert.equal(f.now(),'idle')
  f.pet.depart()
  f.pet.arrive()
  assert.equal(f.state.note,null)
  assert.equal(f.now(),'Wink')
})

test('a meeting, a busy machine, sleep and focus cancel typing without inventing a note',()=>{
  for(const block of [{quiet:true},{conserve:true},{passive:true},{resting:true},{active:true},null]) {
    const f=actor()
    f.pet.observe({active:true,idleSeconds:0})
    f.pet.observe({idleSeconds:19})
    f.until('Typing')
    f.run(4.83)
    assert.equal(f.state.note,null)
    f.pet.observe(block)
    assert.equal(f.now(),'idle')
    f.run(10)
    assert.equal(f.state.note,null)
  }
  const f=actor({autonomous:false})
  f.command('typing')
  f.until('Typing')
  f.pet.timing({status:'running',stage:'focus'},true)
  assert.equal(f.now(),'idle')
  f.command('typing')
  assert.equal(f.now(),'idle')
  f.pet.timing(null)
  f.command('typing')
  f.until('Typing')
  f.run(4.95)
  assert.equal(f.state.note,'ready')
  f.command('sleep')
  f.pet.depart();f.pet.arrive()
  assert.equal(f.now(),'sleep')
  assert.equal(f.saved,null)
})

test('mini show has a real third-beat choice, a quiet solo bow, and a learned encore',()=>{
  const f=actor()
  f.command('show')
  assert.equal(f.now(),'Jump')
  f.until('Run');f.until('TapWait')
  f.run(5.59)
  const token=f.pet.replyToken()
  f.pet.tick(.3,false,token)
  f.pet.touch('bell',10000,token)
  assert.equal(f.now(),'Cheer')
  assert.equal(f.state.ending,'bell')
  f.command('show');f.until('Bow')
  assert.equal(f.state.ending,'bell')
  f.command('show');f.until('TapWait');f.run(2.1)
  f.pet.drag();f.pet.drop()
  assert.equal(f.now(),'Cheer')
  const encore=actor()
  for(let i=0;i<2;i++) {
    encore.command('duet')
    encore.run(2.15)
    encore.pet.touch('head',20000+1000*i)
  }
  encore.run(177)
  assert.notEqual(encore.state.story,'show')
  encore.until('Jump')
  assert.equal(encore.state.story,'show')
})

const watch=()=>{
  const f=actor({phase:'wrapped'})
  assert.equal(f.state.canWatch,true)
  f.command('watch')
  assert.equal(f.now(),'Nod')
  f.until('Yawn');f.until('Doze');f.until('SnackOpen');f.until('SnackOffer')
  f.run(2.5)
  return f
}
test('watch → last bite → marked paper → two drawn treats → folded map with the drawing remembered',()=>{
  const f=watch()
  f.pet.touch('belly',20000)
  assert.equal(f.now(),'SnackRetract')
  f.until('SnackFinish')
  f.run(1.97)
  assert.equal(f.saved.snack.phase,'kept')
  f.run(.07)
  assert.equal(f.saved.snack.phase,'eaten')
  f.until('Relief')
  assert.equal(f.state.snackReady,false)
  f.anotherDay()
  f.run(10)
  assert.equal(f.now(),'idle')
  f.pet.touch('head',0)
  f.until('PaperOpen')
  f.run(2.75)
  assert.equal(f.state.snack,'eaten')
  f.run(.1)
  assert.equal(f.state.snack,'marked')
  f.restart();f.command('snack')
  assert.equal(f.now(),'PaperSketch')
  f.run(2.66)
  assert.equal(f.state.snack,'marked')
  f.run(.08)
  assert.equal(f.state.snack,'drawing')
  f.until('PaperKeep')
  f.run(2.57)
  assert.equal(f.saved.snack.phase,'paperSaved')
  assert.equal(f.saved.snack.drawn,true)
  f.anotherDay();f.command('snack')
  assert.equal(f.now(),'PaperMap')
  f.run(3.16)
  assert.equal(f.state.snack,'paperSaved')
  f.run(.1)
  assert.equal(f.state.snack,'mapped')
  f.until('Run');f.until('Cheer')
  assert.equal(f.state.snackReady,false)
  f.anotherDay();f.command('snack')
  assert.equal(f.now(),'SnackTake')
  f.run(1.5)
  assert.equal(f.saved.snack.drawn,undefined)
})

test('ignoring the watch, taking a hand or interrupting before the swallow keeps exactly one half',()=>{
  for(const route of ['nothing','hand','early','timer','quit']){
    const f=watch()
    if(route==='hand') f.pet.touch('hand',20000)
    if(route==='early') f.pet.touch('belly',20000,null)
    if(route==='timer' || route==='quit'){
      f.pet.touch('belly',20000)
      f.until('SnackFinish');f.run(1.91)
      if(route==='timer')f.pet.timing({status:'due',stage:'reminder'},true)
      f.anotherDay();f.command('snack')
      assert.equal(f.now(),'SnackOffer')
      assert.equal(f.saved.snack.phase,'kept')
    }else{
      f.until('SnackStow');f.until('Relief')
      assert.equal(f.saved.snack.phase,'wrapped')
      assert.equal(f.saved.snack.returned,false)
      assert.equal(f.state.canWatch,false)
      f.anotherDay();f.pet.touch('nose',0);f.until('SnackOpen')
    }
  }
})

test('late hand contact can invite a watch once, daylight and an offline night cannot',()=>{
  const f=actor({phase:'wrapped'})
  f.pet.touch('hand',0);f.run(10.5)
  assert.equal(f.state.story,'watch')
  const daytime=actor({phase:'wrapped',hour:14})
  daytime.pet.touch('hand',0);daytime.run(25)
  assert.equal(daytime.now(),'idle')
  daytime.anotherDay();daytime.run(30)
  assert.equal(daytime.saved.snack.phase,'wrapped')
  const focus=actor({phase:'wrapped'})
  const state={stage:'focus',status:'running',options:{rounds:4},round:1,end:Date.now()-10}
  focus.pet.timing(state,true)
  focus.pet.timing({...state,status:'due'},true)
  focus.run(30)
  assert.notEqual(focus.state.story,'watch')
  focus.pet.timing(null)
  focus.run(11)
  assert.equal(focus.state.story,'watch')
})

test('a drawing interrupted before folding can become the map on a later visit',()=>{
  const f=actor({phase:'eaten'})
  f.anotherDay()
  f.command('snack')
  f.until('PaperSketch')
  f.run(2.8)
  assert.equal(f.saved.snack.phase,'drawing')
  f.anotherDay()
  f.command('snack')
  assert.equal(f.now(),'PaperMap')
  f.until('Cheer')
  assert.equal(f.saved.snack.drawn,true)
})

test('the shared paper stays blank, folds and leads to a different map ending',()=>{
  const f=actor({phase:'shared'})
  f.anotherDay();f.command('snack');f.until('PaperFold');f.run(2.6)
  assert.equal(f.state.snack,'paperSaved')
  assert.equal(f.saved.snack.drawn,undefined)
  f.anotherDay();f.command('snack');f.until('PaperMap');f.until('Run');f.until('LookAround');f.until('Nod')
  f.command('forget')
  assert.equal(f.saved,null)
  assert.equal(f.state.snack,null)
})

test('all night and map takes have release markers and consume the existing props',()=>{
  for(const id of nightTakes)assert.ok(take(id)?.props.length,id)
  for(const [a,b] of [['SnackRetract','SnackFinish'],['PaperOpen','PaperSketch'],
      ['PaperSketch','PaperKeep'],['PaperKeep','PaperMap'],['PaperFold','PaperMap']])
    assert.equal(take(a).exit,take(b).entry)
  assert.deepEqual(sceneScore(take('SnackFinish')),[[1.5,'bite'],[2.6,'gulp']])
  assert.deepEqual(sceneScore(take('PaperMap')).map(c=>c[1]),['rustle','fold','tip'])
})
