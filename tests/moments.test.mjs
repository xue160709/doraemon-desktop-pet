import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {companion,preferences} from '../src/behavior.js'
import {moments,freshness} from '../src/moments.js'
import {memoryFace} from '../src/memory-cues.js'
import {feelings} from '../src/feelings.js'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const moves=new Map([...catalog.moves,...catalog.scenes,...catalog.affect].map(c=>[c.id,c]))
const options={autonomous:true,rememberStories:true,rememberGrowth:true,rememberMoments:true}
const first=21200
const entry=(result,age=0)=>({result,day:first-age})
const saved=items=>({version:1,items})
const shared={version:1,snack:{phase:'shared',day:first}}
const paper={version:1,snack:{phase:'paperSaved',day:first-1}}
const bond=[40,50,40]
function setup({day=first,history=null,story=null,settings=options,base=[0,0,0,0],relationship=bond}={}) {
  let pet,random=.5,profile={version:1,base,bond:relationship},writes=0,reads=0
  const store={
    today:()=>day,hour:()=>12,read:()=>story,write:v=>story=structuredClone(v),
    readGrowth:()=>profile,writeGrowth:v=>profile=structuredClone(v),
    readMoments:()=>{reads++;return history},writeMoments:v=>{writes++;history=structuredClone(v)}
  }
  function restart(days=0) {
    if(pet) settings=preferences(pet.state)
    day+=days
    pet=companion(catalog,settings,()=>random,store)
  }
  restart()
  const command=(type,value)=>pet.command({type,value})
  const step=(dt,...rest)=>pet.tick(dt,...rest)
  const shot=()=>pet.state.scene??(pet.state.mode==='playing'?catalog.moves[pet.state.index].id:pet.state.mode)
  const finish=()=>step(moves.get(shot()).duration-pet.state.elapsed+.001)
  const until=name=>{
    for(let i=0;shot()!==name && i<15 && pet.state.mode==='playing';i++)finish()
    assert.equal(shot(),name)
  }
  function choose(name) {command('choice',name);until('idle')}
  const tap=(zone,side='R')=>pet.touch(zone,20000,pet.replyToken(),side)
  const upset=()=>{
    for(let i=0;i<4;i++)pet.touch('nose',i*700)
    assert.equal(shot(),'Angry')
    finish();step(8.1)
    assert.equal(shot(),'SulkPeek')
  }
  function bored() {
    random=.5;step(190)
    assert.equal(shot(),'March')
    finish();step(2);assert.equal(shot(),'Nod');finish()
    random=.86;step(80)
    assert.equal(shot(),'Bored')
  }
  function lonely() {
    choose('familiar')
    random=.88;step(190)
    assert.equal(shot(),'Lonely')
  }
  return {restart,command,step,shot,finish,until,tap,upset,choose,bored,lonely,next:(n=1)=>day+=n,
    random:value=>random=value,get today(){return day},get pet(){return pet},get state(){return pet.state},
    get history(){return history},get profile(){return profile},get story(){return story},
    get cue(){return pet.state.memoryCue},get writes(){return writes},get reads(){return reads}}
}

test('calendar days, near / faint / gone, bad siblings and bounded records',()=>{
  let day=first,store=saved({peace:{...entry('L',2),coords:[1,2]},show:entry('solo',14),
    leisure:entry('unknown'),play:entry('explore',-1),clue:entry('comfort',6),junk:entry('private')})
  const m=moments({today:()=>day,readMoments:()=>store,writeMoments:v=>store=v},true)
  assert.deepEqual(store,saved({peace:entry('L',2),clue:entry('comfort',6)}))
  for(const [days,full] of [[3,2],[7,4],[14,7]]) {
    for(let age=-1;age<=days+1;age++)
      assert.equal(freshness(day-age,day,days),age<0 || age>=days?0:age<full?1:.5)
  }
  assert.equal(m.show(m.read('peace')),true)
  assert.equal(m.show(m.read('peace')),false)
  m.record('peace','head')
  assert.equal(m.read('peace').shown,true)
  assert.equal(m.read('peace').result,'head')
  m.record('peace','wrong');m.record('toString','head')
  assert.equal(m.read('peace').result,'head')
  day++
  assert.equal(m.read('clue'),undefined)
  assert.equal(m.read('peace').shown,false)
  day-=3;m.refresh()
  assert.equal(store,null)
  assert.equal(m.any,false)
})

