import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {companion} from '../src/behavior.js'
import {affect} from '../src/affect.js'
import {feelings,feelingFace,recovery} from '../src/feelings.js'
import {sceneScore} from '../src/score.js'
import {director} from '../src/stories.js'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const takes=new Map([...catalog.moves,...catalog.scenes,...catalog.affect].map(m=>[m.id,m]))
const time={hour:()=>12,today:()=>21200}
const profile=[0,20,5]
const ids=['Sadness','Discouraged','Bored','Anxious','Afraid','Irritated','Disappointed','Lonely']
const low=new Set(['Sadness','Discouraged','Bored','Disappointed','Lonely'])
function actor({autonomous=false,stored=null,story=null,random=.4}={}) {
  const pet=companion(catalog,{autonomous,rememberStories:true,rememberGrowth:true},()=>random,{
    ...time,readGrowth:()=>stored,writeGrowth:v=>stored=structuredClone(v),
    read:()=>story,write:v=>story=structuredClone(v)
  })
  const {state}=pet
  const command=(type,value)=>pet.command({type,value})
  const shot=()=>state.scene??(state.mode==='playing'?catalog.moves[state.index].id:state.mode)
  const finish=()=>pet.tick(takes.get(shot()).duration-state.elapsed+.001)
  const play=id=>command('feeling',id)
  return {pet,state,command,play,shot,finish,step:pet.tick,get mood(){return state.affect},get save(){return stored},get story(){return story}}
}

test('new takes bind in pairs, preserve the public grids, have meaningful end markers and the correct footfall sounds',()=>{
  assert.deepEqual([catalog.moves.length,catalog.faces.length,catalog.scenes.length,catalog.affect.length,catalog.affectFaces.length],[32,35,26,16,14])
  assert.deepEqual(feelings.map(f=>f.id),ids)
  assert.deepEqual(catalog.affect.slice(8).map(m=>m.id),ids)
  for(const [i,id] of ids.entries()) {
    const take=takes.get(id)
    assert.equal(feelingFace(id),41+i)
    assert.equal(catalog.affectFaces[6+i].label,take.label)
    assert.ok(take.markers.at(-1).at>take.duration*take.poster)
    assert.ok(take.markers.at(-1).at<take.duration)
    assert.ok(sceneScore(take).every(([at])=>at>=0 && at<take.duration))
  }
  assert.deepEqual(sceneScore(takes.get('Irritated')),[[1.1,'stomp'],[1.6,'stomp2'],[2,'stomp3']])
  assert.deepEqual(sceneScore(takes.get('Lonely')),[])
})

test('five quiet and three activated feelings each play once, soften, accept comfort briefly and self-recover without memory',()=>{
  const f=actor()
  for(const id of ids) {
    const take=takes.get(id)
    f.play(id)
    const token=f.pet.comfortToken()
    assert.equal(f.shot(),id)
    assert.equal(f.state.story,'feeling')
    assert.equal(f.mood.mood,id)
    assert.equal(f.mood.cause,'scene')
    assert.equal(f.mood.conflict,false)
    assert.equal(f.state.idleFace,feelingFace(id))
    assert.ok(f.mood.v<=-15 && (low.has(id)?f.mood.a<=-15:f.mood.a>=15),id)
    f.step(take.markers.at(-1).at)
    assert.equal(f.mood.mood,'recovering')
    f.finish()
    assert.equal(f.shot(),'idle')
    assert.equal(f.pet.comfortToken(),token)
    f.step(1.31)
    assert.equal(f.state.story,'recovering')
    assert.equal(f.pet.comfortToken(),null)
    assert.ok(feelings.find(row=>row.id===id).next.includes(f.shot()))
    f.finish();f.step(1)
    assert.equal(f.mood.feeling,null)
    assert.deepEqual([f.mood.v,f.mood.a,f.mood.mood],[12,-12,'neutral'])
    assert.deepEqual(f.mood.bond,profile)
    assert.equal(f.save,null)
    assert.equal(f.story,null)
  }
})

