import assert from 'node:assert/strict'
import {browser,page,errors,open} from './view.mjs'
try {
  await page.addInitScript(()=>{
    localStorage.setItem('dora-language','zh')
    window.cues=[]
    let time=1000
    const callbacks=[]
    window.requestAnimationFrame=fn=>callbacks.push(fn)
    window.advance=seconds=>{
      const n=Math.max(1,Math.ceil(seconds/.09))
      for(let i=0;i<n;i++) {
        time+=1000*seconds/n
        for(const callback of callbacks.splice(0)) callback(time)
      }
    }
    HTMLMediaElement.prototype.play=function(){window.cues.push(this.src.split('/').at(-1));return Promise.resolve()}
  })
  await open()
  const check=await page.evaluate(()=>{
    const $=x=>document.querySelector(x)
    const tap=x=>$(x).click()
    tap('#clock')
    tap('#listen-sound')
    tap('#pomodoro')
    const bottom=$('.sheet').getBoundingClientRect().bottom
    const fits=$('#begin').getBoundingClientRect().bottom<bottom
    tap('#begin')
    tap('#secondary-time')
    tap('#snooze-time')
    tap('[data-setting="alarmSound"]')
    tap('#secondary-time')
    tap('#cancel-time')
    tap('#options')
    tap('#options')
    return {fits,sounds:window.cues,interaction:$('[data-setting="sound"]').getAttribute('aria-checked')}
  })
  assert.deepEqual(check,{fits:true,sounds:['reminder.wav','focus.wav','done.wav','later.wav'],interaction:'true'})
  const actions=await page.evaluate(()=>{
    const click=selector=>document.querySelector(selector).click()
    click('#options')
    advance(.01)
    window.cues=[]
    click('#cards [data-index="0"]')
    advance(.75)
    click('#pause')
    advance(1.3)
    const paused=[...cues]
    click('#pause')
    advance(.59)
    click('#cards [data-index="1"]')
    advance(1.3)
    click('#stop')
    advance(2.6)
    const stopped=[...cues]
    click('#cards [data-index="0"]')
    advance(.24)
    click('#options')
    click('[data-setting="sound"]')
    advance(2)
    return {paused,stopped,muted:[...cues]}
  })
  const paused=['crouch.wav','jump.wav']
  const stopped=[...paused,'land.wav','angry.wav','stomp.wav']
  assert.deepEqual(actions,{paused,stopped,muted:[...stopped,'crouch.wav']})
  assert.deepEqual(errors,[])
  console.log('Timer audio routing, preview, mute independence and panel fit passed. Jump, stomp, pause, stop and mute passed')
} finally {await browser.close()}