test('opt-in independent of old saves, session works without disk, turning off and clearing really delete',()=>{
  for(const settings of [{},{rememberStories:true},{rememberStories:true,rememberGrowth:true}]) {
    const f=setup({settings})
    f.choose('solve')
    assert.equal(f.state.hasMoments,true)
    assert.equal(f.history,null)
    assert.equal(f.writes,0);assert.equal(f.reads,0)
    f.command('choice','solve');f.step(2.62)
    assert.equal(f.cue.result,'solve')
    f.command('stop')
    f.restart();assert.equal(f.state.hasMoments,false)
  }
  const f=setup({settings:{rememberStories:true}})
  f.choose('comfort');f.command('set',{rememberMoments:true})
  assert.deepEqual(f.history,saved({clue:entry('comfort')}))
  assert.equal(f.state.rememberGrowth,false)
  f.command('set',{rememberMoments:false})
  assert.equal(f.state.hasMoments,true)
  assert.equal(f.history,null)
  f.command('set',{rememberMoments:true})
  f.command('set',{rememberStories:false})
  assert.equal(f.history,null);assert.equal(f.state.rememberMoments,false)
  f.command('set',{rememberStories:true})
  assert.equal(f.state.rememberMoments,false)
  f.command('forget');f.command('set',{rememberMoments:true})
  assert.equal(f.history,null);assert.equal(f.state.hasMoments,false)
  f.restart()
  assert.equal(f.state.hasMoments,false)
})

test('only successful in-window reconciliation remembers the side, a later choice wins, no extra growth',()=>{
  const f=setup()
  f.upset()
  f.tap('hand','L');assert.equal(f.shot(),'HandRetryL')
  assert.equal(f.history,null)
  f.step(2.5);f.tap('hand','R')
  assert.equal(f.history,null)
  f.tap('hand','L');assert.equal(f.shot(),'Moved')
  assert.deepEqual(f.history,saved({peace:entry('L')}))
  f.restart(1)
  const before=structuredClone(f.profile)
  f.upset();f.step(2.28)
  assert.equal(f.cue.result,'L')
  assert.ok(memoryFace(f.cue,2.28).params.lookX>0)
  f.finish();f.step(15.1)
  assert.equal(f.shot(),'HandRetryL')
  assert.equal(f.pet.replyToken(),null)
  f.step(2.45);assert.equal(f.pet.replyToken(),f.state.serial)
  f.finish();assert.equal(f.history.items.peace.day,first)
  assert.deepEqual(f.profile.bond,before.bond)
  for(const duringPeek of [false,true]) {
    const g=setup({history:saved({peace:entry('L')})})
    g.upset();g.step(2.27)
    if(!duringPeek)g.finish()
    g.tap('hand','R')
    assert.equal(g.shot(),'HandRetry')
    g.step(2.6);g.tap('hand','R')
    assert.equal(g.history.items.peace.result,'R')
  }
})

test('trust gate, soft memory, expiry and the head alternative leave the first protest intact',()=>{
  for(const [age,relationship] of [[1,[9,40,25]],[1,[40,34,25]],[2,bond],[3,bond]]) {
    const f=setup({history:saved({peace:entry('L',age)}),relationship})
    f.upset();f.step(2.25)
    assert.equal(f.cue?.strength,age===3?undefined:age===2?.5:1)
    f.finish();f.step(15.1)
    assert.equal(f.shot(),'HandRetry')
  }
  const f=setup()
  f.upset();f.tap('head')
  assert.equal(f.shot(),'MakePeace')
  assert.deepEqual(f.history.items.peace,entry('head'))
  f.restart(1);f.upset();f.step(2.3)
  assert.ok(memoryFace(f.cue,2.3).params.lookY>0)
})

