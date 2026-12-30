// Exercise the real settings panel with a controllable updater bridge. The
// separate macOS test covers native verification, replacement and relaunch.
import {browser,page,errors} from './view.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {translate} from '../src/i18n.js'
const {version}=JSON.parse(readFileSync('package.json'))
const waitFor=phase=>page.waitForSelector('#update-dialog[data-phase="'+phase+'"]')
const press=selector=>page.click(selector)
try {
  await page.setViewportSize({width:412,height:492})
  await page.addInitScript(()=>{
    if(location.pathname!=='/panel.html') {
      localStorage.setItem('dora-welcome','1')
      localStorage.setItem('dora-settings-v1',JSON.stringify({size:192,sensing:false}))
      return
    }
    window.isTauri=true
    const events={}
    window.calls=[]
    window.__TAURI_INTERNALS__={
      transformCallback:f=>f,
      invoke:async (command,args)=>{
        if(command==='plugin:event|listen') {events[args.event]=args.handler;return 1}
        if(command==='plugin:event|emit_to') {calls.push(args.payload);return}
        calls.push({command,args})
        if(command==='ready_update') return window.cached??null
        if(command==='set_auto_update') return
        if(['check_update','download_update','install_update'].includes(command))
          return new Promise((resolve,reject)=>{window.reply=resolve;window.fail=reject})
        if(command==='open_releases') throw 'open'
        throw Error(command)
      }
    }
    window.send=(type,payload)=>{events[type]({payload})}
    window.progress=(phase,received,total)=>events['update-progress']({payload:{phase,received,total}})
  })
  await page.goto('http://pet.test/panel.html')
  await page.waitForSelector('#options')
  assert.ok(await page.evaluate(()=>calls.some(c=>c.command==='set_auto_update' && c.args.enabled)))
  assert.equal(await page.isVisible('#update-dialog'),false)
  assert.equal(await page.locator('.has-update').count(),0)
  // Automatic results can only mark an update ready after the native cache
  // has been verified. Even a stray event must not trigger installation.
  await page.evaluate(()=>send('update-ready','2.0.0'))
  assert.equal(await page.locator('.has-update').count(),0)
  await page.evaluate(()=>{
    window.cached={version:'2.0.0',notes:'A new feature',ready:true}
    send('update-ready','2.0.0')
  })
  await page.waitForSelector('.has-update')
  assert.equal(await page.isVisible('#update-dialog'),false)
  assert.equal(await page.evaluate(()=>calls.some(c=>c.command==='install_update')),false)
  await press('#options')
  await press('#about')
  await press('#check-update')
  await waitFor('ready')
  await press('#update-later')
  assert.equal(await page.evaluate(()=>calls.some(c=>c.command==='install_update')),false)
  await press('#check-update')
  await press('#auto-check')
  assert.ok(await page.evaluate(()=>calls.some(c=>c.command==='set_auto_update' && !c.args.enabled)))
  await press('#update-later')
  await page.evaluate(()=>send('update-restart','1.9.0'))
  await waitFor('ready')
  assert.equal(await page.evaluate(()=>calls.some(c=>c.command==='install_update')),false)
  await press('#update-later')
  await page.evaluate(()=>send('update-restart','2.0.0'))
  await waitFor('installing')
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.command==='install_update').map(c=>c.args.version)),['2.0.0'])
  await page.evaluate(()=>fail('install'))
  await waitFor('error')
  await press('#update-action')
  await waitFor('installing')
  await page.evaluate(()=>reply())
  for(const lang of ['zh','en','ja','ko']) {
    await page.evaluate(code=>localStorage.setItem('dora-language',code),lang)
    await page.reload()
    await page.waitForSelector('#options')
    assert.ok(await page.evaluate(()=>calls.some(c=>c.command==='set_auto_update' && !c.args.enabled)))
    assert.equal(await page.evaluate(()=>calls.some(c=>c.command==='check_update')),false)
    await press('#options')
    if(lang==='zh') await page.screenshot({path:'/tmp/dora-update-settings.png'})
    await press('#about')
    assert.ok((await page.innerText('#check-update')).includes(version))
    await press('#check-update')
    await waitFor('checking')
    await page.evaluate(()=>reply(null))
    await waitFor('latest')
    assert.equal(await page.getAttribute('#auto-check','aria-checked'),'false')
    await page.keyboard.press('Escape')
    assert.ok(await page.isVisible('#settings'))
    await press('#check-update')
    await page.evaluate(()=>fail('network'))
    await waitFor('error')
    assert.equal(await page.innerText('#update-status'),translate(lang,'暂时无法连接 GitHub，请检查网络后重试。'))
    assert.equal(await page.locator('.has-update').count(),0)
    await press('#update-action')
    await page.evaluate(()=>fail('manifest'))
    await waitFor('error')
    await press('#releases')
    assert.ok(await page.isVisible('#releases-url'))
    await press('#update-action')
    await page.evaluate(()=>reply({version:'1.2.0',notes:'<img src=x>\n'+'Long notes '.repeat(100)}))
    await waitFor('available')
    assert.equal(await page.locator('#update-notes img').count(),0)
    assert.ok(await page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect()
      return rect('h1').height<=rect('header').height && rect('h1').right<=rect('#about').left &&
        rect('#about').right<=rect('#options').left && rect('#close').right<=rect('.sheet').right
    }),lang+' header overlap')
    assert.deepEqual(await page.evaluate(()=>['#update-dialog','.update-actions','header h1','#close','#check-update','#update-action'].flatMap(s=>{
      const el=document.querySelector(s),r=el.getBoundingClientRect()
      return el.scrollWidth<=el.clientWidth+1 && r.bottom<=492 && r.left>=0 && r.right<=412 ? [] : [[s,el.scrollWidth,el.clientWidth,r.bottom,r.left,r.right]]
    })),[],lang+' overflow')
    await press('#update-action')
    await waitFor('downloading')
    await page.evaluate(()=>progress('downloading',100,null))
    assert.equal(await page.getAttribute('progress','value'),null)
    await page.evaluate(()=>progress('downloading',128,256))
    assert.equal(await page.innerText('#update-progress span'),'50%')
    await page.keyboard.press('Escape')
    assert.ok(await page.isVisible('#update-dialog'))
    await page.evaluate(()=>fail('download'))
    await waitFor('error')
    assert.equal(await page.innerText('#update-status'),translate(lang,'下载失败，请检查网络后重试。'))
    assert.equal(await page.locator('.has-update').count(),0)
    await press('#update-action')
    await page.evaluate(()=>reply({version:'1.2.0',notes:'Retry with invalid signature'}))
    await waitFor('available')
    await press('#update-action')
    await page.evaluate(()=>progress('verifying',0,null))
    await waitFor('verifying')
    await page.evaluate(()=>fail('signature'))
    await waitFor('error')
    assert.ok(await page.isVisible('#update-action'))
    await press('#update-action')
    await page.evaluate(()=>reply({version:'1.2.1',notes:'Release notes. '.repeat(150)}))
    await waitFor('available')
    if(lang==='zh') {
      await page.evaluate(()=>document.querySelector('#update-notes').textContent='修复计时提醒，改进设置页。')
      await page.screenshot({path:'/tmp/dora-update-offer.png'})
    }
    await press('#update-action')
    await waitFor('downloading')
    assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.command==='download_update').map(c=>c.args.version)),['1.2.0','1.2.0','1.2.1'])
    await page.evaluate(()=>{progress('verifying',0,null);reply()})
    await waitFor('ready')
    assert.ok(await page.isVisible('#update-detail'))
    assert.equal(await page.evaluate(()=>calls.some(c=>c.command==='install_update')),false)
    assert.deepEqual(await page.evaluate(()=>['#update-dialog','.update-actions','#check-update','#update-action','#update-later'].flatMap(s=>{
      const el=document.querySelector(s),r=el.getBoundingClientRect()
      return el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1 && r.bottom<=492 && r.left>=0 && r.right<=412 ? [] : [[s,el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight]]
    })),[],lang+' ready overflow')
    if(lang==='zh') {
      await page.evaluate(()=>document.querySelector('#update-notes').textContent='修复计时提醒，改进设置页。')
      await page.screenshot({path:'/tmp/dora-update-restart.png'})
    }
    await press('#update-later')
    assert.equal(await page.isVisible('#update-dialog'),false)
    assert.equal(await page.locator('.has-update').count(),1)
    await press('#check-update')
    await waitFor('ready')
    await press('#update-action')
    await waitFor('installing')
    assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.command==='install_update').map(c=>c.args.version)),['1.2.1'])
    await page.evaluate(()=>reply())
    console.log(lang,'update dialog OK')
  }
  // Exercise the real pet view at the smallest supported size.
  await page.setViewportSize({width:828,height:570})
  for(const lang of ['zh','en','ja','ko']) {
    await page.evaluate(code=>localStorage.setItem('dora-language',code),lang)
    await page.goto('http://pet.test/')
    await page.waitForSelector('#pet[data-ready=true]')
    const notice=()=>page.evaluate(()=>window.dispatchEvent(new CustomEvent('update-ready',{detail:'1.2.1'})))
    if(lang==='zh'){
      await press('#clock')
      await press('#pomodoro')
      await press('#begin')
      await notice()
      assert.equal(await page.isVisible('#update-notice'),false)
      await press('#secondary-time')
      await page.waitForSelector('#alarm')
      assert.equal(await page.isVisible('#update-notice'),false)
      await press('#confirm-time')
      await press('#cancel-time')
      await page.waitForSelector('#update-notice')
    } else await notice()
    await page.waitForSelector('#update-notice')
    assert.ok(await page.evaluate(()=>{
      const pet=document.querySelector('#pet').getBoundingClientRect()
      const r=document.querySelector('#update-notice').getBoundingClientRect()
      return r.top>=pet.top && r.bottom<=pet.bottom && r.left>=pet.left && r.right<=pet.right &&
        [...document.querySelectorAll('#update-notice button,#update-notice strong')].every(b=>b.scrollWidth<=b.clientWidth+1)
    }),lang+' pet prompt overflow')
    if(lang==='zh') await page.locator('#pet').screenshot({path:'/tmp/dora-update-pet.png'})
    await press('#notice-later')
    assert.equal(await page.isVisible('#update-notice'),false)
    await notice()
    await page.evaluate(()=>window.addEventListener('update-restart',event=>window.confirmed=event.detail))
    await press('#notice-restart')
    assert.equal(await page.evaluate(()=>window.confirmed),'1.2.1')
    console.log(lang,'pet restart prompt OK')
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
