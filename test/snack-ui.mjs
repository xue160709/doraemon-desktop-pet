import assert from 'node:assert/strict'
import {browser,page,errors,open,snap} from './view.mjs'

try {
  await page.addInitScript(()=>{
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-settings-v1',JSON.stringify({rememberStories:true,gaze:false}))
    const frames=[]
    let time=1000
    window.requestAnimationFrame=cb=>frames.push(cb)
    window.advance=s=>{
      for(let n=Math.ceil(s/.14),i=0;i<n;i++) {
        time+=s*1000/n
        for(const cb of frames.splice(0)) cb(time)
      }
    }
    window.cues=[]
    HTMLMediaElement.prototype.play=function(){
      cues.push(this.src.split('/').at(-1))
      return Promise.resolve()
    }
  })
  await open()
  const advance=seconds=>page.evaluate(s=>advance(s),seconds)
  const click=id=>page.evaluate(s=>document.getElementById(s).click(),id)
  const at=async id=>assert.equal(await page.getAttribute('#pet','data-action'),id)
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dora-stories-v1')).snack)
  const visit=async()=>{
    await advance(.1)
    await click('options')
    await click('story-link')
    await click('snack-tab')
    await snap('snack-panel')
    await click('join-snack')
  }
  const tomorrow=async()=>{
    await page.evaluate(()=>{
      const data=JSON.parse(localStorage.getItem('dora-stories-v1'))
      data.snack.day--
      localStorage.setItem('dora-stories-v1',JSON.stringify(data))
    })
    await page.reload()
    await page.waitForSelector('[data-ready=true]')
    await visit()
  }
  await visit()
  await at('SnackTake')
  await advance(1.96)
  await snap('whole')
  await advance(2.86)
  await at('SnackSplit')
  await snap('halves')
  await advance(2.47)
  await at('SnackTaste')
  await snap('bite')
  await advance(4.96)
  await at('SnackOffer')
  await snap('pastry')
  await advance(3.45)
  await at('SnackStow')
  await advance(3.72)
  await snap('sealed')
  await advance(2.1)
  assert.equal((await saved()).phase,'wrapped')
  assert.deepEqual(await page.evaluate(()=>cues),['rustle.wav','split.wav','bite.wav','gulp.wav','puzzle.wav','swish.wav','rustle.wav','fold.wav','stamp.wav'])
  await tomorrow()
  await at('SnackOpen')
  await advance(1.64)
  await snap('parcel')
  await advance(6.23)
  await at('SnackOffer')
  const {x,y,width,height}=await page.locator('canvas').boundingBox()
  await page.mouse.click(x+width*.556,y+height*.704)
  await page.waitForFunction(()=>document.querySelector('#pet').dataset.action==='SnackGive',null,{polling:35,timeout:3800})
  assert.equal((await saved()).phase,'kept')
  await advance(1.05)
  assert.equal((await saved()).phase,'shared')
  await advance(1.6)
  await tomorrow()
  await at('PaperBlank')
  await advance(1.94)
  await snap('blank')
  await advance(4.2)
  assert.equal((await saved()).phase,'paperSaved')
  assert.deepEqual(errors,[])
  console.log('WebGL: split, taste, fold, reopen on the next visit, pointer on pastry, empty paper, timed cues passed')
} finally {await browser.close()}