test('a completed shared choice crosses into a real map, only when pointing, never invents a parcel',()=>{
  for(const result of ['solve','comfort']) {
    const f=setup({story:paper})
    f.command('choice',result)
    f.finish()
    assert.equal(f.history,null)
    f.command('stop')
    assert.equal(f.history,null)
    f.choose(result)
    assert.deepEqual(f.history,saved({clue:entry(result)}))
    assert.equal(f.state.snack,'paperSaved')
    f.restart(2)
    const baseline=structuredClone(f.profile.bond)
    f.command('snack')
    assert.equal(f.shot(),'PaperMap')
    f.step(3.1);assert.equal(f.cue,null)
    f.step(.42)
    assert.equal(f.cue.result,result)
    assert.equal(memoryFace(f.cue,3.52)?.index,result==='solve'?40:undefined)
    assert.equal(f.state.snack,'mapped')
    f.step(.6)
    assert.equal(memoryFace(f.cue,4.12).index,result==='solve'?16:31)
    assert.deepEqual(f.profile.bond,baseline.map((n,i)=>n+[2,0,1][i]))
    assert.deepEqual(f.history.items.clue,{...entry(result),shown:first+2})
    f.step(.57);assert.equal(f.cue,null)
    f.until('idle')
    f.command('choice',result);f.step(2.65)
    assert.ok(!f.cue,'already shown today')
  }
  const f=setup()
  f.choose('solve');assert.equal(f.state.snack,null)
  f.command('choice','comfort');f.step(2.6)
  assert.ok(!f.cue);assert.equal(f.history.items.clue.result,'solve')
  f.until('idle');assert.equal(f.history.items.clue.result,'comfort')
})

test('novelty, quiet company and a remembered clue each replace only their own context',()=>{
  const f=setup()
  for(const name of ['together','familiar','comfort','planned','explore','beside']) f.choose(name)
  assert.deepEqual(f.history.items,{leisure:entry('beside'),play:entry('explore'),clue:entry('comfort')})
  f.command('endCompany')
  f.command('choice','improvise');f.finish();f.command('stop')
  assert.equal(f.history.items.leisure.result,'beside')
  f.choose('improvise');assert.equal(f.history.items.leisure.result,'improvise')
})

test('one clue, different relationships and temperament, no inferred history and no two credits',()=>{
  const holds=[]
  for(const sign of [-60,60]) {
    const f=setup({history:saved({clue:entry('comfort',2)}),base:[sign,0,sign,0],story:paper})
    f.command('snack');f.step(4.08);holds.push(f.cue.hold)
  }
  assert.ok(Math.abs(holds[0]-.2)<.001 && Math.abs(holds[1]-.4)<.001)
  const stranger=setup({history:saved({clue:entry('comfort')}),relationship:[5,24,7],story:paper})
  stranger.command('snack');stranger.step(4.08)
  assert.ok(stranger.cue.hold<holds[0]);assert.equal(stranger.cue.trusted,false)
  const close=setup({relationship:[90,90,90],story:paper})
  close.command('snack');close.step(4.02)
  assert.ok(!close.cue);assert.equal(close.history,null)
})

test('practice is earned on a real finale, then eases naturally without shifting the last beat',()=>{
  const f=setup()
  f.command('show');f.until('Bow')
  assert.equal(f.history,null)
  f.command('stop');f.restart();assert.equal(f.history,null)
  f.command('show');f.until('Bow');f.finish()
  assert.deepEqual(f.history.items.show,entry('solo'))
  f.command('show');assert.equal(f.state.affect.feeling,null,'same run already fluent')
  for(const [age,at] of [[1,.8],[6,.8],[7,1.4],[13,1.4],[14,null]]) {
    const actor=setup({history:saved({show:entry('solo',age)})})
    actor.command('show')
    assert.equal(actor.state.stageEase,at)
    assert.equal(actor.state.affect.feeling,'Anxious')
    actor.step((at??2)-.01)
    assert.equal(actor.state.affect.settling,false)
    if(at) {
      actor.step(.05)
      assert.equal(actor.state.affect.settling,true)
      actor.step(1.71-actor.state.elapsed)
      assert.equal(actor.cue?.result,at===.8?'solo':undefined)
    }
    actor.finish()
    assert.equal(actor.shot(),'Run')
    actor.finish();actor.step(1.59)
    assert.equal(actor.pet.replyToken(),null)
    actor.step(.02)
    assert.equal(actor.pet.replyToken(),actor.state.serial)
    actor.tap('bell')
    assert.equal(actor.shot(),'Cheer')
    assert.equal(actor.history.items.show.result,'partner')
  }
  f.restart(1);f.command('show');f.until('TapWait');f.step(1.8);f.tap('head')
  assert.equal(f.history.items.show.result,'partner')
  f.restart(1);f.command('show');f.step(1.66)
  assert.ok(!f.cue)
  f.until('TapWait');f.step(1.24)
  assert.equal(f.cue.result,'partner')
  assert.equal(f.pet.replyToken(),null)
  assert.ok(memoryFace(f.cue,1.24).params.lookY>0)
  f.step(.4);assert.ok(!f.cue);assert.equal(f.pet.replyToken(),f.state.serial)
})

