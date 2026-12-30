import assert from 'node:assert/strict'
import {browser,page,errors,open,snap} from './view.mjs'

try {
  await page.addInitScript(()=>{
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-welcome','1')
    let time=1000
    const queue=[]
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.advance=seconds=>{
      const n=Math.max(1,Math.ceil(seconds/.115))
      for(let i=0;i<n;i++){
        time+=seconds*1000/n
        for(const cb of queue.splice(0)) cb(time)
      }
    }
    window.cues=[]
    HTMLMediaElement.prototype.play=function(){
      cues.push(this.src.split('/').at(-1))
      return Promise.resolve()
    }
  })
  await open()
  const tap=selector=>page.evaluate(s=>document.querySelector(s).click(),selector)
  const wait=seconds=>page.evaluate(s=>advance(s),seconds)
  const data=()=>page.evaluate(()=>({...document.querySelector('#pet').dataset}))
  const waitForAction=id=>page.waitForFunction(name=>document.querySelector('#pet').dataset.action===name,id,{polling:40})
  const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dora-stories-v1')))
  const togglePanel=()=>tap('#quick')
  const head=async()=>{
    const {x,y,width,height}=await page.locator('canvas').boundingBox()
    await page.mouse.click(x+width*.5,y+height*.465)
  }
  await wait(.1)
  await tap('#options')
  await tap('#story-link')
  await snap('story')
  await tap('[data-setting="rememberStories"]')
  await tap('#join-duet')
  assert.equal((await data()).action,'TapWait')
  await wait(2)
  await snap('duet')
  assert.equal(await page.getAttribute('#rhythm','data-filled'),'2')
  assert.deepEqual(await page.evaluate(()=>cues),['step.wav','tip.wav'])
  await wait(3.53)
  await head()
  await wait(.27)
  await waitForAction('Bashful')
  assert.equal((await data()).action,'Bashful')
  assert.deepEqual(await page.evaluate(()=>cues),['step.wav','tip.wav','head.wav'])
  assert.equal((await stored()).duet.ending,'head')
  await togglePanel()
  assert.equal(await page.innerText('.ending b'),'摸摸头')
  // Simulate yesterday in the isolated origin only, without changing system time.
  await page.evaluate(()=>{
    const record=JSON.parse(localStorage.getItem('dora-stories-v1'))
    record.duet.day--
    record.duet.asked--
    localStorage.setItem('dora-stories-v1',JSON.stringify(record))
  })
  await page.reload()
  await page.waitForSelector('[data-ready=true]')
  await wait(.1)
  await tap('#stop')
  await wait(.4)
  await togglePanel()
  await head()
  await waitForAction('Wink')
  // The animation starts on release. Let the independent double-click
  // deadline expire before fast-forwarding the next-day story clock.
  await page.waitForTimeout(300)
  await wait(6.9)
  assert.equal((await data()).action,'PatWait')
  await snap('recall')
  await head()
  await waitForAction('Bashful')
  assert.equal((await data()).action,'Bashful')
  await togglePanel()
  await tap('#options')
  await tap('#story-link')
  await tap('#forget-stories')
  assert.equal(await stored(),null)
  assert.equal(await page.innerText('.ending b'),'还没约好')
  await tap('#join-duet')
  await wait(2.15)
  const {x,y,width,height}=await page.locator('canvas').boundingBox()
  await page.mouse.move(x+width*.5,y+height*.33)
  await page.mouse.down()
  await page.mouse.move(x+width*.55,y+height*.4,{steps:2})
  assert.equal((await data()).mode,'drag')
  assert.equal(await stored(),null)
  await page.mouse.up()
  assert.equal((await data()).action,'Balance')
  assert.equal((await stored()).duet.ending,'drop')
  assert.equal((await page.evaluate(()=>cues)).filter(c=>c==='drop.wav').length,1)
  // Bell and landing use the same body take. Their third-beat silhouettes
  // must stay distinct even with the sound off.
  for(const ending of ['drop','bell']) {
    await page.evaluate(ending=>{
      const record=JSON.parse(localStorage.getItem('dora-stories-v1'))
      record.duet.ending=ending
      record.duet.asked=--record.duet.day
      localStorage.setItem('dora-stories-v1',JSON.stringify(record))
    },ending)
    await page.reload()
    await page.waitForSelector('[data-ready=true]')
    await wait(.1)
    await tap('#options')
    await tap('#story-link')
    await tap('#join-duet')
    await wait(2.15)
    assert.equal(await page.getAttribute('#rhythm','data-cue'),ending)
    assert.ok(await page.isVisible('#rhythm .'+ending))
    assert.ok(await page.isHidden('#rhythm .note'))
  }
  // A deadline between pointer-up and single-click confirmation must win.
  await togglePanel()
  await tap('#forget-stories')
  const timer=op=>page.evaluate(op=>dispatchEvent(new CustomEvent('pet-command',
    {detail:{type:'timer',value:{op}}})),op)
  await timer('start')
  await tap('#join-duet')
  await wait(2)
  await head()
  await timer('finish')
  await tap('#confirm-time')
  await page.waitForTimeout(340)
  assert.equal((await data()).action,'Nod')
  assert.equal(await stored(),null)
  assert.deepEqual(await page.evaluate(()=>cues.slice(-2)),['reminder.wav','praise.wav'])
  await togglePanel()
  await tap('[data-setting="rememberStories"]')
  assert.equal(await stored(),null)
  assert.deepEqual(errors,[])
  console.log('Story panel, late tap, drag, next-day head/bell/drop, alarm priority and clear passed')
} finally {await browser.close()}
