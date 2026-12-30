import assert from 'node:assert/strict'
import {browser,page,errors,open,snap} from './view.mjs'

try {
  await page.addInitScript(()=>{
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-settings-v1',JSON.stringify({autonomous:false,sound:false,alarmSound:true}))
    let time=1000
    const frames=[]
    window.requestAnimationFrame=cb=>frames.push(cb)
    window.advance=seconds=>{
      const n=Math.max(1,Math.ceil(seconds/.13))
      for(let i=0;i<n;i++){
        time+=seconds*1000/n
        for(const cb of frames.splice(0)) cb(time)
      }
    }
    window.played=[]
    // Test the choice and order of cues independently of the output device.
    HTMLMediaElement.prototype.play=function(){
      played.push(this.src.split('/').at(-1))
      return Promise.resolve()
    }
  })
  await open()
  await page.evaluate(()=>advance(.01))
  const click=id=>page.evaluate(s=>document.getElementById(s).click(),id)
  const due=async()=>{await click('begin');await click('secondary-time');await page.waitForSelector('#alarm')}
  const record=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dora-timer-v1')).timer)
  const ack=async(kind,action='Nod')=>{
    assert.equal(await page.getAttribute('#ack','data-kind'),kind)
    assert.ok(await page.isHidden('#alarm'))
    const shape=kind==='praise'?'.thumb':'.later'
    assert.ok(await page.isVisible('#ack '+shape))
    assert.equal(await page.getAttribute('#pet','data-action'),action)
    const inside=await page.evaluate(()=>{
      const a=document.querySelector('#ack').getBoundingClientRect(),p=document.querySelector('#pet').getBoundingClientRect()
      const actor=document.querySelector('#actor').getBoundingClientRect()
      return a.left>=p.left && a.right<=p.right && a.top>=p.top && a.bottom<=p.bottom &&
        a.bottom<actor.top+.4*actor.height
    })
    assert.ok(inside)
  }
  await click('stop')
  await click('clock')
  await due()
  await click('confirm-time')
  await ack('praise')
  assert.equal(await record(),null)
  await page.evaluate(()=>advance(.81))
  await page.waitForTimeout(370)
  await snap('praise')
  await page.waitForSelector('#ack',{state:'hidden'})
  await due()
  await click('secondary-time')
  await ack('later')
  assert.equal(await page.innerText('#ack b'),'+5 分钟')
  const after=(await record()).end-Date.now()
  assert.ok(after>295000 && after<=300000)
  await page.evaluate(()=>advance(.39))
  await page.waitForTimeout(350)
  await snap('later')
  await click('cancel-time')
  assert.ok(await page.isHidden('#ack'))
  assert.deepEqual(await page.evaluate(()=>played),['reminder.wav','praise.wav','reminder.wav','later.wav'])
  await page.evaluate(()=>document.querySelector('[data-setting="alarmSound"]').click())
  await click('options')
  await click('options')
  await page.evaluate(()=>document.querySelector('[data-setting="effects"]').click())
  await page.evaluate(()=>document.querySelector('[data-width="192"]').click())
  await click('options')
  await click('sleep')
  await click('clock')
  await page.evaluate(()=>{const select=document.querySelector('[name="type"]');select.value='every';select.dispatchEvent(new Event('input',{bubbles:true}))})
  await due()
  await click('primary-time')
  await ack('praise','')
  assert.equal(await page.getAttribute('#pet','data-mode'),'sleep')
  assert.equal((await record()).status,'running')
  assert.equal(await page.evaluate(()=>document.querySelector('#ack').getAnimations({subtree:true}).length),0)
  await click('secondary-time')
  await click('snooze-time')
  await ack('later','')
  assert.equal((await record()).duration,300000)
  assert.equal(await page.evaluate(()=>played.length),4)
  assert.deepEqual(errors,[])
  console.log('Acknowledgment & snooze: both controls, duration, sound, 192 px, sleep, no effects, repeat and cancel passed')
} finally {await browser.close()}
