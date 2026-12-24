import {freshness} from './moments.js'

// Cues only borrow time from existing clips. No moving a hand contact, adding
// another beat, or entering the gift / map story from a practice scene.
export function cueWindow(beat,move,practice) {
  const marker=event=>move.markers?.find(m=>m.event===event)?.at
  const span=(key,from,to)=>Number.isFinite(from) && to>from?{key,from,to}:null
  switch(move.id) {
    case 'SulkPeek':
      if(beat.story==='peace') return span('peace',marker('eyes.peek'),marker('turn.away'))
      break
    case 'PaperMap':
      if(beat.story==='map') return span('clue',marker('map.point'),marker('map.lower'))
      break
    case 'PointClue':
      if(beat.story==='choice') return span('clue',marker('map.point'),marker('map.ask'))
      break
    case 'PaperBlank':
      if(beat.story==='snack') return span('gift',marker('paper.empty'),move.duration)
      break
    case 'PaperFold':
      if(beat.thanks) return span('thanks',0,marker('paper.fold'))
      break
    case 'Jump':
      if(practice?.result==='solo') return span('show',move.duration-.6,move.duration)
      break
    case 'TapWait':
      if(practice?.result==='partner') return span('show',marker('wait.open')-.62,marker('wait.open'))
      break
    case 'Bored':
      if(beat.source==='routine') return span('Bored',marker('bored.plant'),move.duration)
      break
    case 'Lonely':
      if(beat.source==='memory') return span('Lonely',marker('alone.breathe'),marker('alone.recover'))
      break
  }
}

// Resolve at the marker, before paper.empty replaces the saved parcel. The
// early glance and the later offer belong to the same real disagreement.
export function recallCue(window,beat,move,mood,memory,giftDay) {
  const {key,from,to}=window
  const [known,trust,attachment]=mood.bond
  const [outgoing,,feeling]=mood.traits
  const trusted=known>=10 && trust>=35
  const familiar=known>=20
  const tense=mood.v<-8 || mood.a>42
  let row
  if(key==='gift') {
    const strength=freshness(giftDay,memory.today(),7)
    if(!strength) return
    row={strength,result:'gift'}
  } else if(key==='thanks') {
    row=beat.thanks
    if(!freshness(row.day,memory.today(),7)) return
  } else {
    row=memory.read(key)
    if(!row || row.shown || (key==='show' && row.strength!==1)) return
    if(move.id==='PointClue' && beat.key!==row.result) return
  }
  const {strength,result}=row
  if(key==='gift') beat.thanks={strength,result,day:giftDay}
  // An outgoing, feeling-led friend holds eye contact a little longer.
  // A brief acknowledgment is still possible before the two are close.
  const hold=familiar?Math.max(.2,Math.min(.4,.3+(outgoing+feeling)/1200)):.17
  return {key,from,to,result,strength,hold,trusted,familiar,close:trusted && attachment>=20,tense,day:row.day,
    lookUp:move.id==='PaperMap'?move.markers.find(m=>m.event==='look.up')?.at:null}
}

// The prompt can precede the actual glance. If he is stopped before looking
// up, that scene must not consume today's opportunity to recognize someone.
export function presentCue(cue,beat,t,memory) {
  if(cue.displayed || !memoryFace(cue,t)) return true
  if(cue.key!=='gift' && cue.key!=='thanks' && !memory.show(cue)) return false
  if(cue.key==='peace' && cue.trusted && cue.strength===1 && cue.result!=='head')
    beat.item.preferredSide=cue.result
  cue.displayed=true
  return true
}

const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{const s=clamp(x);return s*s*(3-2*s)}

// Return a face preset, a few local adjustments and a blending weight. The
// renderer mixes only facial bones and morph targets with the authored pose.
export function memoryFace(cue,t) {
  if(!cue || t<cue.from || t>=cue.to) return
  const {key,result,strength,hold,trusted,familiar,close,tense,from,to,lookUp}=cue
  const soft=strength===.5
  const start=t-from
  function glance(index,params,at,length,peak=.86) {
    const u=(start-at)/length
    if(u<=0 || u>=1) return
    const weight=peak*(soft?.74:1)*smooth(u/.27)*smooth((1-u)/.32)
    return {index,params,weight}
  }
  const warm=close?.46:trusted?.27:.12
  if(key==='peace') {
    const head=result==='head'
    return glance(36,{lookX:head?0:result==='L'?.97:-.97,lookY:head?.94:-.72,
      open:.03,smile:head?-.08:-.45,brow:head?.08:.29,blinkL:.06,blinkR:.06},.05,.96*strength)
  }
  if(key==='clue') {
    const solve=result==='solve'
    const lift=lookUp==null?0:lookUp-from
    if(solve && start<lift)
      return glance(40,{lookX:.96-1.55*smooth(start/.52),lookY:-.94,open:.04,brow:-.24},0,lift*strength)
    if(solve && !tense) return glance(16,{lookX:familiar?.12:.46,lookY:familiar?.12:-.43,
      blinkL:.34,blinkR:.28,blush:warm},lift,Math.min(to-from-lift,.59)*strength)
    // Soften the brows first. Never turn a still-tense reaction into a grin.
    return glance(31,{lookX:0,lookY:familiar?.23:-.28,blinkL:.09,blinkR:.09,iris:.44,
      arc:.48,blush:warm,smile:tense?.02:.68,brow:-.16},lift,(hold+.18)*strength)
  }
  if(key==='show') {
    if(result==='solo' && !tense) return glance(16,{lookX:.08,lookY:.12,blush:warm},0,to-from)
    return glance(1,{lookX:0,lookY:familiar?.45:.12,iris:.56,brow:-.12,
      smile:tense?.05:.7,blush:warm},0,hold+.18)
  }
  if(key==='gift')
    return glance(1,{lookX:.85,lookY:-.91,smile:.23,iris:.48},0,(to-from)*strength,.95)
  if(key==='thanks')
    return glance(trusted?30:1,{lookX:.05,lookY:.25,tears:0,open:.07,
      blush:warm,smile:tense?.13:.87,iris:trusted?.84:.25},0,.6*strength)
  if(key==='Bored' || key==='Lonely') {
    const hand=result==='hand',stroke=result==='stroke'
    const blink=stroke?smooth((start-.06)/(.25*strength)):.06
    return glance(31,{lookX:hand?.87:0,lookY:hand?-.75:stroke?.06:.95,
      blinkL:blink,blinkR:blink,arc:stroke?.67:.32,smile:.37,blush:warm},.06,.94*strength,stroke?1:.86)
  }
}
