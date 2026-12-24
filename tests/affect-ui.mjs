import assert from 'node:assert/strict'
import {browser,page,errors,open,snap} from '../test/view.mjs'

const tap=selector=>page.locator(selector).evaluate(b=>{if(b.disabled || !b.getClientRects().length) throw Error('Unavailable '+b.outerHTML);b.click()})
const advance=dt=>page.evaluate(dt=>window.stepPet(dt),dt)
const read=key=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
const growth=()=>read('dora-growth-v1')
const playing=async id=>assert.equal(await page.getAttribute('#pet','data-action'),id)
const visible=async selector=>assert.ok(await page.isVisible(selector),selector)
const panel=async()=>{if(await page.isHidden('#pocket')) await page.evaluate(()=>document.querySelector('#quick').click())}
const visit=async()=>{await panel();await tap('#options');await tap('#story-link');await tap('#bond-tab')}
const fit=()=>page.evaluate(()=>{
  const frame=document.querySelector('.sheet').getBoundingClientRect()
  for(const el of document.querySelectorAll('#story-page button,#story-page p,#story-page label,#story-page span')) {
    const r=el.getBoundingClientRect()
    if(r.width && (r.bottom>frame.bottom-3 || r.right>frame.right-3 || el.scrollWidth>el.clientWidth+2)) throw Error('Overflow '+el.textContent)
  }
})
try {
  await page.setViewportSize({width:890,height:600})
  await page.addInitScript(()=>{
    localStorage.setItem('dora-welcome','1')
    if(!localStorage.getItem('dora-language')) localStorage.setItem('dora-language','zh')
    if(!localStorage.getItem('dora-settings-v1'))
      localStorage.setItem('dora-settings-v1',JSON.stringify({size:320,gaze:false,sound:false,rememberStories:true}))
    const queue=[]
    let time=1000
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.stepPet=seconds=>{
      const n=Math.max(1,Math.ceil(seconds/.12))
      for(let i=0;i<n;i++) {
        time+=1000*seconds/n
        for(const cb of queue.splice(0)) cb(time)
      }
    }
  })
  await open()
  await advance(.2)
  await visit()
  await fit()
  await visible('#save-growth')
  await tap('[data-choice="solve"]')
  await advance(2.4)
  await playing('PointClue')
  await snap('affect-clue')
  await advance(6)
  assert.equal(await growth(),null)
  await panel()
  await tap('#save-growth')
  assert.deepEqual((await growth()).bond,[2,22,6])
  await snap('affect-bond')
  await tap('#bond-more')
  await fit()
  await snap('affect-profile')
  await tap('#bond-more')
  await tap('[data-choice="beside"]')
  await advance(5)
  await playing('QuietCompany')
  await snap('affect-company')
  await advance(11)
  await panel()
  assert.equal(await page.innerText('[data-choice="beside"]'),'结束陪伴')
  await tap('[data-choice="beside"]')
  await tap('#duet-tab')
  await tap('#join-duet')
  await advance(2)
  await visible('#play-later')
  await tap('#play-later')
  await playing('Nod')
  await advance(4)
  const box=await page.locator('canvas').boundingBox()
  for(const side of ['L','R']) {
    await page.mouse.move(box.x+box.width*(side==='L'?.42:.58),box.y+box.height*.32)
    await page.mouse.down()
    await page.waitForFunction(id=>document.querySelector('#pet').dataset.action===id,'Nuzzle'+side,{polling:50,timeout:3000})
    await advance(.95)
    await snap('affect-stroke-'+side)
    await page.mouse.up()
    await playing('')
  }
  assert.equal((await growth()).days.at(-1).counts.stroke,2)
  await page.evaluate(()=>{
    const d=new Date()
    localStorage.setItem('dora-stories-v1',JSON.stringify({version:1,snack:{phase:'shared',
      day:Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000}}))
  })
  await page.reload();await page.waitForSelector('[data-ready=true]')
  await advance(.1)
  await visit();await tap('#snack-tab')
  await tap('#return-gift')
  await advance(1.52)
  assert.ok(!(await read('dora-stories-v1')).snack.gifted)
  await advance(.2)
  assert.equal((await read('dora-stories-v1')).snack.gifted,true)
  await advance(1.6);await playing('ReceiveGift')
  await snap('affect-gift')
  await advance(2)
  await panel()
  assert.ok(await page.isHidden('#return-gift'))
  await tap('#forget-stories')
  assert.equal(await growth(),null)
  assert.equal(await read('dora-stories-v1'),null)
  await tap('#bond-tab')
  await tap('[data-choice="together"]')
  await advance(9.25)
  await visible('#praise-hint')
  // The bell was pressed in time even though the cue disappears during
  // double-click disambiguation. Award the dance, not an ordinary bell hit.
  const c=await page.locator('canvas').boundingBox()
  const x=c.x+c.width*.5
  await page.mouse.click(x,c.y+c.height*.67)
  await advance(.8)
  await page.waitForFunction(()=>document.querySelector('#pet').dataset.action==='Proud',null,{polling:30,timeout:3000})
  assert.equal((await growth()).likes.Dance.level,1)
  await advance(5)
  await page.mouse.dblclick(x,c.y+c.height*.46)
  await playing('Jump')
  await advance(5)
  assert.deepEqual((await growth()).days.at(-1).counts,{together:1,praise:1,jump:1})
  // Rapid hits in four different places are four pokes, not a sequence
  // of double clicks. The resulting conflict cancels the whole burst.
  for(const y of [.46,.34,.67,.78]) await page.mouse.click(x,c.y+c.height*y)
  await playing('Angry')
  await page.waitForTimeout(310)
  await advance(5)
  assert.deepEqual((await growth()).days.at(-1).counts,{together:1,praise:1,jump:1})
  await panel()
  await tap('#forget-stories')
  for(const lang of ['en','ko','ja','zh']) {
    await page.evaluate(code=>{localStorage.setItem('dora-language',code);localStorage.setItem('dora-settings-v1',JSON.stringify({rememberStories:true}))},lang)
    await page.reload();await page.waitForSelector('[data-ready=true]')
    await visit();await fit()
    await tap('#bond-more');await fit()
  }
  assert.deepEqual(errors,[])
  console.log('Four locales, consent, choices, later, left/right stroke, gift contact, bell praise, double click, cross-zone burst and clear passed.')
} finally {await browser.close()}
