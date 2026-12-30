import assert from 'node:assert/strict'
import {browser,page,errors,open,snap} from './view.mjs'

try {
  await page.addInitScript(()=>{
    localStorage.setItem('dora-settings-v1',JSON.stringify({sound:false,alarmSound:false,gaze:false}))
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-language','zh')
    const pending=[]
    let clock=1000
    window.requestAnimationFrame=cb=>pending.push(cb)
    window.advance=t=>{
      const n=Math.max(1,Math.ceil(t/.125))
      for(let i=0;i<n;i++){
        clock+=t*1000/n
        for(const cb of pending.splice(0)) cb(clock)
      }
    }
    window.cues=[]
    HTMLMediaElement.prototype.play=function(){cues.push(this.src);return Promise.resolve()}
  })
  await open()
  const advance=t=>page.evaluate(dt=>advance(dt),t)
  const waitFor=id=>page.waitForFunction(a=>document.querySelector('#pet').dataset.action===a,id,{polling:40,timeout:4500})
  const tap=async (x,y)=>{
    const r=await page.locator('canvas').boundingBox()
    await page.mouse.click(r.x+r.width*x,r.y+r.height*y)
  }
  const where=()=>page.getAttribute('#pet','data-action')
  await page.evaluate(()=>{document.querySelector('#stop').click();document.querySelector('#close').click()})
  await advance(.4)
  for(const action of ['Wink','Bashful','Kiss','Angry']) {
    await tap(.5,.465)
    await waitFor(action)
    // Four separate taps, outside the intentional double-click window.
    await page.waitForTimeout(295)
  }
  await advance(10.5)
  assert.equal(await where(),'SulkPeek')
  await snap('peek')
  await tap(.221,.75)
  await waitFor('HandRetry')
  await advance(2.6)
  await snap('offer')
  await tap(.306,.664)
  await waitFor('Moved')
  assert.deepEqual(await page.evaluate(()=>cues),[])
  assert.deepEqual(errors,[])
  console.log('Live body hits: angry → peek back → retract & offer the touched hand → reconciliation. Silent mode passed.')
} finally {await browser.close()}