test('replays layer over an evolving background without accumulating sadness or resetting a good day',()=>{
  for(const key of ['jump','stroke','boundary']) {
    const control=affect(time), mind=affect(time)
    for(let i=0;i<27;i++) for(const obj of [control,mind]) obj.event(key)
    for(let i=0;i<40;i++) {
      const id=key==='boundary'?'Irritated':ids[i%ids.length]
      assert.equal(mind.feeling(id,'test',2),true)
      const {v,a}=mind.summary()
      assert.ok(v<=-15 && (low.has(id)?a<=-15:a>=15),id)
      mind.advance(.1);control.advance(.1)
    }
    mind.calm(2.6)
    mind.advance(1);control.advance(1)
    const mid=mind.summary()
    mind.calm(.9)
    assert.deepEqual(mind.summary(),mid)
    mind.advance(2);control.advance(2)
    assert.deepEqual(mind.summary(),control.summary())
  }
})

test('comfort taps, a held stroke and pointer cancellation never train a staged emotion',()=>{
  const f=actor({autonomous:true})
  for(const id of ids) for(const zone of ['head','hand']) {
    f.play(id)
    if(zone==='hand') f.finish()
    f.pet.touch(zone,4100)
    assert.equal(f.state.story,'comforted')
    assert.ok(['Nod','Relief'].includes(f.shot()))
    assert.equal(f.mood.mood,'recovering')
    f.step(1.4)
    assert.equal(f.mood.feeling,null)
    f.finish()
  }
  for(const released of [true,false]) {
    f.play('Lonely');f.step(.8)
    assert.ok(f.pet.stroke('L'))
    assert.equal(f.shot(),'NuzzleL')
    f.step(1.7);f.pet.endStroke(released)
    assert.equal(f.shot(),'idle')
    assert.equal(f.mood.feeling,null)
  }
  f.step(6)
  assert.deepEqual(f.mood.bond,profile)
  assert.equal(f.save,null)
})

test('a tap on the last frame belongs only to that episode, and a paused episode keeps its playhead',()=>{
  const f=actor()
  f.play('Disappointed');f.step(.3);f.command('pause')
  f.step(90);f.pet.elapse(80)
  assert.equal(f.state.elapsed,.3)
  assert.equal(f.mood.mood,'Disappointed')
  f.command('pause')
  const token=f.pet.comfortToken()
  f.finish()
  f.step(1.4,false,token)
  assert.equal(f.pet.comfortToken(),token)
  assert.equal(f.shot(),'idle')
  f.play('Disappointed')
  assert.notEqual(f.pet.comfortToken(),token)
  f.finish();f.step(1.4,false,token)
  assert.equal(f.state.story,'recovering')
  f.pet.depart()
  assert.equal(f.shot(),'idle')
  assert.equal(f.mood.feeling,null)
})

test('quiet hours, focus, app prompts and interruptions cannot leave a delayed reaction',()=>{
  for(const end of [false,true]) for(const interrupt of [
    f=>f.pet.observe({quiet:true}),f=>f.pet.timing({status:'due',stage:'reminder'},false),
    f=>f.pet.timing({status:'running',stage:'focus'},false),f=>f.command('stop'),f=>f.command('sleep'),
    f=>f.command('forget'),f=>f.pet.depart(),f=>f.pet.drag(),f=>f.command('play',1),
    f=>f.command('set',{autonomous:false}),f=>f.pet.interruptFeeling()
  ]) {
    const f=actor()
    f.play('Sadness')
    if(end) f.finish()
    interrupt(f)
    assert.equal(f.mood.feeling,null,String(interrupt))
    f.step(1.4)
    assert.equal(f.pet.comfortToken(),null)
    assert.ok(!['feeling','recovering','comforted'].includes(f.state.story))
    assert.equal(f.save,null)
  }
  for(const prevent of [
    f=>f.pet.observe({quiet:true}),f=>f.pet.timing({status:'running',stage:'focus'},false),
    f=>f.pet.timing({status:'due',stage:'reminder'},false),f=>f.command('sleep'),
    f=>f.command('sequence'),f=>f.command('duet'),f=>f.pet.drag(),
    f=>f.state.activity={notice:{kind:'approval'}},f=>f.state.activity={notice:{kind:'question'}},
    f=>f.state.activity={notice:{kind:'failed'}},f=>f.command('choice','beside')
  ]) {
    const f=actor();prevent(f)
    const prior=f.shot()
    f.play('Afraid')
    assert.equal(f.shot(),prior)
    assert.equal(f.mood.feeling,null)
  }
  const f=actor()
  for(const id of ['toString','Jump','MakePeace','ghost',null]) f.play(id)
  assert.equal(f.shot(),'idle')
  f.play('Sadness');f.command('forget')
  assert.deepEqual(f.mood,actor().mood)
})

