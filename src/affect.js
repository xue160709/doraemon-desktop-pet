import {growth,axes} from './growth.js'
import {localDay} from './chapters.js'
import {incidents} from './feelings.js'

// Only committed events enter this table. UI previews, notifications,
// physical moves of the cursor and the pet's own animation never train it.
const events={
  head:[8,-6], nose:[-4,12], bell:[6,12], hand:[5,3], belly:[7,7], foot:[4,9],
  jump:[5,14], drop:[0,4], sleep:[0,-18], wake:[0,14], boundary:[-32,38],
  soothe:[24,-20], reach:[3,-3], reconcile:[28,-24], settle:[8,-12],
  invite:[2,5], beatHead:[12,-4], beatBell:[14,14], beatDrop:[12,8], encore:[18,16],
  solo:[0,-5], recall:[18,8], change:[10,6], newCode:[14,9], start:[3,4],
  share:[20,9], wrap:[0,-4], keptShare:[24,8], feed:[18,-12], keep:[9,-8],
  nightWrap:[0,-5], map:[8,6], autoMap:[4,3], letter:[8,4],
  focus:[4,3], finish:[5,4], resume:[0,3], music:[4,7], hello:[5,6], curious:[0,3],
  together:[10,12], beside:[10,-12], solve:[10,-6], comfort:[10,-8],
  familiar:[10,5], explore:[10,8], planned:[10,6], improvise:[10,8],
  stroke:[10,-14], later:[0,-3], praise:[8,6], gift:[16,-6]
}
const reasons={
  alarmed:['nose','wake','drop'], playful:['bell','foot','belly','jump','together','beatBell','beatDrop','encore','improvise','music'],
  sharing:['share','keptShare','feed','keep','gift','letter'], relieved:['head','stroke','soothe','reconcile','settle','comfort','beside','beatHead'],
  familiar:['hello','recall','familiar'], thinking:['solve','map','curious','explore','newCode','change']
}
const ttl={alarmed:4,playful:20,sharing:30,relieved:15,familiar:8,thinking:8}
const tags={
  Dance:'E',Spin:'P',Whistle:'I',Wink:'I',Kiss:'F',Moved:'F',Bashful:'IF',Wave:'E',Bow:'J',
  Nod:'TJ',Explain:'TN',Laugh:'E',Shrug:'T',Proud:'J',Curious:'N',March:'J',Kick:'P',
  Balance:'P',Run:'E',Cheer:'E',Sulk:'I',Disagree:'T',LookAround:'S',Relief:'I',
  curious:'N',shy:'IF',cheerful:'E',quiet:'I',sleepy:'I',routine:'SJ',invent:'NP',
  affectionate:'F',practical:'T',company:'I',greeting:'E',welcome:'F',Bored:'NP',Lonely:'SF'
}
const high=new Set(['Dance','Cheer','Spin','Run','Laugh','Kick','March','cheerful','invent','greeting'])
const low=new Set(['Whistle','Bashful','Nod','Bow','Relief','shy','quiet','sleepy','company'])
const warm=new Set(['Wink','Moved','Kiss','Proud','affectionate','welcome'])
const sensitive=new Set(['Dance','Cheer','Kiss','Laugh','Spin','cheerful','affectionate','greeting','invent','welcome'])
const clamp=x=>Math.max(-100,Math.min(100,x))
// Daytime rest (+12, -12) lies inside the hysteresis band. Release a
// latched sign near that baseline even if it will never cross +/-8.
const band=(x,old,base=0)=>Math.abs(x)>=15?Math.sign(x):
  Math.abs(x-base)<.5?0:Math.abs(x)>8 && Math.sign(x)===old?old:0
