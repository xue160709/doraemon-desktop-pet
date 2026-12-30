// Real built views with a scripted Tauri bridge. See activity-native.rs for the
// complementary WKWebView + filesystem integration check.
import assert from 'node:assert/strict'
import {browser,page,errors,open} from '../test/view.mjs'
import {sources} from '../src/activity.js'
try {
  await page.addInitScript(()=>{
    window.isTauri=true
    const events={}
    window.calls=[]
    window.send=(name,payload)=>{for(const cb of events[name]??[]) cb({payload})}
    window.sample={status:{},events:[]}
    localStorage.setItem('dora-welcome','1')
    localStorage.setItem('dora-settings-v1',JSON.stringify({size:192,sensing:false,sound:false,alarmSound:false}))
    window.__TAURI_INTERNALS__={
      transformCallback:cb=>cb,
      invoke:async(command,args)=>{
        if(command==='plugin:event|listen'){(events[args.event]??=[]).push(args.handler);return 1}
        if(command==='pointer')return {x:-1,y:-1}
        if(command==='plugin:event|emit_to'){calls.push({event:args.event,payload:args.payload});return}
        calls.push({command,args})
        if(command==='music_levels')return args.player?[3000,1200,700]:null
        if(command==='read_activity'){
          const result=structuredClone(sample);sample.events=[]
          return result
        }
        if(command==='activity_hooks')return [args.enabled??false,args.source==='codex'?'~/.codex/hooks.json':'~/.claude/settings.json']
        if(command==='login_item')return 'off'
        if(command==='resize_pet')return {limit:960,width:args.display,offset:{x:0,y:0}}
        if(command==='open_activity')throw 'unavailable'
        if(command==='ready_update')return null
      }
    }
  })
  const click=sel=>page.locator(sel).click()
  const send=(name,payload)=>page.evaluate(([n,p])=>send(n,p),[name,payload])
  const on=(sel,shown=true)=>page.waitForSelector(sel,{state:shown?'visible':'hidden',timeout:8000})
  const checkWidth=async selector=>assert.deepEqual(await page.locator(selector).evaluate(el=>[el,...el.querySelectorAll('button,strong,p,small,b')].filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+2).map(e=>e.textContent)),[])
  const now=Date.now()
  const state={mode:'idle',index:0,face:-1,sensing:true,world:null,activity:{active:sources,status:{codex:'ready',claude:'ready',antigravity:'ready',deepseek:'ready',wechat:'permission',feishu:'offline',music:'ready'},items:[
    ...['codex','claude','deepseek','antigravity','codex'].map((source,i)=>({source,key:'key'+i,kind:['question','question','approval','working','finished'][i],session:'b2816'+i,at:now})),
    {kind:'unread',count:13,source:'wechat',session:'',key:'wechat',at:now},
    {kind:'unread',count:-1,source:'feishu',session:'',key:'feishu',at:now},
    {kind:'playing',player:'NetEase',source:'music',key:'music',at:now}
  ]}}
  await page.setViewportSize({width:412,height:492})
  await page.goto('/panel.html')
  for(const lang of ['zh','en','ja','ko']){
    await page.evaluate(lang=>localStorage.setItem('dora-language',lang),lang)
    await page.reload()
    await on('#options')
    await send('pet-state',state)
    await click('#options');await click('#system-link');await click('#activity-link')
    await on('#activity-list')
    assert.equal(await page.locator('.activity-item').count(),8)
    assert.equal(await page.locator('.question-excerpt').count(),0)
    await checkWidth('#activity-list')
    if(lang==='zh') await page.screenshot({path:'/tmp/dora-activity-feed.png'})
    const withPreviews=structuredClone(state)
    withPreviews.activity.previews=true
    withPreviews.activity.items[0].excerpt='这次发布也需要准备 Windows 安装包吗？'
    withPreviews.activity.items[1].excerpt='你希望把提醒放在桌宠旁边，还是屏幕右上角？'
    await send('pet-state',withPreviews)
    await checkWidth('#activity-list')
    assert.equal(await page.locator('.question-excerpt').count(),2)
    if(lang==='zh') await page.screenshot({path:'/tmp/dora-activity-excerpts.png'})
    withPreviews.activity.items[0].excerpt='<img src=x onerror=alert(1)>'
    await send('pet-state',withPreviews)
    assert.equal(await page.locator('.question-excerpt img').count(),0)
    await send('pet-state',state)
    assert.equal(await page.locator('.question-excerpt').count(),0)
    await click('.activity-item:first-child button:first-of-type')
    await on('#activity-error')
    await click('.activity-item:first-child .clear-event')
    assert.ok(await page.evaluate(()=>calls.some(c=>c.payload?.type==='clearActivity' && c.payload.value==='key0')))
    await click('#sources-tab')
    await on('#grant-access')
    await checkWidth('#activity-sources')
    await click('#music-mouth button')
    assert.ok(await page.evaluate(()=>calls.some(c=>c.payload?.type==='set' && c.payload.value.musicMouth)))
    if(lang==='zh')await page.screenshot({path:'/tmp/dora-activity-sources.png'})
    await click('#sample-ask')
    await click('#sample-approve')
    assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.payload?.type==='previewSound').slice(-2).map(c=>c.payload.value)),['aiask','aiapprove'])
    await click('#question-previews button')
    assert.ok(await page.evaluate(()=>calls.some(c=>c.payload?.type==='questionPreviews' && c.payload.value===true)))
    await click('[data-source=codex] .hook')
    await on('#hook-dialog')
    await checkWidth('#hook-dialog')
    assert.match(await page.innerText('#hook-dialog'),/\.codex\/hooks.json/)
    await page.keyboard.press('Escape')
    assert.ok(!await page.evaluate(()=>calls.some(c=>c.command==='activity_hooks' && c.args.enabled===true)))
    await click('[data-source=claude] .hook')
    await click('#hook-confirm')
    assert.ok(await page.evaluate(()=>calls.some(c=>c.command==='activity_hooks' && c.args.enabled===true && c.args.source==='claude')))
    await click('[data-source=wechat] [role=switch]')
    assert.ok(await page.evaluate(()=>calls.some(c=>c.payload?.type==='source' && c.payload.value==='wechat')))
    await page.keyboard.press('Escape')
    await on('#system-page')
  }
  await page.setViewportSize({width:192,height:216})
  await page.evaluate(()=>localStorage.setItem('dora-language','zh'))
  // Loading the model uses the shared startup budget. Keep the shorter
  // deadline above for changes to the activity feed itself.
  await open()
  assert.equal(await page.evaluate(()=>calls.some(c=>c.command==='read_activity')),false)
  const cmd=(type,value)=>send('pet-command',{type,value})
  const emit=(events,extra={})=>page.evaluate(({events,extra})=>{
    window.sample={status:{codex:'ready',claude:'ready',wechat:'ready',music:'ready'},
      events:events.map(([kind,session='one',source='codex'])=>({kind,session,source,request:'a',at:Date.now()})),...extra}
  },{events,extra})
  await cmd('set',{aiSound:true})
  const chimes=()=>page.evaluate(()=>calls.filter(c=>c.command==='play_sound' && c.args.name?.startsWith('ai')).map(c=>[c.args.name,c.args.action]))
  await emit([['question'],['question','two']])
  await cmd('source','codex')
  await on('#activity-notice')
  assert.match(await page.innerText('#activity-view'),/2/)
  await checkWidth('#activity-notice')
  await page.screenshot({path:'/tmp/dora-activity-question.png'})
  await page.mouse.move(1,1)
  await page.waitForSelector('#activity-notice[data-compact=true]',{timeout:12500})
  await on('#activity-view',false)
  await on('#activity-notice strong')
  await page.locator('#activity-notice strong').focus()
  await on('#activity-view')
  await click('#activity-view')
  assert.ok(await page.evaluate(()=>calls.some(c=>c.event==='show-activity')))
  await click('#activity-later')
  assert.match(await page.innerText('#activity-view'),/去回答/)
  await page.screenshot({path:'/tmp/dora-activity-answer.png'})
  await click('#activity-view')
  assert.ok(await page.evaluate(()=>calls.some(c=>c.command==='open_activity' && c.args.session==='two')))
  await click('#activity-later')
  await on('#activity-notice',false)
  await emit([['resultReady'],['resultReady','two'],['approval','three']])
  await on('#activity-notice[data-kind=approval]')
  assert.deepEqual(await chimes(),[['aiask',false],['aiapprove',false]])
  await cmd('sleep')
  await on('#activity-notice',false)
  await cmd('sleep')
  await on('#activity-notice')
  await cmd('timer',{op:'start',options:{type:'pomodoro'}})
  await on('#activity-notice',false)
  await cmd('timer',{op:'cancel'})
  await on('#activity-notice')
  assert.equal((await chimes()).length,2)
  await cmd('set',{aiSound:false})
  await emit([['resolved','three']])
  await on('#activity-notice',false)
  await cmd('source','wechat')
  await emit([],{badges:{wechat:3}})
  await on('#activity-notice[data-kind=unread]')
  assert.match(await page.innerText('#activity-notice'),/微信.*3/)
  await on('#wechat-unread[aria-label="微信 · 未读 3"]')
  await click('#activity-later')
  await on('#activity-notice',false)
  await on('#wechat-unread')
  await click('#wechat-unread')
  assert.ok(await page.evaluate(()=>calls.some(c=>c.command==='open_activity' && c.args.source==='wechat')))
  await cmd('source','music')
  await emit([],{player:'NetEase',badges:{wechat:2}})
  await on('#pet[data-action=Sing]')
  await on('#now-playing[aria-label*="网易云音乐"]')
  assert.equal(await page.evaluate(()=>calls.some(c=>c.command==='music_levels')),false)
  await cmd('set',{musicMouth:true})
  await page.waitForFunction(()=>calls.filter(c=>c.command==='music_levels' && c.args.player==='NetEase').length>=3)
  await page.waitForTimeout(2100)
  await on('#wechat-unread[aria-label="微信 · 未读 2"]')
  await page.screenshot({path:'/tmp/dora-wechat-music.png'})
  await emit([['finished','background']],{player:'NetEase'})
  await on('#activity-notice[data-kind=finished]')
  await on('#pet[data-action=Sing]')
  await on('#wechat-unread[aria-label="微信 · 未读 2"]')
  await on('#now-playing')
  await page.screenshot({path:'/tmp/dora-wechat-codex.png'})
  // At large desktop sizes keep the controls centred around the character.
  await page.setViewportSize({width:832,height:936})
  const [badge,music,notice]=await Promise.all(['#wechat-unread','#now-playing','#activity-notice'].map(s=>page.locator(s).boundingBox()))
  assert.ok(badge.x>160 && music.x+music.width<672 && badge.y>180)
  assert.ok(notice.width<=280 && Math.abs(notice.x+notice.width/2-416)<1)
  await page.screenshot({path:'/tmp/dora-activity-large.png'})
  await page.setViewportSize({width:192,height:216})
  // Cross the old eight-second cutoff while the completion bubble is up.
  await page.waitForTimeout(6400)
  assert.equal(await page.getAttribute('#pet','data-action'),'Sing')
  await on('#activity-notice',false)
  await on('#wechat-unread')
  await emit([],{player:'NetEase',badges:{wechat:0}})
  await on('#wechat-unread',false)
  await cmd('source','wechat')
  await page.screenshot({path:'/tmp/dora-activity-sing.png'})
  await emit([],{player:null})
  await on('#now-playing',false)
  await on('#pet[data-mode=idle]')
  await page.waitForFunction(()=>calls.filter(c=>c.command==='music_levels').at(-1)?.args.player==='')
  await emit([],{player:'NetEase'})
  await on('#pet[data-action=Sing]')
  await on('#now-playing')
  await emit([['question','sing-test']],{player:'NetEase'})
  await on('#activity-notice[data-kind=question]')
  await on('#pet[data-action=Sing]',false)
  await emit([['resolved','sing-test']],{player:'NetEase'})
  await on('#activity-notice',false)
  await on('#pet[data-action=Sing]')
  await cmd('stop')
  await page.waitForTimeout(2100)
  assert.notEqual(await page.getAttribute('#pet','data-action'),'Sing')
  await cmd('set',{autonomous:false})
  await cmd('set',{autonomous:true})
  await on('#pet[data-action=Sing]')
  await cmd('set',{autonomous:false,effects:false})
  await on('#now-playing.still')
  await emit([['question','music-test']],{player:'NetEase'})
  await on('#activity-notice[data-kind=question]')
  assert.equal((await chimes()).length,2)
  await on('#now-playing')
  await cmd('sleep')
  await on('#now-playing',false)
  await cmd('sleep')
  await on('#now-playing')
  await emit([['resolved','music-test']],{player:null})
  await on('#now-playing',false)
  await emit([],{player:'NetEase'})
  await on('#now-playing')
  await cmd('source','music');await cmd('source','codex')
  await on('#now-playing',false)
  assert.equal(await page.evaluate(()=>localStorage.getItem('dora-sources-v1')),'[]')
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('dora-settings-v1')).musicMouth),false)
  assert.deepEqual(errors,[])
  console.log('App activity views OK · 4 locales · 192px · inputs, alerts, focus, music, revocation')
} finally {await browser.close()}