test('a real stage entrance settles before the tap window. Missing or declining it carries no penalty',()=>{
  const f=actor()
  f.command('show')
  assert.equal(f.mood.mood,'Anxious')
  assert.equal(f.mood.cause,'stage')
  f.finish()
  assert.equal(f.shot(),'Run')
  assert.equal(f.mood.settling,true)
  f.finish()
  assert.equal(f.shot(),'TapWait')
  assert.equal(f.mood.feeling,null)
  f.finish()
  assert.equal(f.shot(),'Bow')
  f.finish()
  assert.ok(f.mood.v>=12)
  assert.equal(f.save,null)
  f.command('show')
  assert.equal(f.mood.feeling,null,'a completed show eases the next entrance')
  f.command('duet');f.command('later',f.state.serial)
  assert.equal(f.shot(),'Nod')
  assert.equal(f.mood.feeling,null)
  assert.deepEqual(f.mood.bond,profile)
  assert.equal(f.save,null)
  f.command('forget')
  f.command('show')
  assert.equal(f.mood.feeling,'Anxious')
  f.command('stop');f.command('show')
  assert.equal(f.mood.feeling,'Anxious','stopping before the bow does not train the stage entrance')
  f.finish();f.finish();f.step(2.5);f.pet.touch('bell',30000)
  assert.equal(f.shot(),'Cheer')
  f.command('show')
  assert.equal(f.mood.feeling,null,'a successful encore eases the next entrance too')
})

test('an empty wrapper only disappoints after he ate the last piece. Drawing turns it around',()=>{
  for(const phase of ['eaten','shared']) {
    const f=actor({story:{version:1,snack:{phase,day:21199}}})
    f.command('snack')
    assert.equal(f.shot(),phase==='eaten'?'PaperOpen':'PaperBlank')
    f.step(2.799)
    assert.equal(f.mood.feeling,null)
    f.step(.002)
    assert.equal(f.mood.feeling,phase==='eaten'?'Disappointed':null)
    f.finish()
    if(phase==='eaten') {
      assert.equal(f.shot(),'PaperSketch')
      assert.equal(f.mood.cause,'emptyPaper')
      f.step(.399)
      assert.equal(f.mood.settling,false)
      f.step(.002)
      assert.equal(f.mood.settling,true)
      f.step(1.5)
      assert.equal(f.mood.feeling,null)
    } else assert.equal(f.shot(),'PaperFold')
    assert.equal(f.save,null)
  }
})

test('clue trouble starts on the ask, then only a finished response earns its original vote',()=>{
  for(const key of ['solve','comfort']) {
    const f=actor()
    f.command('choice',key);f.step(3.099)
    assert.equal(f.mood.feeling,null)
    f.step(.002)
    assert.equal(f.mood.mood,'Discouraged')
    assert.equal(f.mood.cause,'clue')
    assert.equal(f.save,null)
    f.command('stop')
    assert.equal(f.mood.feeling,null)
    assert.equal(f.save,null)
    f.command('choice',key);f.finish()
    assert.equal(f.mood.settling,true)
    assert.equal(f.save,null)
    f.finish()
    assert.equal(f.mood.feeling,null)
    assert.deepEqual(f.save.days[0].votes,[0,0,key==='solve'?-2:2,0])
    assert.deepEqual(f.mood.bond,[2,22,6])
    f.step(2)
    assert.equal(f.mood.feeling,null)
  }
})

test('a second burst gets a brief protest. Staged irritation cannot create or bypass a real dispute',()=>{
  const f=actor({autonomous:true})
  f.play('Irritated')
  assert.equal(f.mood.conflict,false)
  f.command('stop')
  for(let i=0;i<4;i++) f.pet.touch('nose',i*500)
  assert.equal(f.shot(),'Angry')
  assert.equal(f.mood.conflict,true)
  f.play('Disappointed')
  assert.equal(f.shot(),'Angry')
  for(let i=4;i<8;i++) f.pet.touch('nose',i*500)
  assert.equal(f.shot(),'Irritated')
  assert.equal(f.mood.cause,'poking')
  assert.equal(f.pet.comfortToken(),null)
  f.pet.touch('head',4300)
  assert.equal(f.shot(),'MakePeace')
  assert.equal(f.mood.conflict,false)
  assert.equal(f.mood.feeling,null)
  assert.deepEqual(f.mood.bond,profile)
  assert.equal(f.save,null)
})

