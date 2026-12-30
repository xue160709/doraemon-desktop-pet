import {local,session} from './storage.js'
import {updatePanel} from './update-panel.js'
import {formatTime,remaining} from './timers.js'
import {clockPanel} from './clock-panel.js'
import {storyPanel} from './story-panel.js'
import {activityPanel} from './activity-panel.js'
import {waiting} from './activity.js'
import {systemPanel} from './system-panel.js'
import { dispatch, native, desktop, on, observeHand, pocket } from './bridge.js'
import { defaults, widths } from './behavior.js'
import {feelings} from './feelings.js'
import {lang,t} from './locale.js'
import {catalogs,languages,preference} from './i18n.js'
const original=__CATALOG__
const [labels,faces,motionGroups,expressionGroups]=catalogs[lang]?.map(group=>group.split('|')) ??
  [null,original.faces,original.motionGroups,original.expressionGroups]
const moves=original.moves.map((move,i)=>({...move,label:labels?.[i]??move.label}))
const sceneNames={...Object.fromEntries(feelings.map(({id,label})=>[id,t(label)])),
  NuzzleL:t('蹭蹭手'),NuzzleR:t('蹭蹭手'),QuietCompany:t('安静陪伴'),
  MakePeace:t('和好啦'),PointClue:t('找线索'),InviteSoft:t('招招手'),Recognize:t('认出你'),
  ReceiveGift:t('接过点心'),Sing:t('拿麦唱歌'),TapWait:t('等你接拍'),PatWait:t('等你摸头'),SulkPeek:t('悄悄回头'),
  HandRetry:t('伸出右手'),HandRetryL:t('伸出左手'),
  SnackTake:t('掏出点心'),SnackSplit:t('分成两半'),SnackTaste:t('尝一小口'),SnackOffer:t('递给你'),
  SnackGive:t('分给你啦'),SnackRetract:t('轻轻收回'),SnackStow:t('包好留着'),SnackOpen:t('拆开纸包'),
  PaperBlank:t('空包装纸'),PaperFold:t('折好纸'),PaperOpen:t('有圆印的空纸'),PaperSketch:t('画两块点心'),
  PaperKeep:t('收好画纸'),PaperMap:t('摊开地图'),SnackFinish:t('吃掉最后一口'),Typing:t('认真打电脑')}
