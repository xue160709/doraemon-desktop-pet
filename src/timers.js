export const defaultPlan={type:'once',minutes:45,at:'15:00',focus:25,short:5,long:15,rounds:4}
export const limits={minutes:1440,focus:180,short:60,long:120,rounds:12}
const minute=60000
export function plan(input) {
  const p={...defaultPlan}
  if(['once','every','at','pomodoro'].includes(input?.type)) p.type=input.type
  if(typeof input?.at==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.at)) p.at=input.at
  for(const [key,max] of Object.entries(limits)) {
    if(Number.isInteger(input?.[key]) && input[key]>=1 && input[key]<=max) p[key]=input[key]
  }
  return p
}

export function nextTime(at,now) {
  const date=new Date(now)
  const [h,m]=at.split(':').map(Number)
  date.setHours(h,m,0,0)
  if(date.getTime()<=now) date.setDate(date.getDate()+1)
  return date.getTime()
}

export function remaining(timer,now) {
  if(!timer || timer.status==='due') return 0
  return timer.status==='paused' ? timer.left : Math.max(0,timer.end-now)
}

export function formatTime(ms) {
  const s=Math.max(0,Math.ceil(ms/1000))
  const pad=n=>String(n).padStart(2,'0')
  return (s>=3600?pad(Math.floor(s/3600))+':':'')+pad(Math.floor(s/60)%60)+':'+pad(s%60)
}

function run(options,stage,round,now,duration) {
  duration??=options[stage]*minute
  return {options,stage,round,status:'running',end:now+duration,duration}
}

// Advance only on confirmation. A sleeping computer cannot complete multiple
// focus sessions. The deadline survives a hidden pet, a paused clip and reloads.
export function timerStep(timer,op,now,settings) {
  if(!timer) {
    if(op!=='start') return null
    const p=plan(settings)
    if(p.type==='pomodoro') return run(p,'focus',1,now)
    return run(p,'reminder',1,now,p.type==='at'?nextTime(p.at,now)-now:p.minutes*minute)
  }
  const {stage,options:p,round,status}=timer
  if(op==='cancel') return null
  if(status==='running' && (op==='finish' || now>=timer.end)) return {...timer,status:'due'}
  if(op==='pause' && status==='running') return {...timer,status:'paused',left:remaining(timer,now)}
  if(op==='resume' && status==='paused') return {...timer,status:'running',end:now+timer.left}
  if(status!=='due') return timer
  if(op==='snooze') return {...run(p,stage,round,now,5*minute),snoozed:true}
  if(op!=='confirm') return timer
  if(stage==='focus') return run(p,round===p.rounds?'long':'short',round,now)
  if(stage==='short') return run(p,'focus',round+1,now)
  if(p.type==='every') return run(p,'reminder',1,now,p.minutes*minute)
  return null
}

export function restoreTimer(value,now) {
  if(!value || !['running','paused','due'].includes(value.status)) return null
  const {stage,round,end,duration,status,left}=value, p=plan(value.options)
  if(!Number.isSafeInteger(end) || end<1 || end>now+27*60*minute ||
     !Number.isInteger(round) || round<1 || round>p.rounds ||
     !Number.isInteger(duration) || duration<1 || duration>27*60*minute ||
     (status==='paused' && (!Number.isInteger(left) || left<=0 || left>duration)) ||
     !(p.type==='pomodoro' ? ['focus','short','long'].includes(stage) : stage==='reminder')) return null
  return timerStep({options:p,stage,round,end,duration,status,left,...(value.snoozed===true?{snoozed:true}:{})},'tick',now)
}

export function alarmSound(timer) {
  if(timer.stage==='reminder') return 'reminder'
  if(timer.stage==='short') return 'back'
  return timer.stage==='long' || timer.round===timer.options.rounds ? 'finish' : 'done'
}
