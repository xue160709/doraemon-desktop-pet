// One physical pastry. Each transition belongs to the first frame that
// actually crosses the contact, never a selection, timeout or offline day.
const resume={
  whole:'SnackSplit',split:'SnackTaste',kept:'SnackOffer',packing:'SnackStow',
  wrapped:'SnackOpen',shared:'PaperBlank',empty:'PaperFold',eaten:'PaperOpen',
  marked:'PaperSketch',drawing:'PaperKeep'
}
const chain={
  SnackTake:'SnackSplit',SnackSplit:'SnackTaste',SnackTaste:'SnackOffer',
  SnackOffer:'SnackRetract',SnackRetract:'SnackStow',SnackOpen:'SnackOffer',
  PaperBlank:'PaperFold'
}
const contacts={
  'snack.whole':'whole','snack.split':'split','snack.eaten':'kept',
  'offer.withdraw':'packing','snack.store':'wrapped','snack.lift':'kept',
  'snack.share':'shared','paper.empty':'empty','paper.save':'paperSaved',
  'snack.finished':'eaten','drawing.offer':'drawing','map.point':'mapped'
}
export const snackTakes=[...new Set([...Object.keys(chain),...Object.values(chain),'SnackGive'])]
export const nightTakes=['SnackFinish','PaperOpen','PaperSketch','PaperKeep','PaperMap']

export function snackStory(saved,day,save,takes,outcome=()=>{}) {
  let item=null,at=Infinity,nightAt=Infinity
  const hasNight=nightTakes.every(id=>takes?.has(id))
  if(saved && Number.isInteger(saved.day) && saved.day<=day &&
     (Object.hasOwn(resume,saved.phase) || ['paperSaved','mapped'].includes(saved.phase))) {
    item={phase:saved.phase,day:saved.day,returned:saved.returned===true}
    if(saved.phase==='shared' && saved.gifted===true) item.gifted=true
    if(saved.drawn===true) item.drawn=true
    if(saved.watchDay===day) item.watchDay=day
  }
  const shot=(id,manual,story='snack')=>({id,manual,thread:'chapter',story})
  function first(today) {
    if(!item) return 'SnackTake'
    if(item.phase==='drawing' && today>item.day && takes.get('PaperMap')?.resumeFrom?.includes('drawing'))
      return 'PaperMap'
    if(item.phase==='paperSaved') return today>item.day && hasNight?'PaperMap':null
    if(item.phase==='mapped') return today>item.day?'SnackTake':null
    if(['wrapped','shared','eaten'].includes(item.phase) && today<=item.day) return null
    const id=resume[item.phase]
    return takes?.has(id)?id:null
  }
  const canWatch=today=>hasNight && item?.phase==='wrapped' && item.day===today &&
    item.watchDay!==today && !item.returned
  function watch(today,manual) {
    nightAt=Infinity
    if(!canWatch(today)) return
    at=Infinity
    return shot('Nod',manual,'watch')
  }
  function trigger(zone,clock,today) {
    const opening=first(today)
    if(!opening || (opening==='SnackTake' && zone!=='belly')) return
    // After a second missed offer keep the parcel, but stop asking.
    if(opening==='SnackOpen' && item.returned) return
    at=Math.min(at,clock+(opening==='SnackTake'?20:5))
  }
  function start(clock,today,manual=false) {
    if(!manual && clock>=nightAt) return watch(today,false)
    if(!manual && clock<at) return
    at=Infinity
    const id=first(today)
    if(id) return shot(id,manual,id==='PaperMap'?'map':'snack')
  }
  function advance(beat,scene,from,to,today) {
    for(const marker of scene.markers) {
      if(marker.at<=from || marker.at>to) continue
      const event=marker.event
      let phase=contacts[event]
      if(!phase) continue
      // The small bite in 07 leaves the large half intact. During 08 even
      // choosing to eat does not consume the large half before it disappears.
      if(event==='offer.withdraw' && beat.eat) continue
      if(event==='snack.finished' && (beat.story!=='watch' || !beat.eat)) continue
      if(event==='paper.empty' && beat.id==='PaperOpen') phase='marked'
      const fresh=phase==='whole'
      const returned=!fresh && (item?.returned===true || (event==='snack.lift' && beat.story!=='watch'))
      const drawn=!fresh && (item?.drawn || phase==='drawing')
      const watched=!fresh && (item?.watchDay===today || (beat.story==='watch' && event==='snack.lift'))
      item={phase,day:today,returned,...(drawn && {drawn:true}),...(watched && {watchDay:today})}
      save()
      // Only an authored contact can transfer ownership. Getting as far as
      // the choice or the retract animation never feeds the pet.
      if(event==='snack.share') outcome(returned?'keptShare':'share')
      if(event==='snack.finished') outcome('feed')
      if(event==='map.point') outcome(beat.manual?'map':'autoMap')
      if(event==='snack.store' && !beat.declined) outcome(beat.story==='watch'?(beat.keep?'keep':'nightWrap'):'wrap')
    }
  }
  function next(beat) {
    const {id,story}=beat
    if(story==='watch') {
      const next={Nod:'Yawn',Yawn:'Doze',Doze:'SnackOpen',SnackOpen:'SnackOffer',
        SnackOffer:'SnackRetract',SnackRetract:beat.eat?'SnackFinish':'SnackStow',
        SnackFinish:'Relief',SnackStow:'Relief'}[id]
      return next?{...beat,id:next}:null
    }
    if(story==='map') {
      const next={PaperMap:'Run',Run:item?.drawn?'Cheer':'LookAround',LookAround:'Nod'}[id]
      return next?{...beat,id:next}:null
    }
    const next=id==='PaperOpen'?'PaperSketch':id==='PaperSketch'?'PaperKeep':chain[id]
    return next?{...beat,id:next}:null
  }
  return {
    start,trigger,advance,next,watch,canWatch,
    scheduleWatch(clock,today){if(canWatch(today)) nightAt=Math.min(nightAt,clock+10)},
    canStart:today=>!!first(today),
    canGive:today=>item?.phase==='shared' && item.day===today && !item.gifted,
    gifted:()=>item?.gifted===true,
    giftDay:()=>item?.phase==='shared' && item.gifted?item.day:undefined,
    give() {
      if(item?.phase!=='shared' || item.gifted) return
      item.gifted=true
      save()
      outcome('gift')
    },
    saved:()=>item?{...item}:null,
    phase:()=>item?.phase??null,
    accept(beat,zone,side) {
      if(beat.id!=='SnackOffer') return
      if(beat.story==='watch') {
        if(zone==='belly' || zone==='hand') return {...beat,id:'SnackRetract',eat:zone==='belly',keep:zone==='hand'}
        return
      }
      // His left hand is on the viewer's right. Touching the empty hand
      // or dragging the pet cannot accept the offered half.
      if(zone==='snack' || (zone==='hand' && side==='L')) return shot('SnackGive',beat.manual)
    },
    reset(){at=nightAt=Infinity},
    clear(){item=null;at=nightAt=Infinity}
  }
}