const takes=new Map([...original.scenes,...original.affect].map(row=>[row.id,{...row,label:sceneNames[row.id]??row.label}]))
const repository='https://github.com/xue160709/doraemon-desktop-pet'
const paths={
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M8 22h8',
  clock:'M21 13a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 8v5l3 2M3 5l3-3m12 0 3 3',
  external:'M14 4h6v6M20 4 10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  close:'M6 6l12 12M6 18 18 6',
  back:'m14 6-6 6 6 6',
  settings:'M10 3h4l.7 2.3 2.2 1.2 2.3-.6 2 3.5-1.7 1.7v2.1l1.7 1.7-2 3.4-2.3-.6-2.2 1.2-.7 2.2h-4l-.7-2.2-2.2-1.2-2.3.6-2-3.4 1.7-1.7v-2.1L2.8 9.4l2-3.5 2.3.6 2.2-1.2ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  shuffle:'M3 6h2c5 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4.5-3m5-6Q16 6 18 6h3m-3-3 3 3-3 3',
  expand:'m6 9 6 6 6-6',
  play:'M7 4 20 12 7 20Z',
  pause:'M7 5h3v14H7ZM15 5h3v14h-3Z',
  next:'M5 5 16 12 5 19ZM19 5v14',
  sleep:'M20 14.2A8.6 8.6 0 0 1 9.8 4a8.5 8.5 0 1 0 10.2 10.2ZM17 3v6m-3-3h6',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  stop:'M6 6h12v12H6Z',
  sequence:'M3 6h11M3 12h9M3 18h7M16 11l6 4-6 4Z',
  reset:'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  power:'M12 3v9M7 6a8 8 0 1 0 10 0',
  home:'M4 11 12 4l8 7v9h-6v-6h-4v6H4Z',
  check:'M5 12l4 4 10-10'
}
const icon=name=>`<svg data-icon="${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`
const button=(id,label,name,text='')=>`<button id="${id}" title="${label}" aria-label="${label}">${icon(name)}${text}</button>`
const root=document.createElement('section')
root.id='pocket'
root.setAttribute('aria-label',t('哆啦 A 梦'))
root.innerHTML=`
  <div class="sheet">
    <header>
      <img src="portrait.png" alt="">
      <h1>${t('哆啦 A 梦')}</h1>
      <button id="mouse-play" hidden title="${t('鼠标玩法 · 开启 / 退出')}" aria-label="${t('鼠标玩法')}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 3 20 13 13 14 10 21Z"/></svg></button>
      <button id="about" aria-haspopup="dialog" hidden>${t('关于与更新')}</button>
      <button id="clock" title="${t('计时')}" aria-label="${t('计时')}">${icon('clock')}<span></span></button>
      ${button('options',t('桌宠设置'),'settings')}
      ${button('close',t('收起面板'),'close')}
    </header>
    <dialog id="hand-tools" aria-labelledby="hand-title">
      <div><h2 id="hand-title">${t('试试圆手道具')}</h2>${button('hand-close',t('收起面板'),'close')}</div>
      <p>${t('点选道具，鼠标会变身两秒。')}</p>
      <section>${['竹蜻蜓','放大镜','铅笔','禁止牌','放大灯','缩小灯','吸盘','铜锣烧','悬停'].map((name,i)=>`<button data-hand="${i+7}">${t(name)}</button>`).join('')}</section>
      <p>${t('回到桌宠身边，试试摸头、戳鼻子、击掌和掏口袋。')}</p>
    </dialog>
    <div id="library">
      <nav>
        <button id="moves">${t('动作')} <small>${moves.length}</small></button>
        <button id="faces">${t('表情')} <small>${faces.length}</small></button>
        <div class="grow"></div>
        ${button('sing',t('拿麦唱歌'),'mic',t('唱歌'))}
        ${button('random',t('随机动作'),'shuffle',t('随机'))}
        ${button('natural',t('跟随动作表情'),'reset',t('跟随动作'))}
      </nav>
      <div id="groups" role="group" aria-label="${t('选择分类')}"></div>
      <div id="cards"></div>
    </div>
    <div id="clock-page" hidden></div>
    <div id="activity-page" hidden></div>
    <div id="system-page" hidden></div>
    <div id="story-page" hidden></div>
    <div id="settings" hidden>
      <label class="setting"><strong>${t('语言')}</strong>
        <select id="language">${Object.entries({auto:t('跟随系统'),...languages}).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select>
      </label>
      <div class="setting"><strong>${t('桌宠大小')}</strong><div id="sizes">${widths.map((w,i)=>`<button data-width="${w}">${[t('小'),t('中'),t('大'),t('超大')][i]}</button>`).join('')}</div></div>
      <div id="xl" hidden>
        <label for="zoom">${t('相对大档')}</label>
        <input id="zoom" type="range" min="480" max="960" step="16" value="640">
        <output for="zoom"></output>
      </div>
      <div class="toggle-grid">
        ${[['autonomous',t('自由活动'),t('空闲时偶尔做个小动作')],['gaze',t('视线跟随'),t('看向鼠标所在的方向')],['sound',t('互动声音'),t('触碰和手动播放动作时发声')],['effects',t('互动特效'),t('显示爱心、音符和星光')]].map(([k,label,d])=>`
        <label class="toggle-card" title="${d}"><strong>${label}</strong>
          <button data-setting="${k}" role="switch" aria-label="${label}" aria-describedby="help-${k}"></button>
          <span hidden id="help-${k}">${d}</span></label>`).join('')}
      </div>
      <div class="more-settings">
        <button id="system-link">${t('开机自启与电脑状态')} <span>›</span></button>
        <button id="story-link">${t('小剧场')} <span>›</span></button>
      </div>
      <dialog id="about-dialog" aria-labelledby="about-title">
        <div class="update-heading">
          <img src="portrait.png" alt="">
          <h2 id="about-title">${t('哆啦 A 梦')}</h2>
          <button id="about-close" aria-label="${t('关闭')}">${icon('close')}</button>
        </div>
        <button id="check-update" aria-haspopup="dialog"></button>
        <div class="notice">
          <strong>${t('完全免费')}</strong>
          <a id="repository" href="${repository}" title="${repository}" target="_blank" rel="noopener noreferrer">${t('GitHub 源码')}${icon('external')}</a>
          <button id="disclaimer" aria-haspopup="dialog">${t('免责声明')} ›</button>
        </div>
      </dialog>
      <dialog id="repository-error" aria-labelledby="repository-message">
        <form method="dialog">
          <label id="repository-message" for="repository-url">${t('无法打开浏览器，请复制链接')}</label>
          <input id="repository-url" value="${repository}" readonly>
          <button>${t('知道了')}</button>
        </form>
      </dialog>
      <dialog id="terms" aria-labelledby="terms-title">
        <h2 id="terms-title">${t('免责声明')}</h2>
        <strong>${t('完全免费')}</strong>
        <p>${t('下载、安装和使用均免费。所有动作、表情和功能都无需付费，无内购、无订阅。')}</p>
        <p>${t('这是非官方的爱好者作品，与哆啦 A 梦的权利人无关联，未经其背书。角色形象和商标归各自权利人所有。')}</p>
        <p>${t('原创代码采用 MIT 许可，按现状提供，不作任何担保。')}</p>
        <button id="acknowledge">${t('知道了')}</button>
      </dialog>
      <div class="system">
        ${button('home',t('回到右下角'),'home',t('回到右下角'))}
        ${button('quit',t('退出桌宠'),'power',t('退出桌宠'))}
      </div>
    </div>
    <footer>
      <div class="now">
        <button id="playback" aria-expanded="false" aria-controls="controls">${icon('expand')}${t('播放控制')}</button>
        ${button('stop',t('停止动作'),'stop',t('停止'))}
        <div class="grow"></div>
        ${button('sleep',t('睡一会儿'),'sleep',t('睡一会儿'))}
      </div>
      <div id="controls" hidden>
        <div class="track"><div></div></div>
        <div class="transport">
          ${button('pause',t('播放'),'play')}
          ${button('next',t('下一个动作'),'next')}
          <div id="status"><i></i><strong></strong><span></span></div>
          ${button('sequence',t('从头连播全部动作'),'sequence',t('连播全部'))}
        </div>
      </div>
    </footer>
  </div>`