export function affect(memory={},enabled=false,random=Math.random) {
  const today=memory.today??localDay, hour=memory.hour??(()=>new Date().getHours())
  const growthState=growth(today,memory.writeGrowth,enabled,enabled?memory.readGrowth?.():null)
  const episode=incidents()
  const baseline=()=>hour()>=23 || hour()<7 || resting?-32:-12
  let resting=false,clock=0,v=12,a=baseline(),vb=0,ab=band(a,0),reason='',until=0
  let pending=null,conflict=false,lastDecision=null,changed=false
  const last=new Map(),recent=[],repeats=new Map()
  const current=()=>episode.sample(clock,v,a)
  function advance(dt,rest=resting,paused=false) {
    resting=rest
    if(dt<=0) return
    const base=baseline()
    clock+=dt
    if(paused) episode.defer(dt)
    v=12+(v-12)*2**(-dt/150)
    a=base+(a-base)*2**(-dt/45)
    vb=band(v,vb,12);ab=band(a,ab,base)
    if(clock>=until) reason=''
    if(pending && clock>=pending.due) flush()
  }
  function flush() {
    if(pending && pending.day===today()) growthState.reward(pending.key)
    pending=null
  }
  function apply(key,scale=1) {
    const [dv,da]=events[key]
    v=clamp(v+dv*scale);a=clamp(a+da*scale)
    vb=band(v,vb);ab=band(a,ab)
    changed=true
    for(const [name,keys] of Object.entries(reasons)) if(keys.includes(key)) {
      reason=name;until=clock+ttl[name];break
    }
  }
  function event(key,id) {
    if(!Object.hasOwn(events,key)) return
    if(['music','hello','curious'].includes(key)) {
      if(clock-(last.get(key)??-Infinity)<600) return
      last.set(key,clock)
    }
    if(key==='boundary') {
      pending=null
      if(conflict) return
      episode.clear()
      conflict=true
    }
    if(['soothe','reconcile','settle'].includes(key)) {conflict=false;episode.clear()}
    if(['solve','comfort','beside','stroke','beatHead','beatBell','beatDrop','encore'].includes(key))
      episode.settle(clock)
    const credited=growthState.reward(key,id)
    if(key!=='praise' || credited) apply(key)
  }
  function tap(zone,ms,credit=true) {
    const prev=repeats.get(zone)
    const n=prev && ms-prev.ms<10000 && ms>=prev.ms?prev.n+1:0
    repeats.set(zone,{ms,n})
    if(n<3) apply(zone,2**-n)
    if(pending && ms-pending.ms>=3700) flush()
    if(!credit || conflict) return
    pending={key:pending?.key??zone,due:clock+3.7,ms,day:pending?.day??today()}
  }
  function weight(id,familiar=false) {
    const sample=current()
    const valence=sample?band(sample.v,vb):vb
    const arousal=sample?band(sample.a,ab):ab
    if((conflict || valence<0) && sensitive.has(id)) return 0
    let w=(id==='Bored' || id==='Lonely') ? .32 : 1
    if((arousal>0 && high.has(id)) || (arousal<0 && low.has(id)) || (valence>0 && warm.has(id))) w*=2
    if((id==='Sulk' || id==='Disagree') && valence<0) w*=2
    for(const tag of tags[id]??'') {
      const negative=axes[1].includes(tag)
      w*=1+(negative?-.006:.006)*growthState.traits[axes[+negative].indexOf(tag)]
    }
    if(familiar && growthState.bond[0]>=20) w*=1.5
    if(recent.includes(id)) w*=.35
    return w*(1+.1*growthState.level(id))
  }
  function choose(options,known,preview=false,preference) {
    // Bias one already eligible option. Mood vetoes, recent repeats, praise
    // and personality all keep their original relative weights.
    const weights=options.map(id=>weight(id,known===id)*(preference?.id===id?preference.factor:1))
    let cursor=random()*weights.reduce((a,b)=>a+b,0)
    const choice=options.find((_,i)=>(cursor-=weights[i])<0)??options[0]
    if(!preview) remember(choice)
    lastDecision={options,weights,choice}
    return choice
  }
  function remember(choice) {
    recent.push(choice)
    if(recent.length>2) recent.shift()
  }
  function mood(sample=current()) {
    if(sample?.settling && !conflict) return 'recovering'
    if(sample && sample.v<=-8) return sample.id
    if(conflict) return ab>0?'angry':'sulky'
    if(reason==='alarmed' && ab>0) return 'startled'
    if(vb<0) return ab>0?'angry':'sulky'
    if(reason==='thinking') return 'curious'
    if(vb>0) return ab>0?'joy':ab<0?'calm':'happy'
    return ab>0?'curious':ab<0?'relaxed':'neutral'
  }
  function idleFace() {
    const sample=current()
    if(sample && sample.v<=-8) return sample.face
    if(sample?.settling && !conflict) return 31
    if(conflict) return reason==='relieved' || ab<=0?36:26
    if(reason==='familiar' && growthState.bond[0]>=20) return 38
    if(reason==='thinking') return 40
    if(reason==='sharing' && growthState.bond[1]>=35) return 30
    if(reason==='relieved' && growthState.bond[1]>=35 && until-clock>12) return 35
    if(reason==='alarmed' && ab>0) return 14
    return {angry:11,sulky:6,joy:0,calm:1,happy:1,curious:8,neutral:-1,relaxed:-1}[mood()]??-1
  }
  function summary() {
    const bond=growthState.bond
    const sample=current()
    return {v:Math.round(sample?.v??v),a:Math.round(sample?.a??a),mood:mood(sample),
      cause:sample?.source??(conflict?'boundary':reason),conflict,feeling:sample?.id??null,settling:!!sample?.settling,
      traits:growthState.traits.map(x=>Math.round(x*10)/10),lean:growthState.lean,bond:[...bond],
      changed:changed || growthState.changed}
  }
  function clear() {
    growthState.clear()
    episode.clear()
    pending=null;conflict=false;changed=false;reason='';until=0
    v=12;a=baseline();vb=0;ab=band(a,0);lastDecision=null
    repeats.clear();last.clear();recent.length=0
  }
  return {advance,event,tap,choose,remember,weight,summary,idleFace,clear,
    feeling(id,source,hold){
      if(conflict && id!=='Irritated') return false
      return episode.start(id,source,clock,hold)
    },
    calm:seconds=>episode.settle(clock,seconds),
    dismiss:()=>episode.clear(),
    rememberGrowth:growthState.remember,canPraise:growthState.canPraise,refreshDay:growthState.refreshDay,
    get conflict(){return conflict},resolve(){conflict=false;episode.clear()},
    get bond(){return growthState.bond},get traits(){return growthState.traits},
    get decision(){return lastDecision},get clock(){return clock},
    get pace(){return 1-.0025*growthState.traits[0]}}
}
