// Exercise the real chooser and rig against the built clips. Use the same
// playhead for each comparison so changes in the underlying pose can't pass
// for a remembered expression. Nothing is injected into the shipping app.
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdir,writeFile} from 'node:fs/promises'
import {browser,page,catalog,errors} from '../test/view.mjs'

try {
  const {outputFiles}=await build({stdin:{contents:`
    import {stage} from './src/stage.js'
    import {companion} from './src/behavior.js'
    window.actor=companion
    window.ready=stage(document.querySelector('canvas'))
  `,resolveDir:process.cwd()},define:{__CATALOG__:JSON.stringify(catalog)},format:'iife',bundle:true,write:false})
  await page.route('http://pet.test/memory-test',r=>r.fulfill({contentType:'text/html',body:
    '<!doctype html><body><canvas style="width:288px;height:324px"></canvas></body>'}))
  await page.goto('http://pet.test/memory-test')
  await page.addScriptTag({content:outputFiles[0].text})
  const frames=await page.evaluate(async catalog=>{
    const stage=await window.ready, canvas=document.querySelector('canvas')
    const all=new Map([...catalog.moves,...catalog.scenes,...catalog.affect].map(c=>[c.id,c]))
    const frames={}
    const day=21200
    function sample(key,result,age=1,other={}) {
      let random=.5
      const history=result?{version:1,items:{[key]:{day:day-age,result}}}:null
      const pet=actor(catalog,{rememberMoments:true,rememberGrowth:true,rememberStories:true},()=>random,{
        hour:()=>12,today:()=>day,readGrowth:()=>({version:1,bond:[40,50,40],base:[0,0,0,0]}),
        readMoments:()=>history,read:()=>({version:1,...other})
      })
      const {state:s}=pet
      const shot=()=>s.scene??catalog.moves[s.index].id
      const finish=()=>pet.tick(all.get(shot()).duration-s.elapsed+.001)
      const command=(type,value)=>pet.command({type,value})
      function frame(label,expected,at) {
        if(s.mode!=='playing' || shot()!==expected || s.elapsed>at)
          throw Error(label+' got '+s.mode+' '+shot()+' '+s.elapsed)
        pet.tick(at-s.elapsed)
        // Settle the camera's exponential damping to its exact target. It
        // may still be returning from a previous test's angled hand offer.
        stage.draw(s,at,10,null)
        frames[label]=canvas.toDataURL()
      }
      return {pet,finish,frame,command,roll:n=>random=n}
    }
    for(const name of ['none','solve','comfort','expired']) {
      const f=sample('clue',name==='expired'?'comfort':name==='none'?null:name,name==='expired'?7:2,
        {snack:{phase:'paperSaved',day:day-1}})
      f.command('snack')
      f.frame('point-'+name,'PaperMap',3.54)
      f.frame('look-'+name,'PaperMap',4.13)
    }
    for(const name of ['none','head','L','R']) {
      const f=sample('peace',name==='none'?null:name)
      for(let i=0;i<4;i++)f.pet.touch('nose',700*i)
      f.finish();f.pet.tick(8.2)
      f.frame('peace-'+name,'SulkPeek',2.36)
      f.finish();f.pet.tick(15.1)
      f.frame('offer-'+name,name==='L'?'HandRetryL':'HandRetry',2.68)
    }
    for(const name of ['none','solo','partner','faint']) {
      const f=sample('show',name==='faint'?'partner':name==='none'?null:name,name==='faint'?9:1)
      f.command('show')
      f.pet.tick(.81)
      f.frame('jump-'+name,'Jump',1.22)
      f.frame('land-'+name,'Jump',1.68)
      f.finish();f.finish()
      f.frame('beat-'+name,'TapWait',1.22)
    }
    for(const name of ['shared','gift','eaten','old']) {
      const eaten=name==='eaten'
      const f=sample(null,null,0,{snack:{phase:eaten?'eaten':'shared',gifted:['gift','old'].includes(name),
        day:day-(name==='old'?7:1)}})
      f.command('snack')
      f.frame('paper-'+name,eaten?'PaperOpen':'PaperBlank',3)
      f.finish()
      f.frame('fold-'+name,eaten?'PaperSketch':'PaperFold',.27)
    }
    for(const id of ['Bored','Lonely']) for(const name of ['none','stroke','head','hand']) {
      const f=sample(id,name==='none'?null:name,1,id==='Lonely'?{duet:{ending:'bell',day}}:{})
      if(id==='Bored') {
        f.pet.tick(190);f.finish();f.pet.tick(2);f.finish();f.roll(.86);f.pet.tick(80)
      } else {
        f.command('choice','familiar');f.finish();f.finish();f.roll(.88);f.pet.tick(190)
      }
      f.frame(id+'-'+name,id,id==='Bored'?4.64:4.98)
    }
    return frames
  },catalog)
  const groups={point:['none','solve'],look:['none','comfort','solve'],peace:['head','L','R','none'],
    offer:['L','R'],jump:['none','partner'],land:['solo','partner'],beat:['solo','partner'],
    paper:['shared','gift','eaten'],fold:['shared','gift','eaten'],
    Bored:['head','hand','stroke','none'],Lonely:['head','hand','stroke','none']}
  await mkdir('/tmp/dora-moment-frames',{recursive:true})
  for(const [name,url] of Object.entries(frames))
    await writeFile('/tmp/dora-moment-frames/'+name+'.png',Buffer.from(url.split(',')[1],'base64'))
  for(const [title,variants] of Object.entries(groups)) {
    const urls=variants.map(v=>frames[title+'-'+v])
    assert.ok(urls.every(Boolean),title)
    assert.equal(new Set(urls).size,variants.length,title)
  }
  for(const [a,b] of [['look-none','look-expired'],['paper-shared','paper-old'],['fold-shared','fold-old'],['point-none','point-comfort'],
    ['offer-R','offer-none'],['jump-faint','jump-none'],['beat-faint','beat-none']])
    assert.ok(frames[a]===frames[b],a+' was supposed to match '+b)
  assert.deepEqual(errors,[])
  console.log('WebGL memory poses OK · '+Object.keys(frames).length+' timed frames, '+Object.keys(groups).length+' expression / gesture comparisons, 7 matched controls')
} finally {await browser.close()}