document.body.append(root)
const $=s=>root.querySelector(s)
const clockBtn=$('#clock'), clockSpan=$('#clock span'), cardsEl=$('#cards'), sizesEl=$('#sizes')
const xlEl=$('#xl'), xlOut=$('#xl output'), settingsEl=$('#settings')
const statusStrong=$('#status strong'), statusSpan=$('#status span'), trackBar=$('.track div')
const playback=$('#playback'), controls=$('#controls')
const pauseBtn=$('#pause'), sleepBtn=$('#sleep'), optionsBtn=$('#options')
const stopBtn=$('#stop'), seqBtn=$('#sequence'), natBtn=$('#natural')
const screenEls=Object.fromEntries(['library','settings','clock-page','system-page','activity-page','story-page'].map(id=>[id,$('#'+id)]))
const footerEl=$('footer'), headingEl=$('h1'), aboutBtn=$('#about')
const clock=clockPanel(screenEls['clock-page']), system=systemPanel(screenEls['system-page'])
const activity=activityPanel(screenEls['activity-page'])
const story=storyPanel(screenEls['story-page'])
const settingButtons=[...root.querySelectorAll('[data-setting]')]
updatePanel(root,repository)
let tab='moves', screen='library'
function clockTick() {
  if(root.hidden) return
  const timer=state.timer
  const text=timer ? timer.status==='due'?t('到点了'):formatTime(remaining(timer,Date.now())):''
  if(clockSpan.textContent!==text) clockSpan.textContent=text
  clock.draw()
}

