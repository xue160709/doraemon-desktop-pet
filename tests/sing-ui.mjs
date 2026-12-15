import {browser,page,catalog,errors,open} from '../test/view.mjs'
import assert from 'node:assert/strict'
const sing=catalog.scenes.find(c=>c.id==='Sing')
try {
  await page.setViewportSize({width:908,height:652})
  await page.addInitScript(()=>{
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-settings-v1',JSON.stringify({size:320,gaze:false,sound:false,autonomous:false}))
    let time=1000
    const frames=[]
    window.requestAnimationFrame=f=>frames.push(f)
    window.advance=s=>{
      const count=Math.ceil(s/.095)
      for(let j=0;j<count;j++){
        time+=s*1000/count
        for(const f of frames.splice(0)) f(time)
      }
    }
  })
  await open()
  const click=selector=>page.evaluate(s=>document.querySelector(s).click(),selector)
  const step=s=>page.evaluate(s=>advance(s),s)
  const check=async id=>assert.equal(await page.getAttribute('#pet','data-action'),id)
  const shot=async (selector,id)=>page.screenshot({path:'/tmp/dora-sing-'+id+'.png',clip:await page.locator(selector).boundingBox(),omitBackground:true})
  await step(.1)
  await click('#stop')
  await click('#faces')
  await click('#groups button:last-child')
  assert.deepEqual(await page.locator('#cards span').allTextContents(),sing.expressions.map(e=>e.label))
  await click('#cards button:last-child')
  await step(.5)
  assert.equal(await page.getAttribute('#pet','data-face'),'34')
  await shot('#pocket','faces')
  await click('#moves')
  await click('#sing')
  await check('Sing')
  assert.ok(await page.isVisible('#stop'))
  let at=0
  for (const expr of sing.expressions) {
    await step(expr.at-at)
    at=expr.at
    await check('Sing')
    await shot('#pet',expr.id)
    if(expr.id==='Lilt'){
      await shot('#pocket','menu')
      await click('#playback')
      await click('#pause')
      await step(9)
      await check('Sing')
      assert.equal(await page.getAttribute('#pet','data-paused'),'true')
      await click('#pause')
    }
  }
  await step(sing.duration-at+.4)
  await check('')
  assert.equal(await page.getAttribute('#pet','data-face'),'34')
  await shot('#pet','after')
  await click('#sing')
  await step(1.5)
  await click('#cards button')
  await step(.4)
  await check('Jump')
  await shot('#pet','interrupt')
  await click('#sing')
  await step(1.3)
  await click('#stop')
  await step(.4)
  await check('')
  await click('#sing')
  await step(1.3)
  await click('#faces')
  await click('#cards button')
  await step(.4)
  await check('')
  assert.equal(await page.getAttribute('#pet','data-face'),'32')
  assert.deepEqual(errors,[])
  console.log('Sing OK: real panel, three expressions, full take, pause, resume, pinned face, replace, stop and expression change')
} finally {await browser.close()}
