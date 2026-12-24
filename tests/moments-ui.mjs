// Built application, real canvas hits, isolated browser data, simulated local
// dates. No additional pet commands, artificial click targets or debug menu.
import assert from 'node:assert/strict'
import {browser,page,errors,open,snap} from '../test/view.mjs'

const get=key=>page.evaluate(key=>JSON.parse(localStorage.getItem('dora-'+key+'-v1')),key)
const memory=()=>get('moments')
const click=selector=>page.locator(selector).evaluate(b=>{
  if(!b.getClientRects().length || b.disabled) throw Error('Unavailable '+b.outerHTML)
  b.click()
})
const panel=async()=>{if(await page.isHidden('#pocket'))await page.evaluate(()=>document.querySelector('#quick').click())}
const step=seconds=>page.evaluate(s=>stepPet(s),seconds)
async function visit() {
  await step(.25);await panel()
  await click('#options');await click('#story-link');await click('#bond-tab')
}
async function tomorrow(days=1) {
  await page.evaluate(n=>sessionStorage.days=Number(sessionStorage.days||0)+n,days)
  await page.reload();await page.waitForSelector('[data-ready=true]');await visit()
}
const tap=async (x,y)=>{
  const r=await page.locator('canvas').boundingBox()
  await page.mouse.click(r.x+r.width*x,r.y+r.height*y)
  await page.waitForTimeout(325)
}
const expect=async name=>assert.equal(await page.getAttribute('#pet','data-action'),name)
const reach=async (id,at=0)=>{
  await page.evaluate(id=>{
    for(let i=0;i<250 && document.querySelector('#pet').dataset.action!==id;i++)stepPet(.12)
  },id)
  await expect(id)
  if(at)await step(at)
}
const consent='[data-setting="rememberMoments"]'
async function protest(){
  await page.evaluate(()=>{document.querySelector('#stop').click();document.querySelector('#close').click()})
  await step(.45)
  for(let i=0;i<4;i++)await tap(.5,.465)
  await expect('Angry');await step(10.5);await expect('SulkPeek')
}
try {
  await page.setViewportSize({width:890,height:600})
  await page.addInitScript(()=>{
    const days=Number(sessionStorage.days||0)
    const RealDate=Date
    window.Date=class extends RealDate {
      constructor(...args){super(...(args.length?args:[2026,11,17+days,12]))}
    }
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-language','zh')
    if(!localStorage.getItem('dora-settings-v1')) {
      localStorage.setItem('dora-settings-v1',JSON.stringify({gaze:false,sound:false,size:256,
        rememberStories:true,rememberGrowth:true}))
      localStorage.setItem('dora-growth-v1',JSON.stringify({version:1,base:[20,0,55,0],bond:[44,55,38]}))
      localStorage.setItem('dora-stories-v1',JSON.stringify({version:1,snack:{day:Date.UTC(2026,11,17)/86400000,phase:'shared'}}))
    }
    let now=1000
    const q=[]
    window.requestAnimationFrame=cb=>q.push(cb)
    window.stepPet=s=>{
      for(let i=0,n=Math.ceil(s/.12);i<n;i++) {
        now+=1000*s/n
        for(const cb of q.splice(0))cb(now)
      }
    }
  })
  await open();await visit()
  assert.equal(await page.getAttribute(consent,'aria-checked'),'false')
  await click('[data-choice="comfort"]')
  await reach('Moved');assert.equal(await memory(),null)
  await reach('');assert.equal(await memory(),null)
  await panel();await click(consent)
  const day=Date.UTC(2026,11,17)/86400000
  assert.deepEqual((await memory()).items.clue,{day,result:'comfort'})
  await snap('memory-settings')
  await click('#snack-tab');await click('#return-gift')
  await step(1.52);assert.ok(!(await get('stories')).snack.gifted)
  await step(.23);assert.equal((await get('stories')).snack.gifted,true)
  await tomorrow()
  assert.equal(await page.getAttribute(consent,'aria-checked'),'true')
  await click('#snack-tab');await click('#join-snack')
  await expect('PaperBlank');await step(2.99)
  await snap('memory-handful')
  await reach('PaperFold',.28);await snap('memory-thanks')
  await reach('')
  assert.equal((await get('stories')).snack.phase,'paperSaved')
  await tomorrow()
  await click('#snack-tab');await click('#join-snack')
  await expect('PaperMap');await step(3.47)
  assert.equal((await memory()).items.clue.shown,undefined)
  await step(.69)
  await snap('memory-look-up')
  assert.equal((await memory()).items.clue.shown,day+2)
  await reach('');await panel();await click('#duet-tab')
  await click('#join-show')
  await reach('Bow',.15);assert.ok(!(await memory()).items.show)
  await reach('');assert.equal((await memory()).items.show.result,'solo')
  await tomorrow()
  await click('#duet-tab');await click('#join-show');await step(1.66)
  await snap('memory-practiced')
  await reach('TapWait',1.95)
  await tap(.5,.395);await expect('Cheer')
  assert.equal((await memory()).items.show.result,'partner')
  await tomorrow()
  await protest()
  await tap(.779,.75);await expect('HandRetryL')
  await step(2.65)
  await tap(.694,.664);await expect('Moved')
  assert.equal((await memory()).items.peace.result,'L')
  await tomorrow();await protest()
  await snap('memory-peek')
  await reach('HandRetryL',2.67);await snap('memory-reach')
  assert.equal((await memory()).items.peace.shown,day+5)
  await visit();await click(consent)
  assert.equal(await memory(),null)
  assert.ok(await get('growth'));assert.ok(await get('stories'))
  await click(consent);assert.ok(await memory())
  await click('#forget-stories')
  for(const key of ['stories','growth','moments'])assert.equal(await get(key),null)
  await tomorrow()
  assert.equal(await memory(),null)
  assert.equal(await page.getAttribute(consent,'aria-checked'),'true')
  assert.equal(await page.isDisabled('#forget-stories'),true)
  assert.deepEqual(errors,[])
  console.log('Memory UI OK · old opt-in, six calendar changes, gift, map, solo/partner, left-hand hit and unprompted re-offer, deletion and reload')
} finally {await browser.close()}
