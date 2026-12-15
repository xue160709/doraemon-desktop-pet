import {dispatch,pocket} from './bridge.js'
import {canJoin} from './chapters.js'
import {t} from './locale.js'

export function storyPanel(root) {
  const $=s=>root.querySelector(s)
  const endings={head:t('摸摸头'),bell:t('碰铃铛'),drop:t('放下桌宠')}
  const portions={whole:t('一整个'),split:t('一大一小'),kept:t('大半个'),packing:t('正在包好'),
    wrapped:t('盖了印的纸包'),shared:t('已经分给你了'),empty:t('空包装纸'),paperSaved:t('折好的纸'),
    eaten:t('只剩包装纸'),marked:t('有圆印的空纸'),drawing:t('画好的点心'),mapped:t('藏宝图')}
  root.innerHTML=`
    <div class="switcher">
      <button id="duet-tab" aria-pressed="true">${t('还差一声')}</button>
      <button id="snack-tab" aria-pressed="false">${t('留给明天的半个')}</button>
      <button id="desk-tab" aria-pressed="false">${t('小纸条')}</button>
    </div>
    <section id="duet-story">
      <div class="rehearsal">
        <p>${t('等它敲两下，抬脚停住时，摸摸头、碰铃铛，或把它拖起再放下。')}</p>
        <div class="duet-actions">
          <button id="join-duet" class="primary">${t('一起打拍子')}</button>
          <button id="join-show">${t('看小演出')}</button>
        </div>
      </div>
      <div class="ending"><span>${t('你们的暗号')}</span><b></b></div>
      <p class="guide">${t('隔天再碰它，它会记得上次的结尾。换一种回应接连两次，就能换个暗号。')}</p>
    </section>
    <section id="snack-story" hidden>
      <div class="rehearsal">
        <p></p>
        <button id="join-snack" class="primary"></button>
      </div>
      <div class="parcel"><span>${t('口袋里')}</span><b></b></div>
      <p class="guide"></p>
    </section>
    <section id="desk-story" hidden>
      <div class="rehearsal">
        <p>${t('它想给你写张小纸条。敲到一半会停下来想一想，按下回车才算写好。')}</p>
        <button id="join-typing" class="primary"></button>
      </div>
      <div class="letter"><span>${t('小纸条')}</span><b></b></div>
      <p class="guide">${t('从托盘隐藏或显示桌宠时，竹蜻蜓和任意门各有一半机会出现。回来后，它会向你眨眼。')}</p>
    </section>
    <div class="setting">
      <div><strong>${t('记住这些小事')}</strong><p></p></div>
      <button data-setting="rememberStories" role="switch" aria-label="${t('记住这些小事')}"></button>
    </div>
    <button id="forget-stories">${t('清除记忆')}</button>`
  const tabs=['duet','snack','desk']
  for(const name of tabs) $('#'+name+'-tab').onclick=()=>{
    for(const id of tabs) {
      $('#'+id+'-tab').setAttribute('aria-pressed',id===name)
      $('#'+id+'-story').hidden=id!==name
    }
  }
  for(const key of ['duet','show','typing','snack']) {
    const button=$('#join-'+key)
    button.onclick=()=>{dispatch(button.dataset.action??key);pocket(false)}
  }
  $('#forget-stories').onclick=()=>dispatch('forget')
  function hint({scene,snack,snackReady,canWatch,story}) {
    if(canWatch || story==='watch') return t('等它第二次递出点心。点肚子让它吃，碰手就收好。')
    if(snack==='packing' || scene==='SnackRetract' || (snack==='wrapped' && !snackReady))
      return t('它要把大半个包起来，留到下次见面。')
    if(snack==='shared' || snack==='empty' || scene==='SnackGive')
      return t('大半个留给你了。猜猜口袋里还剩什么？')
    if(['eaten','marked','drawing'].includes(snack))
      return t('守夜时吃掉了最后一口。它想用包装纸补一份给你。')
    if(snack==='paperSaved')
      return snackReady?t('这张纸又出现了。跟着它的手，看看红叉指向哪里。'):t('纸折好收进了口袋。下一次见面，它还派得上用场。')
    if(snack==='mapped' && !snackReady) return t('地图上的红叉找到了。今天就探险到这里。')
    return t('等它第二次递过来，点一下铜锣烧或捧着它的手，就能接住。')
  }
  const joinDuet=$('#join-duet'), joinShow=$('#join-show'), endingVal=$('.ending b')
  const snackRehearsal=$('#snack-story .rehearsal p'), snackGuide=$('#snack-story .guide')
  const joinSnack=$('#join-snack'), parcelVal=$('.parcel b')
  const joinTyping=$('#join-typing'), letterVal=$('.letter b')
  const settingDesc=$('.setting p'), forgetBtn=$('#forget-stories')
  function paint(state) {
    const ready=state.mode!=='sleep' && canJoin(state.world,state.timer)
    const reason=state.mode==='sleep'?t('请先叫醒它'):t('等空闲时再试')
    joinDuet.disabled=joinShow.disabled=!ready
    joinDuet.textContent=ready?t('一起打拍子'):reason
    endingVal.textContent=endings[state.ending]??t('还没约好')
    const playing=state.story==='snack' || state.story==='watch' || state.story==='map'
    const paper=['shared','empty','eaten','marked','drawing','paperSaved','mapped'].includes(state.snack)
    snackRehearsal.textContent=hint(state)
    snackGuide.textContent=state.canWatch || state.story==='watch'?t('不回应，它也会重新包好。关掉桌宠不会把点心吃掉。'):
      paper?t('点心只有一份，下一次打开口袋，故事会接着往下走。'):
      t('今天只有一份。没有接住的那半，它会包好，等你改天回来。')
    joinSnack.dataset.action=state.canWatch?'watch':'snack'
    joinSnack.disabled=!ready || (!state.snackReady && !state.canWatch) || playing
    joinSnack.textContent=!ready?reason:playing?t('正在演出'):state.canWatch?t('今天换我守夜'):
      !state.snackReady?t('明天再来'):state.snack==='paperSaved'?t('摊开地图'):
      state.snack && state.snack!=='mapped'?t('看看口袋'):t('一起分点心')
    parcelVal.textContent=portions[state.snack]??t('还没打开')
    const typing=state.story==='typing'
    joinTyping.disabled=!ready || typing || state.note==='away'
    joinTyping.textContent=!ready?reason:typing?t('正在演出'):t('陪我打电脑')
    letterVal.textContent=state.note==='away'?t('在路上'):state.note==='ready'?t('写好了'):typing?t('在想怎么写'):t('还没动笔')
    settingDesc.textContent=state.rememberStories?t('只存在本机。关闭会删除存档。'):t('仅记到退出。开启后，下次打开还记得。')
    forgetBtn.disabled=!state.ending && !state.snack && !state.note && !playing
  }
  return {paint}
}
