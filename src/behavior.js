export const defaults = {
  size:256, xlWidth:640, autonomous:true, gaze:true, sound:true, effects:true
}
export const widths = [192,256,320,640]
export const selectedWidth = state=>state.size===640 ? state.xlWidth : state.size

export function preferences(saved) {
  const values = {...defaults}
  for(const key in defaults) {
    const valid = key==='size' ? widths.includes(saved?.size) :
      key==='xlWidth' ? saved?.xlWidth>=480 && saved.xlWidth<=960 &&
        Number.isInteger(saved.xlWidth) && saved.xlWidth%16===0 :
      typeof saved?.[key]==='boolean'
    if(valid) {
      values[key] = saved[key]
    }
  }
  return values
}

export const zones = {
  head:['Wink','Bashful','Kiss','Moved'],
  nose:['Sneeze','Startle','Sulk'],
  bell:['Cheer','Dance','Spin','Whistle'],
  hand:['Wave','Bow','Nod','Explain'],
  belly:['Laugh','Shrug','Proud','Curious'],
  foot:['March','Kick','Balance','Run']
}
const peaceful = ['LookAround','Curious','Nod','Whistle','Wink','Relief','Wave','Proud','Yawn','Doze']

export function companion(catalog, initial, random=Math.random) {
  const {moves,faces} = catalog
  const byId = new Map(moves.map((m,i)=>[m.id,i]))
  const state = {
    ...preferences(initial), mode:'idle', index:byId.get('Wave'), elapsed:0,
    serial:0, face:-1, paused:false, sequence:false
  }
  let lastZone='', count=0, idleTime=0, idleDelay=0, lastIdle=-1, taps=[]
  function rest() {
    idleTime = 0
    idleDelay = 33+random()*27
  }
  function begin(mode) {
    state.serial++
    state.mode = mode
    state.elapsed = 0
    state.paused = false
    state.sequence = false
    rest()
  }
  function play(index,sequence=false) {
    if(!Number.isInteger(index) || !moves[index]) return
    begin('playing')
    state.index = index
    state.sequence = sequence
  }
  function act(id) { play(byId.get(id)) }
  function touch(zone,now) {
    if(state.mode==='sleep') { act('Startle'); taps=[]; return }
    if(!Object.hasOwn(zones,zone)) return
    taps.push(now)
    taps = taps.filter(t=>now-t<3700)
    if(taps.length>=4) {
      act('Angry')
      taps=[]
      return
    }
    count = lastZone===zone ? count+1 : 0
    lastZone = zone
    const choices = zones[zone]
    act(choices[count%choices.length])
  }
  function command({type,value}) {
    rest()
    switch(type) {
      case 'play': play(value); break
      case 'next': play((state.index+1)%moves.length,state.sequence); break
      case 'pause':
        if(state.mode==='playing') state.paused=!state.paused
        else if(state.mode==='sleep') act('Startle')
        else play(state.index)
        break
      case 'stop': begin('idle'); break
      case 'sleep': state.mode==='sleep' ? act('Startle') : begin('sleep'); break
      case 'random': play((state.index+1+Math.floor(random()*(moves.length-1)))%moves.length); break
      case 'sequence':
        if(state.sequence) state.sequence=false
        else play(0,true)
        break
      case 'face':
        if(!Number.isInteger(value) || value < -1 || value >= faces.length) break
        if(state.mode==='sleep') begin('idle')
        state.face = state.face===value ? -1 : value
        break
      case 'set': Object.assign(state,preferences({...state,...value})); break
    }
  }
  function tick(dt, pocketOpen=false) {
    if(state.paused) return
    if(state.mode==='idle') {
      if(!state.autonomous || pocketOpen) return
      idleTime+=dt
      if(idleTime>=idleDelay) {
        let choice = Math.floor(random()*peaceful.length)
        if(choice===lastIdle) choice=(choice+1)%peaceful.length
        lastIdle=choice
        act(peaceful[choice])
      }
      return
    }
    if(state.mode!=='playing') return
    state.elapsed+=dt
    if(state.elapsed>=moves[state.index].duration) {
      if(state.sequence && state.index+1<moves.length) play(state.index+1,true)
      else begin('idle')
    }
  }
  rest()
  return {state,command,tick,act,touch,rest,drag:()=>begin('drag'),drop:()=>act('Balance')}
}
