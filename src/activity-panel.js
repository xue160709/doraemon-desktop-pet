import {desktop,dispatch,native} from './bridge.js'
import {sources,agents,chats} from './activity.js'
import {sourceLabel,activityLabel} from './activity-labels.js'
import {t} from './locale.js'

export function activityPanel(root){
  const $=s=>root.querySelector(s)
  const hookApps=['codex','claude','antigravity']
  const labels={ready:t('正在监听'),missing:t('未找到本地记录'),offline:t('应用未运行'),unavailable:t('暂时无法读取'),
    permission:t('需要辅助功能权限'),flash:t('监听任务栏闪动')}
  root.innerHTML=`
    <div class="switcher">
      <button id="events-tab">${t('当前动态')}</button>
      <button id="sources-tab">${t('选择应用')}</button>
    </div>
    <div id="activity-list" class="activity-scroll"></div>
    <div id="activity-sources" class="activity-scroll" hidden>
      <p class="guide">${t('默认只显示所选工具的状态，不保存会话正文。')}</p>
      ${sources.map(source=>`
        <div class="setting" data-source="${source}">
          <div><strong>${sourceLabel(source,t)}</strong><p></p></div>
          ${hookApps.includes(source)?'<button class="hook" hidden>Hook</button>':''}
          <button role="switch" aria-label="${sourceLabel(source,t)}" aria-checked="false"></button>
        </div>`).join('')}
      <div id="music-mouth" class="setting" hidden>
        <div><strong>${t('跟随音乐口型')}</strong><p id="music-help">${t('唱歌时在本机分析播放器声音，不保存音频，不用麦克风。无法读取时使用原口型。')}</p></div>
        <button data-setting="musicMouth" role="switch" aria-label="${t('跟随音乐口型')}" aria-describedby="music-help"></button>
      </div>
      <button id="grant-access"  aria-label="${t('打开辅助功能设置')}" title="${t('打开辅助功能设置')}" hidden>${t('去设置')}</button>
      <div id="ai-sounds" class="setting" hidden>
        <div><strong>${t('AI 提示音')}</strong><div class="ai-samples">
          <button id="sample-ask">${t('试听提问')}</button>
          <button id="sample-approve">${t('试听授权')}</button>
        </div></div>
        <button data-setting="aiSound" role="switch" aria-label="${t('AI 提示音')}"></button>
      </div>
      <div id="question-previews" class="setting" hidden>
        <div><strong>${t('显示问题摘要')}</strong><p id="preview-help">${t('仅在清单中显示新问题的前 72 个字，可能含敏感信息。')}</p></div>
        <button role="switch" aria-label="${t('显示问题摘要')}" aria-checked="false" aria-describedby="preview-help"></button>
      </div>
      <p class="guide">${t('不读取聊天内容。音乐播放默认只检测播放器状态。')}</p>
      <p class="guide" id="hook-note">${t('可另装 Hook 补充提问、授权或结束事件。关闭监听不会卸载 Hook。')}</p>
    </div>
    <p id="activity-error" role="status" hidden></p>
    <dialog id="hook-dialog" aria-labelledby="hook-title">
      <h2 id="hook-title"></h2>
      <code></code><p></p>
      <div><button id="hook-cancel">${t('取消')}</button><button id="hook-confirm"></button></div>
    </dialog>`
  const list=$('#activity-list'),setup=$('#activity-sources'),dialog=$('#hook-dialog'),error=$('#activity-error')
  const rows=new Map(sources.map(src=>[src,$('[data-source="'+src+'"]')]))
  let current={active:[],status:{},items:[]}, chosen=null, installed={}, locations={}, last=''
  function showSetup(open){
    list.hidden=open;setup.hidden=!open
    $('#events-tab').setAttribute('aria-pressed',!open)
    $('#sources-tab').setAttribute('aria-pressed',open)
    error.hidden=true
    if(open) refreshHooks()
  }
  function warn(message) {error.textContent=message;error.hidden=false}
  function hookButton(source) {
    const button=rows.get(source).querySelector('.hook')
    button.hidden=!desktop || (!current.active.includes(source) && !installed[source])
    button.disabled=installed[source]==null
    button.textContent=installed[source]?t('卸载 Hook'):t('添加 Hook')
  }
  async function refreshHooks(){
    if(!desktop) return
    for(const source of hookApps) {
      try {[installed[source],locations[source]]=await native('activity_hooks',{source,enabled:null})}
      catch {installed[source]=null;warn(t('无法更改配置，请检查文件格式和写入权限。'))}
      hookButton(source)
    }
  }
  function confirm(source){
    chosen=source
    const removing=installed[source]
    const verb=removing?t('卸载 Hook'):t('添加 Hook')
    $('#hook-title').textContent=sourceLabel(source,t)+' · '+verb
    $('#hook-confirm').textContent=verb
    $('#hook-dialog code').textContent=locations[source]
    $('#hook-dialog p').textContent=removing?t('从配置中移除桌宠的 Hook，其他项目保留。'):
      t('将桌宠的本地命令写入客户端配置。它只传递状态，不代你回答或批准。重启客户端后生效。')+
      (source==='codex'?' '+t('请在 Codex 的 Hooks 设置中审阅并信任。'):'')
    dialog.showModal()
  }
  $('#hook-cancel').onclick=()=>dialog.close()
  $('#hook-confirm').onclick=async()=>{
    const source=chosen,enabled=!installed[source]
    dialog.close()
    installed[source]=null;hookButton(source)
    try {
      const [on]=await native('activity_hooks',{source,enabled})
      installed[source]=on
      if(source==='codex' && enabled) warn(t('请在 Codex 的 Hooks 设置中审阅并信任。'))
      else error.hidden=true
    } catch {installed[source]=!enabled;warn(t('无法更改配置，请检查文件格式和写入权限。'))}
    hookButton(source)
  }
  for(const [source,row] of rows) {
    const toggle=row.querySelector('[role=switch]')
    toggle.disabled=!desktop
    toggle.onclick=()=>dispatch('source',source)
    if(hookApps.includes(source)) row.querySelector('.hook').onclick=()=>confirm(source)
  }
  $('#grant-access').onclick=()=>native('activity_access').catch(()=>warn(t('暂时无法读取')))
  $('#sample-ask').onclick=()=>dispatch('previewSound','aiask')
  $('#sample-approve').onclick=()=>dispatch('previewSound','aiapprove')
  $('#question-previews button').onclick=()=>dispatch('questionPreviews',!current.previews)
  $('#events-tab').onclick=()=>showSetup(false)
  $('#sources-tab').onclick=()=>showSetup(true)
  function renderItems(items){
    const signature=JSON.stringify([!!current.previews,items.map(x=>[x.key,x.kind,x.at,x.count,x.snoozed,x.player,x.excerpt])])
    if(signature===last) return
    last=signature
    list.replaceChildren()
    if(!items.length) {
      const empty=document.createElement('p')
      empty.className='guide'
      empty.textContent=t('还没有新动态')
      list.append(empty)
      return
    }
    for(const item of items) {
      const {kind,key,session,source}=item
      const row=document.createElement('div')
      row.className='activity-item';row.dataset.kind=kind
      row.innerHTML='<div><strong></strong><small></small></div><b></b>'
      row.querySelector('strong').textContent=sourceLabel(source,t,true)
      const time=new Date(item.at).toLocaleTimeString(document.documentElement.lang,{hour:'2-digit',minute:'2-digit',hour12:false})
      row.querySelector('small').textContent=[time,session?'#'+session.slice(0,6):'',item.snoozed?t('已暂缓'):''].filter(Boolean).join(' · ')
      row.querySelector('b').textContent=activityLabel(item,t)
      if(source!=='music') {
        const open=document.createElement('button')
        open.textContent=t('查看')
        open.setAttribute('aria-label',t('查看')+' '+sourceLabel(source,t))
        open.onclick=async()=>{
          try {await native('open_activity',{source,session});error.hidden=true}
          catch {warn(t('请切回对应的应用或终端查看。'))}
        }
        row.append(open)
      }
      if(agents.includes(source)){
        const dismiss=document.createElement('button')
        dismiss.textContent='×';dismiss.className='clear-event'
        dismiss.title=t('仅移除桌宠提醒')
        dismiss.setAttribute('aria-label',dismiss.title)
        dismiss.onclick=()=>dispatch('clearActivity',key)
        row.append(dismiss)
      }
      if(current.previews && kind==='question' && item.excerpt) {
        const line=document.createElement('p')
        line.className='question-excerpt'
        line.dir='auto'
        line.textContent=item.excerpt
        row.append(line)
      }
      list.append(row)
    }
  }
  function paint(state){
    if(state.activity) current=state.activity
    const {active,status,items}=current
    $('#music-mouth').hidden=!desktop || !active.includes('music')
    $('#question-previews').hidden=!desktop || !active.some(s=>agents.includes(s))
    $('#ai-sounds').hidden=$('#question-previews').hidden
    $('#question-previews button').setAttribute('aria-checked',!!current.previews)
    for(const [src,row] of rows){
      const on=active.includes(src)
      row.querySelector('[role=switch]').setAttribute('aria-checked',on)
      row.querySelector('p').textContent=!desktop?t('仅桌面版可用'):!on?t('已关闭'):labels[status[src]]??t('等待读数…')
      if(hookApps.includes(src)) hookButton(src)
    }
    const grant=$('#grant-access'),needsAccess=chats.find(s=>status[s]==='permission')
    grant.hidden=!needsAccess
    if(needsAccess && grant.parentNode!==rows.get(needsAccess)) {
      const row=rows.get(needsAccess)
      row.insertBefore(grant,row.querySelector('[role=switch]'))
    }
    renderItems(items)
  }
  return {paint,open(state){paint(state);showSetup(!current.active.length)}}
}