test('boredom follows a completed familiar routine and is unavailable during work or at night',()=>{
  const available=(complete,hour=12,world=null)=>{
    const seen=[]
    const feel={bond:profile,pace:1,weight:()=>1,choose(options){
      seen.push(options)
      return seen.length===1?'routine':options.includes('Bored')?'Bored':options[0]
    }}
    const d=director(()=>0,feel)
    d.advance(40)
    const first=d.pick(12,false,false,{})
    assert.equal(first.id,'March')
    if(complete) {
      d.release(first,true);d.advance(1)
      const nod=d.pick(12,false,false,{})
      assert.equal(nod.id,'Nod')
      d.release(nod,true)
    } else d.quiet()
    if(world) d.observe(world)
    d.advance(70)
    const next=d.pick(hour,false,false,{})
    return next?.id==='Bored'
  }
  assert.equal(available(true),true)
  assert.equal(available(false),false)
  assert.equal(available(true,23),false)
  for(const flag of ['quiet','passive','work','resting','conserve']) assert.equal(available(true,12,{[flag]:true}),false)
})

test('only a recently played ending and a trusting bond can cue remembering a friend',()=>{
  for(const reason of ['shared','saved','away','later','stranger','expired','no ending','notice']) {
    const f=actor({autonomous:true,random:.88,
      story:reason==='no ending'?null:{version:1,duet:{ending:'bell',day:21200}},
      stored:{version:1,base:[0,0,0,0],bond:reason==='stranger'?profile:[40,50,40]}})
    if(reason!=='saved') {f.command('choice','familiar');f.finish();f.finish()}
    if(reason==='away') f.pet.depart()
    if(reason==='later') {f.command('duet');f.command('later',f.state.serial);f.finish()}
    if(reason==='notice') f.state.activity={notice:{kind:'finished'}}
    f.step(reason==='expired'?601:190)
    assert.equal(f.pet.decision().options.includes('Lonely'),reason==='shared',reason)
    if(reason==='shared') {
      assert.equal(f.shot(),'Lonely')
      assert.equal(f.mood.cause,'memory')
      const before=f.save
      f.finish();f.step(1.4);f.finish()
      f.command('choice','familiar');f.finish();f.finish()
      assert.deepEqual(f.save.bond,before.bond.map((v,i)=>v+[2,1,1][i]))
      f.step(200)
      assert.ok(!f.pet.decision().options.includes('Lonely'),'30 minute cooldown')
    }
  }
})

test('holding V, A and relationship fixed, all four personality axes affect the specific recovery chosen',()=>{
  for(const [i,id,option,supported] of [[0,'Lonely','Wave'],[1,'Bored','Curious'],[2,'Anxious','Moved',true],[3,'Discouraged','Nod']]) {
    const choices=[-60,60].map(value=>{
      const base=[0,0,0,0];base[i]=value
      const m=affect({...time,readGrowth:()=>({version:1,base,bond:[40,50,40]})},true,()=>.5)
      m.feeling(id,'scene',3)
      recovery(id,m,supported)
      const {options,weights}=m.decision
      const chance=weights[options.indexOf(option)]/weights.reduce((a,b)=>a+b,0)
      return {chance,s:m.summary()}
    })
    const [left,right]=choices
    assert.equal(left.s.v,right.s.v)
    assert.equal(left.s.a,right.s.a)
    assert.ok(right.chance>left.chance*1.5,id)
  }
  for(const [bond,expected] of [[profile,'Nod'],[[30,40,26],'Moved']]) {
    const f=actor({stored:{version:1,bond},random:.99})
    f.play('Anxious');f.pet.touch('hand',5500)
    assert.equal(f.shot(),expected)
    f.step(1)
    assert.equal(f.mood.feeling===null,expected==='Moved')
  }
})