test('ordinary bows, stopping, declining, a replay and an automatic solo do not manufacture a performance',()=>{
  const f=setup()
  f.command('play',catalog.moves.findIndex(m=>m.id==='Bow'));f.finish()
  f.command('show');f.until('TapWait');f.command('later',f.state.serial);f.finish()
  f.command('feeling','Anxious');f.tap('head');f.finish()
  assert.equal(f.history,null)
  for(const name of ['duet','duet']) {
    f.command(name);f.step(2);f.tap('bell');f.finish()
  }
  f.step(1801) // Let the earlier "later" request finish its full quiet period.
  assert.equal(f.state.story,'show')
  assert.equal(f.state.manual,false)
  f.until('idle')
  assert.equal(f.history,null)
})

test('one real paper parcel, gift only from the contact, then a map remembering something else entirely',()=>{
  const f=setup({story:shared})
  f.choose('comfort')
  f.command('give')
  f.step(1.56);assert.equal(f.state.gifted,false)
  f.step(.08);assert.equal(f.state.gifted,true)
  f.command('stop')
  assert.deepEqual(f.history,saved({clue:entry('comfort')}))
  f.restart(1)
  f.command('snack');assert.equal(f.shot(),'PaperBlank')
  f.step(2.8) // exactly on paper.empty, before the parcel changes phase
  assert.equal(f.state.snack,'empty')
  f.step(.16)
  assert.equal(f.cue.key,'gift')
  assert.equal(f.state.gifted,false)
  assert.equal(f.state.affect.feeling,null)
  f.finish();f.step(.28)
  assert.equal(f.cue.key,'thanks')
  assert.equal(memoryFace(f.cue,.28).index,30)
  f.finish();assert.equal(f.state.snack,'paperSaved')
  f.restart(1)
  f.command('snack');f.step(4.17)
  assert.equal(f.cue.result,'comfort')
  assert.equal(f.state.snack,'mapped')
  f.restart(1);f.command('snack')
  assert.equal(f.shot(),'SnackTake')
  assert.equal(f.state.gifted,false)
})

test('no gift, an expired gift, an interrupted gift and a pastry he ate have distinct safe continuations',()=>{
  for(const kind of ['none','stopped','faint','expired','eaten']) {
    const f=setup({story:kind==='eaten'?{version:1,snack:{phase:'eaten',day:first}}:shared})
    if(['stopped','faint','expired'].includes(kind)) {
      f.command('give');f.step(kind==='stopped'?1:2);f.command('stop')
    }
    f.restart(kind==='expired'?7:kind==='faint'?5:1)
    f.command('snack');f.step(2.92)
    assert.equal(f.cue?.strength,kind==='faint'?.5:undefined)
    assert.equal(f.state.affect.feeling,kind==='eaten'?'Disappointed':null)
    f.finish();assert.equal(f.shot(),kind==='eaten'?'PaperSketch':'PaperFold')
    f.step(.21)
    assert.equal(f.cue?.key,kind==='faint'?'thanks':undefined)
    assert.equal(f.history,null)
  }
})

