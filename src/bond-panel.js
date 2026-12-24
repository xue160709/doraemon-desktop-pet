import {dispatch,pocket} from './bridge.js'
import {axes} from './growth.js'
import {canStartFeeling,feelings} from './feelings.js'
import {t} from './locale.js'

const moods={
  neutral:t('自在'),relaxed:t('放松'),calm:t('安心'),happy:t('心情不错'),
  joy:t('兴高采烈'),angry:t('还在生气'),sulky:t('有点别扭'),startled:t('吓了一跳！'),curious:t('有点好奇'),
  recovering:t('慢慢平静'),...Object.fromEntries(feelings.map(f=>[f.id,t(f.label)]))
}
const situations={
  Sadness:t('想起那次告别'),Discouraged:t('练习又没成功'),Bored:t('玩腻了老花样'),Anxious:t('第一次登台'),
  Afraid:t('好像有老鼠！'),Irritated:t('怎么也解不开'),Disappointed:t('打开空纸包'),Lonely:t('想念老朋友')
}
const liveCause={clue:t('找不到红叉了'),poking:t('刚才戳得太急了'),emptyPaper:t('只剩包装纸')}
const paths=[
  [t('陪我一会儿'),['together',t('一起玩')],['beside',t('安静陪我')]],
  [t('找不到红叉了'),['solve',t('一起找线索')],['comfort',t('先安慰它')]],
  [t('再玩一轮'),['familiar',t('照旧')],['explore',t('换花样')]],
  [t('定个节奏'),['planned',t('按顺序来')],['improvise',t('自由发挥')]]
]
const poles=[
  [t('爱热闹'),t('爱安静')],[t('爱探索'),t('念旧')],
  [t('重感受'),t('想办法')],[t('有计划'),t('随性')]
]
const levels=[t('刚认识'),t('熟悉了'),t('很自在'),t('亲密伙伴')]

export function bondPanel(root) {
  const $=s=>root.querySelector(s)
  root.innerHTML=`
    <div class="bond-head"><div><strong id="bond-mood"></strong><span id="bond-stage"></span></div>
    <button id="bond-scenes" aria-expanded="false" aria-controls="bond-moments">${t('小插曲')}</button>
    <button id="bond-more" aria-expanded="false" aria-controls="bond-profile">${t('看看成长')}</button></div>
    <div id="bond-choices">${paths.map(([title,...pair])=>
      `<div class="bond-pair"><span>${title}</span>${pair.map(([id,label])=>
        `<button data-choice="${id}">${label}</button>`).join('')}</div>`).join('')}
    </div>
    <div id="bond-moments" hidden>${feelings.map(({id})=>
      `<button data-feeling="${id}"><strong>${moods[id]}</strong><small>${situations[id]}</small></button>`).join('')}
    </div>
    <div id="bond-profile" hidden>
      <div class="growth-summary"><div id="bond-type"></div><div id="bond-emotion"></div></div>
      <div class="bond-axes">${poles.map(([positive,negative],i)=>
        `<div><span><em>${axes[1][i]}</em>${negative}</span><i role="img"><b></b></i><span>${positive}<em>${axes[0][i]}</em></span></div>`).join('')}</div>
      <div class="bond-meters">${[t('熟悉'),t('信任'),t('依恋')].map(label=>
        `<label>${label}<progress max="100"></progress></label>`).join('')}</div>
    </div>
    <p class="guide"></p>`
  const more=$('#bond-more'),profile=$('#bond-profile'),choices=$('#bond-choices')
  const scenes=$('#bond-scenes'),moments=$('#bond-moments'),episodes=[...moments.querySelectorAll('button')]
  const guide=$('.guide'),bars=[...profile.querySelectorAll('b')],meters=[...profile.querySelectorAll('progress')]
  const buttons=[...choices.querySelectorAll('button')]
  let current,canPlay
  function switchTo(view) {
    const show=view.hidden
    profile.hidden=!show || view!==profile
    moments.hidden=!show || view!==moments
    choices.hidden=show
    more.textContent=profile.hidden?t('看看成长'):t('一起玩')
    scenes.textContent=moments.hidden?t('小插曲'):t('一起玩')
    more.setAttribute('aria-expanded',String(!profile.hidden))
    scenes.setAttribute('aria-expanded',String(!moments.hidden))
    paint(current,canPlay)
  }
  more.onclick=()=>switchTo(profile)
  scenes.onclick=()=>switchTo(moments)
  for(const button of episodes) button.onclick=()=>{
    dispatch('feeling',button.dataset.feeling)
    pocket(false)
  }
  for(const button of buttons) button.onclick=()=>{
    const key=button.dataset.choice
    if(key==='beside' && current.beside) dispatch('endCompany')
    else {dispatch('choice',key);pocket(false)}
  }
  function paint(state,ready) {
    current=state;canPlay=ready
    if(!state.affect) return
    const {mood,bond,lean,traits}=state.affect
    const [known,trust,attached]=bond
    $('#bond-mood').textContent=state.mode==='sleep'?t('睡着了'):moods[mood]
    $('#bond-stage').textContent=levels[attached>=45 && trust>=60?3:trust>=35?2:known>=20?1:0]
    const free=ready && canStartFeeling(state)
    for(const button of episodes) {
      const active=state.affect.feeling===button.dataset.feeling
      const hint=button.querySelector('small')
      const label=active && liveCause[state.affect.cause] || situations[button.dataset.feeling]
      if(hint.textContent!==label) hint.textContent=label
      button.disabled=!free
      button.classList.toggle('present',active)
    }
    $('#bond-type').textContent='MBTI  '+lean.replaceAll('-','·')
    $('#bond-type').title=lean.includes('-')?t('性格还在慢慢形成'):lean
    const sign=n=>n>0?'+'+n:String(n)
    $('#bond-emotion').textContent=t('愉悦度')+' '+sign(state.affect.v)+'  ·  '+t('唤醒度')+' '+sign(state.affect.a)
    bars.forEach((bar,i)=>{
      bar.style.left=(50+traits[i]*.5)+'%'
      bar.parentElement.setAttribute('aria-label',poles[i][1]+' / '+poles[i][0]+' '+sign(traits[i]))
    })
    meters.forEach((meter,i)=>{meter.value=bond[i]})
    for(const button of buttons) {
      const end=button.dataset.choice==='beside' && state.beside
      button.disabled=!end && (!ready || state.sequence || state.paused || state.mode==='drag' || state.story==='choice')
      if(button.dataset.choice==='beside') button.textContent=end?t('结束陪伴'):t('安静陪我')
    }
    guide.textContent=!moments.hidden?(!free?t('等空闲时再试'):t('摸头或碰手能安慰他。他也会自己平静下来。')):
      !profile.hidden?t('圆点代表还没定型。多相处几天，性格才会慢慢改变。'):
      !ready?t('等空闲时再试'):state.beside?t('安静陪伴 10 分钟，重要提醒照常。'):
      t('按住头顶轻抚。一起玩完一轮，它才会记住你的选择。')
  }
  return {paint}
}
