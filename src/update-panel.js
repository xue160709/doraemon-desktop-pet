import {local} from './storage.js'
import {desktop,dispatch,native,on} from './bridge.js'
import {lang,t} from './locale.js'

export function updatePanel(root,repository) {
  const $=selector=>root.querySelector(selector)
  const button=$('#check-update'), dialog=document.createElement('dialog')
  const releases=repository+'/releases/latest'
  const pref='dora-auto-update-check'
  let phase='idle', offer=null, automatic=desktop && local.get(pref,'off')!=='off'
  const errors={
    network:t('暂时无法连接 GitHub，请检查网络后重试。'),
    manifest:t('暂时无法读取更新清单，请稍后重试或查看发布页。'),
    platform:t('暂无适合这台电脑的更新包。'),
    download:t('下载失败，请检查网络后重试。'),
    storage:t('无法保存更新包，请检查磁盘空间和写入权限。'),
    signature:t('更新包签名或版本不匹配，已停止安装。'),
    install:t('安装失败，请检查权限和磁盘空间，或从发布页手动安装。'),
    uninstalled:t('请在安装后的应用中使用'),
    busy:t('更新正在进行中。')
  }
  const stages={
    checking:t('正在检查更新…'),latest:t('已是最新版本'),available:t('新版本'),
    ready:t('更新已下载'),downloading:t('正在下载…'),verifying:t('正在验证签名…'),installing:t('正在安装并重启…')
  }
  dialog.id='update-dialog'
  dialog.setAttribute('aria-labelledby','update-status')
  dialog.innerHTML=`
    <div class="update-heading"><img src="portrait.png" alt=""><div>
      <p>${t('当前版本')} · v${__APP_VERSION__}</p>
      <h2 id="update-status" role="status"></h2>
    </div></div>
    <p id="update-detail" hidden></p>
    <p id="update-notes" hidden></p>
    <div id="update-progress" hidden><progress max="100" aria-labelledby="update-status"></progress><span></span></div>
    <div class="setting"><div><strong>${t('自动检查更新')}</strong>
      <p>${t('每天检查并下载新版，重启前会询问。')}</p></div>
      <button id="auto-check" role="switch" aria-label="${t('自动检查更新')}"></button>
    </div>
    <div class="update-actions">
      <a id="releases" href="${releases}" target="_blank" rel="noopener noreferrer">${t('查看发布页')}</a>
      <button id="update-later" autofocus></button>
      <button id="update-action" hidden></button>
    </div>
    <input id="releases-url" value="${releases}" aria-label="${t('无法打开浏览器，请复制链接')}" readonly hidden>`
  root.querySelector('.sheet').append(dialog)
  const toggle=$('#auto-check'), action=$('#update-action'), later=$('#update-later')
  const notes=$('#update-notes'), progress=$('#update-progress'), bar=$('#update-progress progress')
  const transferring=()=>['downloading','verifying','installing'].includes(phase)
  function label() {
    button.textContent='v'+__APP_VERSION__+' · '+(offer?.ready?t('重启更新'):t('检查更新'))
    root.classList.toggle('has-update',!!offer?.ready)
  }
  function draw(next,error) {
    phase=next
    dialog.dataset.phase=phase
    const available=phase==='available', ready=phase==='ready'
    label()
    $('#update-status').textContent=phase==='error'?errors[error]??errors.network:
      stages[phase]+(available || ready?' v'+offer.version:'')
    $('#update-detail').hidden=!ready
    $('#update-detail').textContent=ready?t('已验证更新包，重启桌宠即可安装。'):''
    notes.textContent=available || ready?offer.notes:''
    notes.hidden=!notes.textContent
    progress.hidden=phase!=='downloading'
    if(!progress.hidden) {
      bar.removeAttribute('value')
      $('#update-progress span').textContent=''
    }
    later.textContent=available || ready?t('稍后再说'):t('知道了')
    action.hidden=!available && !ready && !(phase==='error' && error!=='uninstalled')
    action.textContent=available?t('下载更新'):offer?.ready?t('立即重启'):t('重试')
    later.hidden=transferring()
    toggle.disabled=!desktop || transferring()
    $('#releases').hidden=transferring()
    $('#language').disabled=transferring()
    $('#releases-url').hidden=true
  }
  function showReady(update) {
    offer=update
    draw('ready')
    if(dialog.open) dispatch('dismissUpdate',offer.version)
  }
  // Restoring a cache or receiving an automatic result never opens a dialog.
  async function restore() {
    const update=await native('ready_update',{language:lang}).catch(()=>null)
    if(update?.ready && !transferring() && phase!=='checking') showReady(update)
  }
  async function check() {
    if(transferring() || phase==='checking') return
    if(!desktop) return draw('error','uninstalled')
    offer=null
    draw('checking')
    try {
      offer=await native('check_update',{language:lang})
      if(offer?.ready) showReady(offer)
      else draw(offer?'available':'latest')
    } catch(error) {draw('error',error)}
  }
  async function download() {
    if(phase!=='available') return
    draw('downloading')
    try {
      await native('download_update',{version:offer.version})
      showReady({...offer,ready:true})
    } catch(error) {
      offer=null
      draw('error',error)
    }
  }
  async function install() {
    if(!offer?.ready || transferring()) return
    draw('installing')
    try {
      await native('install_update',{version:offer.version})
    } catch(error) {
      if(!['install','busy'].includes(error)) offer=null
      draw('error',error)
    }
  }
  on('update-progress',({phase:step,received,total})=>{
    if(phase!=='downloading') return
    if(step==='verifying') return draw(step)
    if(step!=='downloading') return
    if(total>0) bar.value=Math.min(100,received*100/total)
    $('#update-progress span').textContent=total>0?Math.floor(bar.value)+'%':(received/1048576).toFixed(1)+' MB'
  })
  on('pocket-visible',open=>{
    if(!open && dialog.open && phase!=='installing') dialog.close()
  })
  on('update-ready',restore)
  on('update-restart',async version=>{
    if(transferring()) return
    if(!offer?.ready || offer.version!==version) await restore()
    if(!dialog.open) dialog.showModal()
    // The pet's button confirmed only the version displayed on that button.
    if(offer?.ready && offer.version===version) await install()
    else if(offer?.ready) showReady(offer)
    else await check()
  })
  button.onclick=()=>{
    dialog.showModal()
    if(offer?.ready) showReady(offer)
    else check()
  }
  dialog.oncancel=e=>{if(transferring()) e.preventDefault()}
  later.onclick=()=>dialog.close()
  action.onclick=()=>offer?.ready?install():phase==='available'?download():check()
  toggle.setAttribute('aria-checked',automatic)
  toggle.onclick=async ()=>{
    toggle.disabled=true
    try {
      await native('set_auto_update',{enabled:!automatic})
      automatic=!automatic
      toggle.setAttribute('aria-checked',automatic)
      local.set(pref,automatic?'on':'off')
    } catch(error) {draw('error',error)}
    finally {toggle.disabled=transferring()}
  }
  if(desktop) $('#releases').onclick=async event=>{
    event.preventDefault()
    try {await native('open_releases')} catch {
      const input=$('#releases-url')
      input.hidden=false
      input.select()
    }
  }
  label()
  if(desktop) {
    restore()
    native('set_auto_update',{enabled:automatic}).catch(()=>{})
  }
}
