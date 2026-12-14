import { dispatch, native, desktop, on, pocket } from './bridge.js'
import { defaults, widths } from './behavior.js'
import {lang,t} from './locale.js'
import {catalogs,languages,preference} from './i18n.js'
const original=__CATALOG__
const [labels,faces,motionGroups,expressionGroups]=catalogs[lang]?.map(group=>group.split('|')) ??
  [null,original.faces,original.motionGroups,original.expressionGroups]
const moves=original.moves.map((move,i)=>({...move,label:labels?.[i]??move.label}))
const repository='https://github.com/xue160709/doraemon-desktop-pet'
const paths={
  external:'M14 4h6v6M20 4 10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  close:'M6 6l12 12M6 18 18 6',
  back:'m14 6-6 6 6 6',
  settings:'M10 3h4l.7 2.3 2.2 1.2 2.3-.6 2 3.5-1.7 1.7v2.1l1.7 1.7-2 3.4-2.3-.6-2.2 1.2-.7 2.2h-4l-.7-2.2-2.2-1.2-2.3.6-2-3.4 1.7-1.7v-2.1L2.8 9.4l2-3.5 2.3.6 2.2-1.2ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  shuffle:'M3 6h2c5 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4.5-3m5-6Q16 6 18 6h3m-3-3 3 3-3 3',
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
      ${button('options',t('桌宠设置'),'settings')}
      ${button('close',t('收起面板'),'close')}
    </header>
    <div id="library">
      <nav>
        <button id="moves">${t('动作')} <small>${moves.length}</small></button>
        <button id="faces">${t('表情')} <small>${faces.length}</small></button>
        <div class="grow"></div>
        ${button('random',t('随机动作'),'shuffle',t('随机'))}
        ${button('natural',t('跟随动作表情'),'reset',t('跟随动作'))}
      </nav>
      <div id="groups" role="group" aria-label="${t('选择分类')}"></div>
      <div id="cards"></div>
    </div>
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
      ${[['autonomous',t('自由活动'),t('空闲时偶尔做个小动作')],['gaze',t('视线跟随'),t('看向鼠标所在的方向')],['sound',t('铃铛声音'),t('点一下铃铛，听听它的声音')],['effects',t('互动特效'),t('显示爱心、音符和星光')]].map(([k,t,d])=>`
      <div class="setting"><div><strong>${t}</strong><p>${d}</p></div>
        <button data-setting="${k}" role="switch" aria-label="${t}"></button></div>`).join('')}
      <div class="help">${t('点鼻子打喷嚏，摸肚子哈哈笑。双击跳跃，拖动换位置，右键打开面板。')}</div>
      <div class="notice">
        <strong>${t('完全免费')}</strong>
        <a id="repository" href="${repository}" title="${repository}" target="_blank" rel="noopener noreferrer">${t('GitHub 源码')}${icon('external')}</a>
        <button id="disclaimer" aria-haspopup="dialog">${t('免责声明')} ›</button>
      </div>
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
        <div id="status"><i></i><strong></strong><span></span></div>
        ${button('sleep',t('睡一会儿'),'sleep',t('睡一会儿'))}
      </div>
      <div class="track"><div></div></div>
      <div class="transport">
        ${button('pause',t('播放'),'play')}
        ${button('next',t('下一个动作'),'next')}
        ${button('stop',t('停止动作'),'stop')}
        <div class="grow"></div>
        ${button('sequence',t('从头连播全部动作'),'sequence',t('连播全部'))}
      </div>
    </footer>
  </div>`
document.body.append(root)
const $=s=>root.querySelector(s)
let tab='moves', settings=false
let adjusting=false
const zoom=$('#zoom')
function showScale(width) {
  const label=(width/320).toFixed(2).replace(/0$/,'')+t(' 倍')
  $('#xl output').textContent=label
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
  $('#random').hidden=!isMove
  $('#natural').hidden=isMove
  $('#groups').replaceChildren(...groups.map((label,i)=>{
    const b=document.createElement('button')
    b.textContent=label
    b.setAttribute('aria-pressed',page[tab]===i)
    b.onclick=()=>{page[tab]=i; rebuild(); $('#groups').children[i].focus({preventScroll:true})}
    return b
  }))
  const offset=page[tab]*8
  $('#cards').replaceChildren(...entries.slice(offset,offset+8).map((label,i)=>{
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
function setButton(selector,label,name,showText=false) {
  const b=$(selector)
  if(b.title===label) return
  b.title=label
  b.setAttribute('aria-label',label)
  b.innerHTML=icon(name)+(showText?label:'')
}
function paint() {
  const playing=state.mode==='playing', sleep=state.mode==='sleep', paused=state.paused
  const current=moves[state.index]
  root.dataset.mode=state.mode
  root.dataset.playing=playing ? current.id : ''
  for(const b of $('#cards').children) {
    const selected=tab==='moves' ? playing && +b.dataset.index===state.index : +b.dataset.index===state.face
    b.setAttribute('aria-pressed',selected)
  }
  for(const b of $('#sizes').children) b.setAttribute('aria-pressed',+b.dataset.width===state.size)
  const extra=state.size===640
  $('#xl').hidden=!extra
  $('.help').hidden=extra
  if(extra && !adjusting) {
    const max=state.limit??960
    zoom.max=Math.max(480,max)
    zoom.disabled=max<=480
    zoom.value=Math.min(max,state.xlWidth)
    showScale(Math.min(max,state.xlWidth))
  }
  for(const b of root.querySelectorAll('[data-setting]')) b.setAttribute('aria-checked',state[b.dataset.setting])
  $('#status strong').textContent=playing ? current.label : ({
    idle:t('陪着你'),sleep:t('睡着了'),drag:t('被抱起来了'),loading:t('正在准备…')
  })[state.mode]
  $('#status span').textContent=playing ? (paused?t('已暂停'):state.elapsed.toFixed(1)+' / '+current.duration.toFixed(1)+' s') :
    (state.face>=0 && !sleep ? faces[state.face] : '')
  $('.track div').style.transform='scaleX('+(playing?Math.min(1,state.elapsed/current.duration):0)+')'
  $('#stop').disabled=!playing
  $('#sequence').setAttribute('aria-pressed',state.sequence===true)
  setButton('#sequence',state.sequence?t('取消连播'):t('连播全部'),'sequence',true)
  $('#natural').setAttribute('aria-pressed',state.face===-1)
  $('#natural').disabled=state.face===-1
  setButton('#pause',playing && !paused?t('暂停'):sleep?t('叫醒'):t('播放'),playing && !paused?'pause':'play')
  setButton('#sleep',sleep?t('叫醒它'):t('睡一会儿'),sleep?'sun':'sleep',true)
}
function options(open) {
  settings=open
  $('#settings').hidden=!open
  $('#library').hidden=open
  $('footer').hidden=open
  $('h1').textContent=open?t('桌宠设置'):t('哆啦 A 梦')
  setButton('#options',open?t('返回面板'):t('桌宠设置'),open?'back':'settings')
}
for(const b of tabButtons) b.onclick=()=>{ tab=b.id; rebuild() }
for(const b of $('#sizes').children) b.onclick=()=>dispatch('set',{size:+b.dataset.width})
for(const b of root.querySelectorAll('[data-setting]')) b.onclick=()=>{
  const key=b.dataset.setting
  dispatch('set',{[key]:!state[key]})
}
for(const name of ['pause','next','stop','random','sequence','sleep']) $('#'+name).onclick=()=>dispatch(name)
$('#natural').onclick=()=>dispatch('face',-1)
$('#options').onclick=()=>options(!settings)
$('#close').onclick=()=>{ options(false); pocket(false) }
$('#home').onclick=()=>{
  if(desktop) native('home')
  else for(const key of ['position','top','left','margin']) document.querySelector('#pet').style.removeProperty(key)
}
$('#quit').onclick=()=>native('quit')
$('#quit').hidden=!desktop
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
  if(terms.open || repositoryError.open || (!desktop && !root.contains(e.target))) return
  if(e.key==='Escape') {
    e.stopImmediatePropagation()
    settings ? options(false) : pocket(false)
  }
  if(e.key===' ' && e.target===document.body) {e.preventDefault(); dispatch('pause')}
})
const language=$('#language')
language.value=localStorage.getItem(preference)||'auto'
language.onchange=()=>{
  localStorage.setItem(preference,language.value)
  sessionStorage.setItem('reopen-settings','1')
  location.reload()
}
if(sessionStorage.getItem('reopen-settings')){
  sessionStorage.removeItem('reopen-settings')
  options(true)
}
rebuild()
on('pet-state',next=>{
  const follow=next.sequence && (!state.sequence || state.index!==next.index)
  state=next
  if(follow && tab==='moves') {
    page.moves=Math.floor(state.index/8)
    rebuild()
  } else paint()
}).then(()=>dispatch('sync'))
