import {native,desktop} from './bridge.js'
import {t} from './locale.js'
import {formatTime} from './timers.js'

export function systemPanel(root) {
  const $=s=>root.querySelector(s)
  const row=(key,label,detail)=>`<div class="setting"><div><strong>${label}</strong><p>${detail}</p></div>
    <button ${key==='login'?'id="login" disabled':'data-setting="'+key+'"'} aria-label="${label}" role="switch" aria-checked="false"></button></div>`
  root.innerHTML=`
    ${row('login',t('开机自启'),t('登录电脑后自动启动'))}
    ${row('sensing',t('感知电脑状态'),t('根据空闲、负载和电源调整活动'))}
    ${row('applications',t('识别前台应用类别'),t('全屏时保持安静，只在本机判断'))}
    <div id="readings">
      <div><span>${t('无操作时长')}</span><b id="idle"></b></div>
      <div><span>${t('前台类别')}</span><b id="app-category"></b></div>
      <div><span>CPU</span><b id="cpu"></b></div>
      <div><span>${t('电源')}</span><b id="battery"></b></div>
      <div><span>${t('显示器')}</span><b id="screens"></b></div>
      <div><span>${t('网络提示')}</span><b id="network"></b></div>
    </div>
    <div class="activity-entry"><div id="response"></div>
      <button id="activity-link">${t('应用提醒')} <b></b> ›</button></div>
    <p class="guide">${t('不读取输入内容、截图或窗口标题，不保存应用记录。')}</p>`
  const login=$('#login'),desc=login.previousElementSibling.querySelector('p')
  let pending=false
  async function refresh(enabled=null) {
    if(pending) return
    pending=true
    login.disabled=true
    let status='unavailable'
    if(desktop) {
      try {status=await native('login_item',{enabled})} catch {}
    }
    if(enabled!=null && status==='unavailable') {
      try {status=await native('login_item',{enabled:null})} catch {}
      desc.textContent=t('更改失败，请检查系统登录项')
    } else {
      desc.textContent=status==='approval'?t('请在系统登录项中允许'):
        status==='unavailable'?t('请在安装后的应用中使用'):t('登录电脑后自动启动')
    }
    login.disabled=status==='unavailable'
    login.setAttribute('aria-checked',status==='on' || status==='approval')
    login.dataset.status=status
    pending=false
  }
  window.addEventListener('focus',()=>{if(!root.hidden) refresh()})
  login.onclick=()=>refresh(login.dataset.status!=='on' && login.dataset.status!=='approval')
  const labels={coding:t('编程'),reading:t('文档'),slides:t('演示'),calls:t('通讯'),music:t('音乐'),
    video:t('视频'),browser:t('浏览器'),design:t('设计'),chat:t('聊天'),files:t('文件'),other:t('其他'),pet:t('桌宠')}
  const appsToggle=$('[data-setting="applications"]'), idleEl=$('#idle'), appCatEl=$('#app-category')
  const cpuEl=$('#cpu'), batteryEl=$('#battery'), screensEl=$('#screens'), netEl=$('#network'), respEl=$('#response')
  function paint(state) {
    const w=state.world
    appsToggle.disabled=!state.sensing
    idleEl.textContent=w?.idleSeconds==null?'—':formatTime(w.idleSeconds*1000)
    appCatEl.textContent=!state.applications||!state.sensing?t('已关闭'):
      w?.recentApp?t('刚才')+' · '+labels[w.recentApp]:labels[w?.application]??'—'
    cpuEl.textContent=w?.cpu==null?'—':w.cpu+'%'
    const source=w?.externalPower==null?'':w.externalPower?t('外接电源'):t('电池')
    batteryEl.textContent=[source,w?.battery==null?'':w.battery+'%'].filter(Boolean).join(' ')||'—'
    screensEl.textContent=w?.displays??'—'
    netEl.textContent=w?.online==null?'—':w.online?t('在线'):t('离线')
    respEl.textContent=!desktop?t('浏览器预览无法读取电脑状态'):
      !state.sensing?t('感知已关闭'):!w?t('等待读数…'):w.quiet?t('免打扰，提醒暂缓显示'):
      w.conserve?t('降低帧率，减少活动'):w.passive||w.work||(state.timer?.stage==='focus' && state.timer.status==='running')?
      t('安静陪伴'):w.resting?t('长时间无操作'):t('正常活动')
  }
  return {refresh,paint}
}
