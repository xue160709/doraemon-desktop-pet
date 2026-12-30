import assert from 'node:assert/strict'
import {browser,page,errors,open,snap} from './view.mjs'

try {
  await page.setViewportSize({width:908,height:652})
  await page.addInitScript(()=>{
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-settings-v1',JSON.stringify({size:320,sound:true,autonomous:false,gaze:false,rememberStories:true,rememberGrowth:true}))
    if(!localStorage.getItem('dora-stories-v1')){
      const d=new Date()
      const day=Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000
      localStorage.setItem('dora-stories-v1',JSON.stringify({version:1,snack:{day,phase:'wrapped'},
        duet:{day,ending:'head',asked:day}}))
    }
    let time=1200,token=0
    performance.now=()=>time
    const q=new Map()
    window.requestAnimationFrame=callback=>{q.set(++token,callback);return token}
    window.cancelAnimationFrame=id=>q.delete(id)
    window.stepPet=s=>{
      for(let i=0,n=Math.ceil(s/.095);i<n;i++){
        time+=1000*s/n
        const batch=Array.from(q.values());q.clear()
        for(const cb of batch)cb(time)
      }
    }
    window.cues=[]
    HTMLMediaElement.prototype.play=function(){
      cues.push(this.src.split('/').at(-1).replace('.wav',''))
      return Promise.resolve()
    }
  })
  const step=s=>page.evaluate(s=>stepPet(s),s)
  const at=async id=>assert.equal(await page.getAttribute('#pet','data-action'),id)
  const click=id=>page.evaluate(id=>document.getElementById(id).click(),id)
  const portion=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dora-stories-v1')).snack)
  const visit=async()=>{
    await step(.1)
    await click('options');await click('story-link');await click('snack-tab')
  }
  const tomorrow=async()=>{
    await page.evaluate(()=>{
      const state=JSON.parse(localStorage.getItem('dora-stories-v1'))
      state.snack.day--
      state.duet.day--
      if(Number.isInteger(state.duet.asked)) state.duet.asked--
      if(state.snack.watchDay)state.snack.watchDay--
      localStorage.setItem('dora-stories-v1',JSON.stringify(state))
    })
    await page.reload()
    await page.waitForSelector('[data-ready=true]')
    await visit()
  }
  const reach=async(id,elapsed=0)=>{
    await page.evaluate(id=>{
      const pet=document.getElementById('pet')
      for(let i=0;i<160 && pet.dataset.action!==id;i++)stepPet(.08)
    },id)
    await at(id)
    await step(elapsed)
    await at(id)
  }
  await open();await visit()
  assert.equal(await page.innerText('#join-snack'),'今天换我守夜')
  await snap('night-panel')
  await click('join-snack')
  await at('Nod')
  await reach('Yawn',1.4);await snap('night-yawn')
  await reach('Doze',2.23);await snap('night-doze')
  await reach('SnackOpen',1.65)
  await reach('SnackOffer',2.62);await snap('night-choice')
  const {x,y,width,height}=await page.locator('canvas').boundingBox()
  await page.mouse.click(x+width*.425,y+height*.775)
  await page.waitForTimeout(320)
  await at('SnackRetract')
  await reach('SnackFinish',1.55);await snap('night-bite')
  assert.equal((await portion()).phase,'kept')
  await step(.55)
  assert.equal((await portion()).phase,'eaten')
  await reach('Relief',1.7)
  assert.ok((await page.evaluate(()=>cues)).includes('gulp'))
  await tomorrow()
  await click('join-snack')
  await at('PaperOpen');await step(2.34);await snap('paper-stamped')
  await reach('PaperSketch',2.94);await snap('paper-sketch')
  assert.equal((await portion()).phase,'drawing')
  await reach('PaperKeep',2.58);await snap('paper-keep')
  assert.equal((await portion()).phase,'paperSaved')
  assert.equal((await portion()).drawn,true)
  await tomorrow()
  assert.equal(await page.innerText('#join-snack'),'摊开地图')
  await click('join-snack');await reach('PaperMap',3.23);await snap('paper-map')
  assert.equal((await portion()).phase,'mapped')
  await reach('Run',.64);await reach('Cheer',.93)
  await reach('PatWait',2.1)
  await page.mouse.click(x+.5*width,y+.465*height)
  await page.waitForTimeout(320)
  await at('Bashful')
  assert.equal((await portion()).phase,'mapped')
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('dora-stories-v1')).duet.ending),'head')
  await click('quick');await click('desk-tab')
  await snap('note-panel')
  await click('join-typing')
  await reach('Typing')
  await page.evaluate(()=>{window.cues=[]})
  await step(1.48);await snap('typing')
  await step(1.14);await snap('typing-think')
  await step(2.37);await snap('typing-send')
  await reach('Relief',.2)
  const keys=await page.evaluate(()=>cues.filter(c=>['keyleft','keyright','enter'].includes(c)))
  assert.equal(keys.length,16)
  assert.equal(keys.at(-1),'enter')
  await click('quick');assert.equal(await page.innerText('.letter b'),'写好了')
  await click('close')
  // Native test/flight.rs owns the real hide/show. Here emulate its messages
  // so we can verify the same renderer, the letter and the audio sequence.
  const letters=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dora-growth-v1')).days.at(-1).counts.letter??0)
  const emit=(name,generation,visible)=>page.evaluate(({name,generation,visible})=>{
    // The rotor and the door have different timings and soundtracks. Select
    // each route explicitly, restoring the RNG before the next animation frame.
    const random=Math.random
    if(name==='pet-visibility') Math.random=()=>generation<3?.25:.75
    try {dispatchEvent(new CustomEvent(name,{detail:{generation,visible,immediate:false}}))}
    finally {Math.random=random}
  },{name,generation,visible})
  await page.evaluate(()=>{window.cues=[]})
  assert.equal(await letters(),0)
  await emit('pet-visibility',1,false);await step(.65);await snap('ready-to-fly')
  await step(.49);await snap('midair')
  await step(1.2);await emit('pet-visible',1,false)
  await emit('pet-visibility',2,true);await emit('pet-visible',2,true)
  await step(1.37);await snap('incoming')
  assert.equal(await letters(),0)
  await step(1.02);await at('Wink')
  await step(1);await snap('arrived')
  assert.deepEqual(await page.evaluate(()=>cues.slice(0,4)),['takeoff','approach','land','wink'])
  await click('quick');await click('options');await click('story-link');await click('desk-tab')
  assert.ok(await page.isVisible('.letter b'))
  assert.equal(await page.innerText('.letter b'),'还没动笔')
  assert.equal(await letters(),1)
  await click('join-typing')
  await reach('Typing');await reach('Relief',.2)
  await page.evaluate(()=>{window.cues=[]})
  await emit('pet-visibility',3,false);await step(3.5)
  await emit('pet-visible',3,false)
  await emit('pet-visibility',4,true);await emit('pet-visible',4,true)
  await step(2.45)
  assert.equal(await page.getAttribute('#pet','data-flight'),'DoorIn')
  assert.equal(await letters(),1)
  await step(.7);await at('Wink')
  await emit('pet-visible',4,true)
  assert.equal(await letters(),2)
  assert.deepEqual(await page.evaluate(()=>cues.slice(0,6)),['swish','tip','stamp','swish','tip','stamp'])
  await click('quick')
  assert.equal(await page.innerText('.letter b'),'还没动笔')
  await click('duet-tab');await click('join-show')
  await at('Jump');await reach('Run',.5);await reach('TapWait',2)
  await page.mouse.click(x+.5*width,y+.465*height)
  await page.waitForTimeout(320)
  await at('Cheer')
  assert.deepEqual(errors,[])
  console.log('WebGL: night belly hit, last bite, drawing, map, shared cue, 16 keys, rotor and door deliveries, mini show passed')
}finally{await browser.close()}