test('tapping or stroking staged feelings never writes or renews actual comforts',()=>{
  const history=saved({Bored:entry('head',1),Lonely:entry('stroke',1)})
  const f=setup({history})
  for(const {id} of feelings) for(const type of ['head','hand','stroke']) {
    f.command('feeling',id)
    f.step(moves.get(id).duration-.42)
    assert.ok(!f.cue)
    if(type==='stroke') {
      f.pet.stroke('L');f.pet.endStroke(true)
    } else {f.tap(type);f.finish()}
  }
  assert.deepEqual(f.history,history)
})

test('a successful comfort belongs to its natural episode even across the last frame, without a growth vote',()=>{
  for(const id of ['Bored','Lonely']) for(const method of ['head','hand','stroke']) {
    const f=setup({story:id==='Lonely'?{version:1,duet:{ending:'bell',day:first}}:null})
    const start=id==='Lonely'?f.lonely:f.bored
    start()
    const before=structuredClone(f.profile)
    const token=f.pet.comfortToken()
    f.finish()
    assert.equal(f.pet.comfortToken(),token)
    if(method==='stroke') {
      assert.ok(f.pet.stroke('R'));f.step(1.2)
      assert.ok(!f.history?.items[id]);f.pet.endStroke(true)
    } else {
      f.tap(method)
      assert.equal(f.state.story,'comforted')
      assert.ok(!f.history?.items[id])
      f.finish()
    }
    assert.deepEqual(f.history.items[id],entry(method))
    assert.deepEqual(f.profile,before)
    f.restart();start()
    f.step(id==='Bored'?4.62:4.92)
    assert.equal(f.cue.key,id)
    const gaze=memoryFace(f.cue,f.state.elapsed)
    if(method==='stroke') assert.ok(gaze.params.blinkL>.8)
    else if(method==='head')assert.ok(gaze.params.lookY>.8)
    else assert.ok(gaze.params.lookX>.8)
    f.finish();f.step(1.32)
    assert.equal(f.state.story,'recovering')
    assert.equal(f.history.items[id].day,first)
  }
})

test('a cancelled comfort, attention request or a missed window cannot teach a habit',()=>{
  for(const reason of ['stroke','interrupted','work','late','nothing','hidden','clear','drag']) {
    const f=setup()
    f.bored()
    if(reason==='nothing') {f.finish();f.step(1.4);f.finish()}
    if(reason==='stroke') {f.pet.stroke('L');f.pet.endStroke(false)}
    if(reason==='late') {f.finish();f.step(1.4);f.tap('head');f.finish()}
    if(reason==='interrupted') {f.tap('hand');f.pet.interruptFeeling()}
    if(reason==='hidden') {f.pet.stroke('L');f.pet.depart();f.pet.endStroke(true)}
    if(reason==='drag') {f.pet.drag();f.pet.drop(true)}
    if(reason==='work') {f.tap('hand');f.pet.observe({work:true});f.command('stop')}
    if(reason==='clear') {f.tap('head');f.command('forget');f.step(4)}
    assert.equal(f.history,null,reason)
  }
})

test('memory biases a single eligible recovery without boosting a staged feeling or stacking comfort',()=>{
  const chosen=(result,age=0,extra={},manual=false)=>{
    const f=setup({history:saved({...extra,...(result && {play:entry(result,age)})})})
    if(manual) f.command('feeling','Bored')
    else f.bored()
    f.step(4.5);f.finish();f.step(1.32)
    const {options,weights}=f.pet.decision()
    return Object.fromEntries(options.map((name,i)=>[name,weights[i]]))
  }
  const plain=chosen(null)
  for(const [result,id] of [['familiar','LookAround'],['explore','Curious']]) {
    for(const [age,factor] of [[0,1.35],[4,1.175],[7,1]]) {
      assert.deepEqual(chosen(result,age),{...plain,[id]:plain[id]*factor})
    }
    assert.deepEqual(chosen(result,0,{Bored:entry('stroke')}),plain)
    assert.deepEqual(chosen(result,0,{},true),chosen(null,0,{},true))
  }
})

