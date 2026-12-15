import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {browser,page,catalog,errors,open,snap} from './view.mjs'

try {
  // Control only the page's animation clock. Chromium still uses the real
  // renderer, GLB, shaders, input handlers and the production HTML.
  await page.addInitScript(()=>{
    const pending=[]
    let stamp=1000
    window.requestAnimationFrame=callback=>pending.push(callback)
    window.framesFor=seconds=>{
      const count=Math.max(1,Math.ceil(seconds/.145))
      for(let i=0;i<count;i++) {
        stamp+=1000*seconds/count
        for(const cb of pending.splice(0)) cb(stamp)
      }
    }
    // The generated asset catalog uses Chinese labels, independent of OS locale.
    localStorage.setItem('dora-language','zh')
    localStorage.setItem('dora-welcome','1')
  })
  await open()
  const advance=t=>page.evaluate(t=>window.framesFor(t),t)
  const click=selector=>page.evaluate(s=>document.querySelector(s).click(),selector)
  const pet=()=>page.evaluate(()=>({...document.querySelector('#pet').dataset}))
  await advance(.05)
  await advance(.95)
  await snap('greeting')
  assert.ok(await page.isHidden('#controls'))
  assert.ok(await page.isHidden('#stop'), 'the welcome wave is automatic')
  await click('#cards button')
  assert.ok(await page.isVisible('#stop'))
  assert.ok(await page.isHidden('#controls'))
  const reportsDuring=t=>page.evaluate(seconds=>{
    const counts={state:0,progress:0}
    const countState=()=>counts.state++, countProgress=()=>counts.progress++
    window.addEventListener('pet-state',countState)
    window.addEventListener('pet-progress',countProgress)
    window.framesFor(seconds)
    window.removeEventListener('pet-state',countState)
    window.removeEventListener('pet-progress',countProgress)
    return counts
  },t)
  assert.deepEqual(await reportsDuring(.8),{state:0,progress:0},'no timestamps when collapsed')
  await snap('manual')
  await click('#stop')
  await advance(.46)
  assert.ok(await page.isHidden('#stop'))
  await snap('idle')
  const idleCanvas=await page.locator('canvas').boundingBox()
  await page.mouse.click(idleCanvas.x+3,idleCanvas.y+3)
  assert.equal((await pet()).mode,'idle','transparent corners ignore taps')
  await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const read=gl.readPixels
    window.readCount=0
    gl.readPixels=(...args)=>{window.readCount++;return read.apply(gl,args)}
  })
  await page.mouse.click(idleCanvas.x+idleCanvas.width*.5,idleCanvas.y+idleCanvas.height*.465)
  assert.equal((await pet()).action,'Wink')
  assert.equal(await page.evaluate(()=>{
    delete document.querySelector('canvas').getContext('webgl2').readPixels
    return window.readCount
  }),0,'a tap inside the idle head does not stall for GPU readback')
  await advance(4)
  await click('#options')
  await snap('options')
  await click('[data-width="192"]')
  await page.waitForFunction(()=>document.querySelector('canvas').clientWidth===192,null,{polling:50})
  await click('[data-setting="gaze"]')
  await click('[data-setting="sound"]')
  await click('#options')
  const matrix=await page.evaluate(async ({moves,faces})=>{
    const $=s=>document.querySelector(s)
    const result={}
    const cvs=$('canvas')
    const atlas=document.createElement('canvas')
    atlas.width=8*152
    atlas.height=Math.ceil(Math.max(moves.length,faces.length)/8)*186
    const ctx=atlas.getContext('2d',{willReadFrequently:true})
    const check=document.createElement('canvas')
    check.width=96;check.height=108
    const tmp=check.getContext('2d',{willReadFrequently:true})
    function capture(i,label){
      tmp.clearRect(0,0,96,108)
      tmp.drawImage(cvs,0,0,96,108)
      const data=tmp.getImageData(0,0,96,108).data
      let count=0,edge=0,key=0
      for(let n=0;n<data.length;n+=4){
        if(data[n+3]<155)continue
        count++
        const x=(n/4)%96,y=Math.floor(n/384)
        if(x===0 || y===0 || x===95 || y===107)edge++
        key=(key*31+data[n]+data[n+1]*2+data[n+2]*7)|0
      }
      if(count<1100 || count>7800 || edge)throw Error(label+' size '+count+', edge '+edge)
      const xx=i%8*152,yy=Math.floor(i/8)*186
      ctx.fillStyle='#e3f1fc'
      ctx.fillRect(xx,yy,151,185)
      ctx.drawImage(cvs,xx+4,yy,144,162)
      ctx.textAlign='center'
      ctx.font='13px sans-serif'
      ctx.fillStyle='#163c5c'
      ctx.fillText(label,xx+76,yy+176)
      return key
    }
    for(const tab of ['moves','faces']){
      $('#stop').click()
      $('#'+tab).click()
      const keys=[]
      for(let i=0;i<(tab==='moves'?moves:faces).length;i++) {
        if(i%8===0) $('#groups').children[i/8].click()
        const button=$('#cards').children[i%8]
        const label=tab==='moves'?moves[i].label:faces[i]
        if(button.textContent!==label)throw Error('Wrong caption: '+label)
        await button.querySelector('img').decode()
        button.click()
        if(tab==='moves'){
          if($('#pet').dataset.action!==moves[i].id) throw Error('Wrong action: '+label)
          window.framesFor(moves[i].poster*moves[i].duration)
        } else {
          if($('#pet').dataset.face!==String(i)) throw Error('Wrong expression: '+label)
          window.framesFor(.3)
        }
        keys.push(capture(i,label))
      }
      result[tab]={unique:new Set(keys).size,atlas:atlas.toDataURL()}
    }
    return result
  },catalog)
  for(const [tab,result] of Object.entries(matrix)){
    writeFileSync('/tmp/dora-pet-'+tab+'.png',Buffer.from(result.atlas.split(',')[1],'base64'))
    assert.equal(result.unique,catalog[tab].length)
    console.log(tab,result.unique,'unique WebGL frames; clean edges')
  }
  await click('#natural')
  await click('#options')
  await click('[data-width="256"]')
  await click('#options')
  await click('#moves')
  await page.focus('#playback')
  await page.keyboard.press('Enter')
  assert.equal(await page.getAttribute('#playback','aria-expanded'),'true')
  assert.ok(await page.isVisible('#sequence'))
  await click('#sequence')
  const reports=await reportsDuring(.85)
  assert.ok(reports.progress>0 && reports.state===0,'playback updates only the playhead')
  assert.ok(await page.isVisible('#stop'))
  assert.match(await page.innerText('#status span'),/^0\.[89] \/ 2\.0 s$/)
  await snap('playback')
  await click('#pause')
  assert.equal((await pet()).paused,'true')
  await click('#playback')
  assert.ok(await page.isHidden('#pause'))
  assert.ok(await page.isVisible('#stop'))
  await click('#playback')
  assert.equal(await page.innerText('#status span'),'已暂停')
  await advance(5)
  assert.equal((await pet()).action,'Jump')
  await click('#pause')
  await advance(1.3)
  assert.equal((await pet()).action,'Angry')
  await click('#next')
  assert.equal((await pet()).action,catalog.moves[2].id)
  await click('#stop')
  await click('#playback')
  await advance(.5)
  await click('#sleep')
  await advance(.5)
  assert.equal((await pet()).mode,'sleep')
  await snap('sleep')
  const pos=await page.evaluate(()=>{
    const {x,y}=document.querySelector('canvas').getBoundingClientRect()
    return {x:x+128,y:y+128}
  })
  const tap=async (x,y,action)=>{
    await page.mouse.click(pos.x+x,pos.y+y)
    await page.waitForTimeout(310)
    assert.equal((await pet()).action,action)
    assert.ok(await page.isHidden('#stop'),'a touch reaction is automatic')
    await click('#stop')
    await advance(.45)
  }
  await tap(0,0,'Startle')
  await tap(0,-30,'Sneeze')
  await tap(0,65,'Cheer')
  await tap(0,95,'Laugh')
  await page.mouse.dblclick(pos.x,pos.y)
  assert.equal((await pet()).action,'Jump')
  await page.mouse.click(pos.x,pos.y,{button:'right'})
  assert.equal(await page.locator('#pocket').isVisible(),false)
  const centered=await page.locator('canvas').boundingBox()
  await page.mouse.click(centered.x+128,centered.y+128,{button:'right'})
  assert.equal(await page.locator('#pocket').isVisible(),true)
  await page.mouse.move(pos.x,pos.y)
  await page.mouse.down()
  await page.mouse.move(pos.x-22,pos.y-30,{steps:3})
  assert.equal((await pet()).mode,'drag')
  await page.mouse.up()
  assert.equal((await pet()).action,'Balance')
  assert.deepEqual(errors,[])
  console.log('Passed: real mouse input, bell, nose, belly, double-click, drag, context menu, pause, resume, sequence, sleep and wake')
} finally { await browser.close() }
