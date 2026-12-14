import { strict as assert } from 'node:assert'
import { browser,page,open,snap,errors } from './view.mjs'
try {
  await page.setViewportSize({width:1380,height:1000})
  await page.addInitScript(()=>{
    localStorage.setItem('dora-welcome','1')
    const queue=[]
    let time=5000
    window.requestAnimationFrame=callback=>queue.push(callback)
    window.stepFrames=(n)=>{
      for(let i=0;i<n;i++) {
        time+=120
        for(const f of queue.splice(0)) f(time)
      }
    }
  })
  await open()
  const click=s=>page.evaluate(s=>document.querySelector(s).click(),s)
  const frames=n=>page.evaluate(n=>window.stepFrames(n),n)
  const check=async width=>{
    await page.waitForFunction(w=>document.querySelector('canvas').width===Math.floor(w*devicePixelRatio),width,{polling:100})
    const box=await page.locator('#pet').boundingBox()
    assert.equal(box.width,width)
    assert.equal(box.height,width*1.125)
    console.log('Window',width,box.height)
  }
  await frames(1)
  await click('#options')
  for(const w of [192,256,320,640]){
    await click('[data-width="'+w+'"]')
    await check(w)
  }
  await frames(8)
  await snap('xl-options')
  await page.evaluate(()=>{
    const slider=document.querySelector('#zoom')
    slider.value='864'
    for(const name of ['input','change']) slider.dispatchEvent(new Event(name))
  })
  await check(864)
  await click('[data-width="256"]')
  await check(256)
  await click('[data-width="640"]')
  await check(864)
  await click('#options')
  await click('#cards button')
  await frames(8)
  await snap('xl-jump')
  const count=await page.evaluate(()=>{
    const canvas=document.querySelector('canvas')
    const ctx=canvas.getContext('webgl2')
    const pixels=new Uint8Array(canvas.width*canvas.height*4)
    ctx.readPixels(0,0,canvas.width,canvas.height,ctx.RGBA,ctx.UNSIGNED_BYTE,pixels)
    let min=canvas.height,max=0
    for(let i=3;i<pixels.length;i+=4) if(pixels[i]>150){
      const y=Math.floor(i/4/canvas.width)
      min=Math.min(min,y)
      max=Math.max(max,y)
    }
    return {top:canvas.height-max-1,bottom:min,model:max-min,scale:devicePixelRatio}
  })
  console.log('Jump apex in pixels',count)
  assert(count.top>0 && count.bottom>0 && count.model/count.scale>650)
  assert.deepEqual(errors,[])
} finally { await browser.close() }
