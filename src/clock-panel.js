import {dispatch} from './bridge.js'
import {t} from './locale.js'
import {alarmSound,formatTime,limits,plan,remaining} from './timers.js'

export function message(timer,tr=t) {
  const {round,options,stage}=timer
  if(stage==='reminder' && options.type==='every') return [tr('起来活动一下吧'),tr('这就起来')]
  if(stage==='reminder') return [tr('该休息一下啦'),tr('知道了')]
  if(stage==='focus') return [tr('专注完成'),round===options.rounds?tr('开始长休息'):tr('开始短休息')]
  if(stage==='short') return [tr('休息结束'),tr('继续专注')]
  return [tr('本组已完成'),tr('完成')]
}

export function clockPanel(root) {
  const $=s=>root.querySelector(s)
  const field=(key,label)=>`<label>${label}<input required type="number" inputmode="numeric" name="${key}" min="1" max="${limits[key]}"></label>`
  root.innerHTML=`
    <div class="sound-row">
      <strong>${t('闹钟声音')}</strong>
      <button id="listen-sound">▷ ${t('试听')}</button>
      <button data-setting="alarmSound" role="switch" aria-label="${t('闹钟声音')}"></button>
    </div>
    <form id="plan">
      <div class="switcher">
        <button type="button" id="reminders">${t('休息提醒')}</button>
        <button type="button" id="pomodoro">${t('番茄钟')}</button>
      </div>
      <div class="timer-preview"><strong></strong><span></span></div>
      <fieldset id="simple">
        <label>${t('提醒方式')}<select name="type">
          <option value="once">${t('倒计时')}</option><option value="every">${t('久坐提醒（循环）')}</option>
          <option value="at">${t('指定时刻')}</option>
        </select></label>
        ${field('minutes',t('间隔（分钟）'))}
        <label>${t('下次提醒')}<input type="time" name="at" required></label>
      </fieldset>
      <fieldset id="cycles">
        ${field('focus',t('专注（分钟）'))}${field('rounds',t('轮数'))}
        ${field('short',t('短休息（分钟）'))}${field('long',t('长休息（分钟）'))}
      </fieldset>
      <p class="guide"></p>
      <button class="primary" id="begin" type="submit">${t('开始计时')}</button>
    </form>
    <div id="counting" hidden>
      <div id="dial"><div><span></span><strong></strong><small></small></div></div>
      <div id="clock-controls">
        <button class="primary" id="primary-time"></button>
        <button id="secondary-time"></button>
      </div>
      <button id="cancel-time">${t('结束计时')}</button>
    </div>`
  const form=$('#plan'), controls=form.elements
  let timer=null, tomato=false, loaded=false, lastType='once'
  $('#listen-sound').onclick=()=>dispatch('previewSound',timer?alarmSound(timer):tomato?'done':'reminder')
  function preview() {
    const type=tomato?'pomodoro':controls.type.value
    const at=type==='at'
    $('#simple').disabled=$('#simple').hidden=tomato
    $('#cycles').disabled=$('#cycles').hidden=!tomato
    controls.at.disabled=controls.at.parentElement.hidden=!at
    controls.minutes.disabled=controls.minutes.parentElement.hidden=at
    $('#reminders').setAttribute('aria-pressed',!tomato)
    $('#pomodoro').setAttribute('aria-pressed',tomato)
    const valid=form.matches(':valid')
    $('.timer-preview strong').textContent=!valid?'—':at?controls.at.value:
      formatTime((tomato?controls.focus.value:controls.minutes.value)*60000)
    $('.timer-preview span').textContent=tomato?t('专注'):at?t('下次提醒'):t('倒计时')
    $('.guide').textContent=tomato?t('每轮结束后确认休息，最后一轮进入长休息。'):
      type==='every'?t('确认提醒后重新计时，直到你结束。'):
      at?t('按本地时间提醒一次，已过的时刻顺延至明天。'):t('到点提醒一次，可以稍后再提醒。')
  }
  function load(settings) {
    const p=plan(settings)
    tomato=p.type==='pomodoro'
    if(!tomato) lastType=p.type
    for(const key in p) controls[key].value=key==='type'?lastType:p[key]
    preview()
  }
  $('#reminders').onclick=()=>{tomato=false;preview()}
  $('#pomodoro').onclick=()=>{tomato=true;preview()}
  form.oninput=preview
  form.onsubmit=e=>{
    e.preventDefault()
    const options={type:tomato?'pomodoro':controls.type.value,at:controls.at.value}
    for(const key in limits) options[key]=Number(controls[key].value)
    dispatch('timer',{op:'start',options})
  }
  $('#primary-time').onclick=()=>dispatch('timer',{op:({running:'pause',paused:'resume',due:'confirm'})[timer.status]})
  $('#secondary-time').onclick=()=>dispatch('timer',{op:timer.status==='due'?'snooze':'finish'})
  $('#cancel-time').onclick=()=>dispatch('timer',{op:'cancel'})
  function draw() {
    if(root.hidden || !timer) return
    const {options:p,stage,round,status,duration}=timer
    const left=remaining(timer,Date.now()),due=status==='due',paused=status==='paused'
    const [alarm,confirm]=message(timer)
    $('#dial').style.setProperty('--progress',Math.min(1,left/duration)*360+'deg')
    $('#dial').dataset.stage=stage
    $('#dial span').textContent=due?alarm:({focus:t('专注'),short:t('短休息'),long:t('长休息'),reminder:t('休息提醒')})[stage]
    $('#dial strong').textContent=formatTime(left)
    $('#dial small').textContent=paused?t('已暂停'):p.type==='pomodoro'?
      t('轮次')+' '+round+' / '+p.rounds:p.type==='every'?t('循环提醒'):t('单次提醒')
    $('#primary-time').textContent=due?confirm:paused?t('继续'):t('暂停')
    $('#secondary-time').hidden=paused
    $('#secondary-time').textContent=due?t('5 分钟后提醒'):t('提前结束本段')
    $('#cancel-time').hidden=due && (stage==='long'||(stage==='reminder' && p.type!=='every'))
  }
  const paint=state=>{
    if(!loaded && state.mode!=='loading') {load(state.plan);loaded=true}
    if(timer && !state.timer) load(state.plan)
    timer=state.timer
    form.hidden=!!timer
    $('#counting').hidden=!timer
    draw()
  }
  return {paint,draw}
}