test('four distinct leisure styles use existing pools and cooldown, never schedule a new activity',()=>{
  function idle(result,age=0,world=null){
    const f=setup({history:result?saved({leisure:entry(result,age)}):null})
    if(world)f.pet.observe(world)
    f.step(190)
    return f
  }
  const {weights,options}=idle(null).pet.decision()
  for(const [result,action] of Object.entries({together:'cheerful',beside:'quiet',planned:'routine',improvise:'invent'})) {
    const at=options.indexOf(action)
    assert.ok(at>=0)
    for(const [age,factor] of [[0,1.35],[2,1.175],[3,1]]) {
      const f=idle(result,age)
      const d=f.pet.decision()
      assert.deepEqual(d.options,options)
      assert.deepEqual(d.weights,weights.map((w,i)=>i!==at?w:w*factor))
      assert.equal(f.state.beside,false)
    }
    for(const flag of ['work','passive','quiet','resting','conserve']) {
      const f=idle(result,0,{[flag]:true})
      assert.equal(f.pet.decision(),null)
      assert.equal(f.history.items.leisure.shown,undefined)
    }
  }
  const f=idle('planned')
  assert.equal(f.shot(),'March')
  assert.equal(f.history.items.leisure.shown,first)
  f.restart();f.step(190)
  assert.deepEqual(f.pet.decision().weights,weights)
})

test('a pause, notice, pinned face, different choice, or an interrupted glance cannot spend a memory in advance',()=>{
  for(const reason of ['notice','face','interruption','focus','pause','forget']) {
    const f=setup({story:paper,history:saved({clue:entry('comfort',1)})})
    if(reason==='face') f.command('face',3)
    if(reason==='notice')f.state.activity={notice:{kind:'approval'}}
    f.command('snack')
    f.step(3.42)
    assert.equal(f.history.items.clue.shown,undefined,'not until 3.9 s')
    if(reason==='focus')f.pet.timing({stage:'focus',status:'running'},false)
    if(reason==='interruption')f.command('stop')
    if(reason==='pause')f.command('pause')
    if(reason==='forget')f.command('forget')
    f.step(.68)
    if(reason==='forget') {
      assert.equal(f.history,null)
      assert.equal(f.state.hasMoments,false)
      assert.equal(f.story,null)
    } else {
      assert.equal(f.history.items.clue.shown,undefined,reason)
      if(reason==='pause') {
        f.command('pause')
        f.step(.64);assert.equal(f.history.items.clue.shown,first)
      } else assert.ok(!f.cue)
    }
  }
})

test('forget cancels pending completions and keeps unrelated settings, saves age even across an idle midnight',()=>{
  for(const kind of ['show','choice','stroke','comfort','give']) {
    const f=setup({story:shared})
    if(kind==='show') {f.command('show');f.until('Bow')}
    if(kind==='choice') {f.command('choice','comfort');f.finish()}
    if(kind==='stroke') {f.bored();f.pet.stroke('L')}
    if(kind==='comfort') {f.bored();f.tap('hand')}
    if(kind==='give') {f.command('give');f.step(1.52)}
    f.command('forget')
    f.pet.endStroke(true);f.step(4)
    assert.equal(f.history,null)
    assert.equal(f.state.rememberMoments,true)
    assert.equal(f.state.hasMoments,false)
    f.restart();assert.equal(f.state.hasMoments,false)
  }
  const f=setup({history:saved({peace:entry('R',2)})})
  f.next()
  f.step(11)
  assert.equal(f.history,null)
  assert.equal(f.state.hasMoments,false)
})

test('holding the random sample fixed changes the actual idle or recovery move, then fades',()=>{
  function idle(days,notice=false) {
    const f=setup({history:saved({leisure:entry('planned',days)})})
    f.random(.41)
    if(notice) f.state.activity={notice:{kind:'approval'}}
    f.step(190)
    return f.state.story
  }
  assert.equal(idle(1),'routine')
  assert.equal(idle(3),'sleepy')
  assert.equal(idle(1,true),'sleepy')
  function recover(days,comfort=false) {
    const f=setup({history:saved({play:entry('explore',days),...(comfort && {Bored:entry('head')})})})
    f.bored();f.step(4.6);f.finish();f.random(.27);f.step(1.35)
    return f.shot()
  }
  assert.equal(recover(1),'Curious')
  assert.equal(recover(4),'Whistle')
  assert.equal(recover(7),'Whistle')
  assert.equal(recover(1,true),'Whistle')
})