let adjusting=false
const zoom=$('#zoom')
function showScale(width) {
  const label=(width/320).toFixed(2).replace(/0$/,'')+t(' 倍')
  xlOut.textContent=label
  zoom.setAttribute('aria-valuetext',label)
}
zoom.oninput=()=>{adjusting=true;showScale(+zoom.value)}
zoom.onchange=()=>{
  adjusting=false
  dispatch('set',{xlWidth:+zoom.value})
}
zoom.onblur=()=>{ adjusting=false }
const page={moves:0,faces:0}
let state={...defaults, index:16,mode:'loading',face:-1,elapsed:0}
const tabButtons=[$('#moves'),$('#faces')]

function rebuild() {
  const isMove=tab==='moves'
  const groups=isMove ? motionGroups : expressionGroups
  const entries=isMove ? moves.map(m=>m.label) : faces
  tabButtons.forEach(b=>b.setAttribute('aria-pressed',b.id===tab))
  $('#sing').hidden=$('#random').hidden=!isMove
  natBtn.hidden=isMove
  $('#groups').replaceChildren(...groups.map((label,i)=>{
    const b=document.createElement('button')
    b.textContent=label
    b.setAttribute('aria-pressed',page[tab]===i)
    b.onclick=()=>{page[tab]=i; rebuild(); $('#groups').children[i].focus({preventScroll:true})}
    return b
  }))
  const offset=page[tab]*8
  cardsEl.replaceChildren(...entries.slice(offset,offset+8).map((label,i)=>{
    const n=offset+i
    const b=document.createElement('button')
    b.dataset.index=n
    b.title=isMove ? label+' · '+moves[n].duration+t(' 秒') : label+t(' · 再点一次取消')
    b.innerHTML=`<img alt="" draggable="false" src="thumbs/${isMove?'motions':'faces'}-${n}.png"><span>${label}</span>${icon('check')}`
    b.onclick=()=>dispatch(isMove?'play':'face',n)
    return b
  }))
  paint()
}
function setButton(b,label,name,showText=false) {
  if(b.title===label) return
  b.title=label
  b.setAttribute('aria-label',label)
  b.innerHTML=icon(name)+(showText?label:'')
}
function setAttr(el,name,value) {
  if(el.getAttribute(name)!==String(value)) el.setAttribute(name,value)
}
function setText(el,value) {
  if(el.textContent!==value) el.textContent=value
}
const modeLabels={idle:t('陪着你'),sleep:t('睡着了'),drag:t('被抱起来了'),loading:t('正在准备…')}
function paintProgress(current) {
  const playing=state.mode==='playing'
  setText(statusSpan,playing ? (state.paused?t('已暂停'):state.elapsed.toFixed(1)+' / '+current.duration.toFixed(1)+' s') :
    (state.face>=0 && state.mode!=='sleep' ? faces[state.face] : ''))
  trackBar.style.transform='scaleX('+(playing?Math.min(1,state.elapsed/current.duration):0)+')'
}
function paint() {
  const playing=state.mode==='playing', sleep=state.mode==='sleep', paused=state.paused
  const current=takes.get(state.scene)??moves[state.index]
  if(screen==='clock-page') clock.paint(state)
  else if(screen==='story-page') story.paint(state)
  else if(screen==='system-page') {
    system.paint(state)
    setText($('#activity-link b'),state.activity?.items.filter(waiting).length||'')
  } else if(screen==='activity-page') activity.paint(state)
  clockBtn.classList.toggle('active',!!state.timer)
  if(screen==='library') clockTick()
  if(root.dataset.mode!==state.mode) root.dataset.mode=state.mode
  const playId=playing ? current.id : ''
  if(root.dataset.playing!==playId) root.dataset.playing=playId
  if(screen==='library') {
    for(const b of cardsEl.children) {
      const selected=tab==='moves' ? playing && !state.scene && +b.dataset.index===state.index : +b.dataset.index===state.face
      setAttr(b,'aria-pressed',selected)
    }
    const canStop=playing && (!!state.manual || state.scene==='Sing')
    if(stopBtn.hidden===canStop) stopBtn.hidden=!canStop
    if(!controls.hidden) {
      setText(statusStrong,playing ? current.label : modeLabels[state.mode])
      paintProgress(current)
      setAttr(seqBtn,'aria-pressed',state.sequence===true)
      setButton(seqBtn,state.sequence?t('取消连播'):t('连播全部'),'sequence',true)
      setButton(pauseBtn,playing && !paused?t('暂停'):sleep?t('叫醒'):t('播放'),playing && !paused?'pause':'play')
    }
    setAttr(natBtn,'aria-pressed',state.face===-1)
    if(natBtn.disabled!==(state.face===-1)) natBtn.disabled=state.face===-1
    setButton(sleepBtn,sleep?t('叫醒它'):t('睡一会儿'),sleep?'sun':'sleep',true)
  } else {
    for(const b of settingButtons) setAttr(b,'aria-checked',state[b.dataset.setting])
    if(screen==='settings') {
      for(const b of sizesEl.children) setAttr(b,'aria-pressed',+b.dataset.width===state.size)
      const extra=state.size===640
      xlEl.hidden=!extra
      settingsEl.classList.toggle('extra',extra)
      if(extra && !adjusting) {
        const max=state.limit??960
        zoom.max=Math.max(480,max)
        zoom.disabled=max<=480
        zoom.value=Math.min(max,state.xlWidth)
        showScale(Math.min(max,state.xlWidth))
      }
    }
  }
}
function sync() { dispatch('sync',screen==='library' && !controls.hidden) }
// The pet can reload independently while this WebView keeps its current
// screen. Reconnect only the subscriptions that the user has expanded.
on('pocket-visible',open=>{
  if(!open)return
  if(screen==='story-page')dispatch('watchGrowth',true)
  if(screen==='library' && !controls.hidden)sync()
})
function navigate(next) {
  if(next==='story-page' || screen==='story-page') dispatch('watchGrowth',next==='story-page')
  screen=next
  for(const id in screenEls) screenEls[id].hidden=id!==next
  footerEl.hidden=next!=='library'
  headingEl.textContent=({library:t('哆啦 A 梦'),settings:t('桌宠设置'),'system-page':t('电脑状态'),'activity-page':t('应用提醒'),'story-page':t('小剧场'),'clock-page':t('计时')})[next]
  clockBtn.hidden=next!=='library'
  $('#mouse-play').hidden=!desktop || next!=='library'
  aboutBtn.hidden=next!=='settings'
  setButton(optionsBtn,next==='library'?t('桌宠设置'):t('返回面板'),next==='library'?'settings':'back')
  if(next==='system-page') system.refresh()
  if(next==='activity-page') activity.open(state)
  if(!controls.hidden) sync()
  paint()
}
function back() {navigate(screen==='activity-page'?'system-page':['story-page','system-page'].includes(screen)?'settings':'library')}
setInterval(clockTick,1000)
$('#story-link').onclick=()=>navigate('story-page')
$('#activity-link').onclick=()=>navigate('activity-page')
on('show-activity',()=>navigate('activity-page'))
$('#system-link').onclick=()=>navigate('system-page')
$('#clock').onclick=()=>navigate('clock-page')
for(const b of tabButtons) b.onclick=()=>{ tab=b.id; rebuild() }
for(const b of sizesEl.children) b.onclick=()=>dispatch('set',{size:+b.dataset.width})
for(const b of settingButtons) b.onclick=()=>{
  const key=b.dataset.setting
  dispatch('set',key==='sensing' && state.sensing?{sensing:false,applications:false}:{[key]:!state[key]})
}
playback.onclick=()=>{
  controls.hidden=!controls.hidden
  playback.setAttribute('aria-expanded',!controls.hidden)
  sync()
  paint()
}
for(const name of ['pause','next','stop','random','sequence','sleep','sing']) $('#'+name).onclick=()=>dispatch(name)
$('#natural').onclick=()=>dispatch('face',-1)
$('#mouse-play').hidden=!desktop
$('#mouse-play').onclick=()=>native('toggle_hand')
const handTools=$('#hand-tools')
if(desktop && navigator.platform.includes('Win')){
  $('#mouse-play').title=t('左键开关圆手，右键跟随')
  $('#mouse-play').setAttribute('aria-label',$('#mouse-play').title)
  $('#mouse-play').oncontextmenu=e=>{
    e.preventDefault()
    dispatch('mouse')
  }
}else if(desktop && navigator.platform.includes('Mac')){
  $('#mouse-play').title=t('左键开关圆手，右键试道具')
  $('#mouse-play').oncontextmenu=e=>{
    e.preventDefault()
    if($('#mouse-play').getAttribute('aria-pressed')!=='true')native('toggle_hand')
    if(!handTools.open)handTools.showModal()
  }
}
$('#hand-close').onclick=()=>handTools.close()
handTools.onclick=e=>{
  const choice=e.target.closest('[data-hand]')
  if(!choice)return
  native('hand_cue',{kind:Number(choice.dataset.hand)})
  for(const b of handTools.querySelectorAll('[data-hand]'))b.classList.toggle('chosen',b===choice)
}
observeHand(result=>{
  $('#mouse-play').setAttribute('aria-pressed',String(result===1))
  if(result!==1 && handTools.open)handTools.close()
  if(result===-2)window.alert(t('未能恢复指针，请在系统鼠标设置中重新应用指针方案'))
  else if(result<0)window.alert(t('无法切换指针，已保留系统鼠标'))
})
$('#options').onclick=()=>screen==='library'?navigate('settings'):back()
$('#close').onclick=()=>{ navigate('library'); pocket(false) }
$('#home').onclick=()=>{
  if(desktop) native('home')
  else for(const key of ['position','top','left','margin']) document.querySelector('#pet').style.removeProperty(key)
}
$('#quit').onclick=()=>native('quit')
$('#quit').hidden=!desktop
const about=$('#about-dialog')
aboutBtn.onclick=()=>about.showModal()
$('#about-close').onclick=()=>about.close()
const repositoryError=$('#repository-error')
if(desktop) $('#repository').onclick=async event=>{
  event.preventDefault()
  try {
    await native('open_repository')
  } catch {
    repositoryError.showModal()
    $('#repository-url').select()
  }
}
const terms=$('#terms')
$('#disclaimer').onclick=()=>terms.showModal()
$('#acknowledge').onclick=()=>terms.close()
root.oncontextmenu=e=>e.preventDefault()
document.addEventListener('keydown',e=>{
  if(root.querySelector('dialog[open]') || (!desktop && !root.contains(e.target))) return
  if(e.key==='Escape') {
    e.stopImmediatePropagation()
    screen!=='library' ? back() : pocket(false)
  }
  if(e.key===' ' && e.target===document.body) {e.preventDefault(); dispatch('pause')}
})
const language=$('#language')
language.value=local.get(preference)||'auto'
language.onchange=()=>{
  if(!local.set(preference,language.value)) {
    language.value=local.get(preference)||'auto'
    return
  }
  session.set('reopen-settings','1')
  location.reload()
}
if(session.get('reopen-settings')){
  session.set('reopen-settings',null)
  navigate('settings')
}
rebuild()
on('pet-progress',({serial,elapsed})=>{
  if(controls.hidden || screen!=='library' || serial!==state.serial || state.paused) return
  if(elapsed<=state.elapsed && !(state.scene==='Sing' && !state.manual)) return
  state.elapsed=elapsed
  paintProgress(takes.get(state.scene)??moves[state.index])
})
on('pet-state',next=>{
  const follow=next.sequence && (!state.sequence || state.index!==next.index)
  state=next
  if(follow && tab==='moves') {
    page.moves=Math.floor(state.index/8)
    rebuild()
  } else paint()
}).then(sync)
