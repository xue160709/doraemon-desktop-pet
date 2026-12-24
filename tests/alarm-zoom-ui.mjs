import assert from 'node:assert/strict'
import {browser,page,open,snap,errors} from '../test/view.mjs'

try {
  await page.setViewportSize({width:1240,height:860})
  await page.addInitScript(()=>{
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-welcome','1')
    if(!localStorage.getItem('dora-settings-v1'))
      localStorage.setItem('dora-settings-v1',JSON.stringify({sound:false,alarmSound:false,autonomous:false}))
  })
  const click=s=>page.locator(s).click()
  const set=size=>page.evaluate(size=>window.dispatchEvent(new CustomEvent('pet-command',
    {detail:{type:'set',value:{size}}})),size)
  const bounds=async width=>{
    await page.waitForFunction(w=>{
      const canvas=document.querySelector('canvas')
      return canvas.clientWidth===w && canvas.width===Math.floor(w*devicePixelRatio) &&
        canvas.parentElement.getAnimations().length===0 && canvas.getBoundingClientRect().width===w
    },width,{timeout:5000})
    const box=await page.locator('canvas').boundingBox()
    assert.equal(box.height,width*1.125)
    assert.ok(box.y>=0 && box.y+box.height<=860)
    return box
  }
  const due=async width=>{
    await click('#secondary-time')
    await page.waitForSelector('#alarm')
    const box=await bounds(width)
    const alarm=await page.locator('#alarm').boundingBox()
    assert.ok(alarm.x>=box.x && alarm.x+alarm.width<=box.x+box.width && alarm.y+alarm.height<=box.y+box.height)
    return box
  }
  await open()
  await click('#clock')
  await page.selectOption('[name="type"]','every')
  await click('#begin')
  const before=await bounds(256)
  await snap('zoom-before')
  const full=await due(384)
  assert.ok(Math.abs(full.y+full.height*.95-before.y-before.height*.95)<1)
  assert.equal(full.x+full.width/2,before.x+before.width/2)
  assert.equal(await page.innerText('#confirm-time'),'这就起来')
  await snap('zoom-due')
  await click('#confirm-time')
  assert.deepEqual(await bounds(256),before)
  await snap('zoom-after')
  await set(192)
  await due(288)
  await page.reload()
  await page.waitForSelector('[data-ready=true]')
  await bounds(288)
  await click('#snooze-time')
  await bounds(192)
  await click('#clock')
  await click('#cancel-time')
  await set(320)
  await click('#pomodoro')
  await page.fill('[name="rounds"]','2')
  await click('#begin')
  for(const stage of ['focus','short','focus','long']) {
    assert.equal(await page.getAttribute('#dial','data-stage'),stage)
    await due(480)
    if(stage==='short') await snap('zoom-break')
    await click('#primary-time')
    await bounds(320)
  }
  await set(640)
  await click('#begin')
  await due(640)
  assert.equal(await page.locator('#actor').evaluate(c=>c.getAnimations().length),0)
  await set(256)
  await bounds(384)
  await click('#cancel-time')
  await bounds(256)
  // Respond before the entrance finishes, then immediately end the next stage.
  await click('#begin')
  await page.evaluate(()=>{
    document.querySelector('#secondary-time').click()
    document.querySelector('#confirm-time').click()
    document.querySelector('#secondary-time').click()
  })
  await bounds(384)
  await click('#cancel-time')
  await bounds(256)
  await page.emulateMedia({reducedMotion:'reduce'})
  await click('#begin')
  await due(384)
  await click('#snooze-time')
  await bounds(256)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('dora-settings-v1')).size),256)
  assert.deepEqual(errors,[])
  console.log('150% zoom and restoration passed for repeated breaks, reload, all Pomodoro stages, XL, live resizing and reduced motion')
} finally {await browser.close()}
