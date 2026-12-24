// Only the pet owns this record. Keep outcomes and daily totals, never a log
// of touches, screen contents, application names or individual timestamps.
export const axes=['ENFJ','ISTP']
const initial=[0,0,15,0], firstBond=[0,20,5], limits=[6,4,3]
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const number=(n,fallback,a,b)=>Number.isFinite(n)?clamp(n,a,b):fallback
const vector=(v,fallback,a,b)=>fallback.map((f,i)=>number(v?.[i],f,a,b))
const zero=[0,0,0,0]

// One affirmative choice on either side gives equal relationship credit.
// The final string is the optional evidence. A repeated letter is two votes.
const rewards={
  head:[1,1,0], bell:[1,0,0], hand:[1,0,0], belly:[1,0,0], foot:[1,0,0], jump:[1,0,0],
  stroke:[1,1,1], beatHead:[2,1,1,'F'], beatBell:[2,1,1,'E'], beatDrop:[2,1,1,'P'],
  encore:[2,1,2,'E'], recall:[3,1,2,'SJ'], change:[1,0,1], newCode:[2,1,1,'NP'],
  share:[2,2,2,'F'], keptShare:[3,2,2,'FS'], feed:[2,2,2,'FF'], keep:[2,1,1,'J'],
  map:[2,0,1,'N'], letter:[1,0,1], gift:[2,2,2,'F'], praise:[1,0,1],
  together:[2,1,1,'EE'], beside:[2,1,1,'II'], solve:[2,2,1,'TT'], comfort:[2,2,1,'FF'],
  familiar:[2,1,1,'SS'], explore:[2,1,1,'NN'], planned:[2,1,1,'JJ'], improvise:[2,1,1,'PP']
}
export const praiseable=['Dance','Spin','Whistle','Cheer','Jump','Run','March','Kick','Balance','Laugh','Explain','Bow','Wink','Proud','Kiss','Wave','Bashful','Curious','Nod','Moved','Shrug']
const fresh=day=>({day,earned:[0,0,0],counts:{},votes:[...zero]})
function restore(raw,today) {
  const saved=raw?.version===1?raw:null
  const base=vector(saved?.base,initial,-85,85)
  const bond=vector(saved?.bond,firstBond,0,100)
  const days=[]
  if(Array.isArray(saved?.days)) for(const d of saved.days.slice(-7)) {
    if(!Number.isInteger(d?.day) || d.day>today || d.day<today-6 || d.day<=days.at(-1)?.day) continue
    const row=fresh(d.day)
    row.votes=vector(d.votes,zero,-16,16).map(Math.trunc)
    if(d.day===today) {
      row.earned=limits.map((max,i)=>Math.trunc(number(d.earned?.[i],0,0,max)))
      for(const key of Object.keys(rewards)) if(d.counts?.[key])
        row.counts[key]=Math.trunc(number(d.counts[key],0,0,2))
    }
    days.push(row)
  }
  const likes={}
  for(const id of praiseable) {
    const like=saved?.likes?.[id]
    if(Number.isInteger(like?.day) && like.day<=today && like.day>today-21 && like.level>0)
      likes[id]={day:like.day,level:Math.trunc(number(like.level,0,0,3))}
  }
  return {version:1,base,bond,days,likes,lean:typeof saved?.lean==='string' && /^[EI-][NS-][FT-][JP-]$/.test(saved.lean)?saved.lean:'----'}
}
function project(record) {
  const row=record.days.at(-1)
  return record.base.map((v,i)=>{
    if(!row?.votes[i] || record.days.filter(d=>d.votes[i]!==0).length<3) return v
    const net=clamp(row.votes[i],-3,3)
    return clamp(v+.5*net*(1-Math.sign(net)*v/100),-85,85)
  })
}
function letters(traits,previous) {
  return traits.map((v,i)=>{
    const pole=axes[Number(v<0)][i]
    return Math.abs(v)>=15 || (previous[i]===pole && Math.abs(v)>8)?pole:'-'
  }).join('')
}

export function growth(today,write,enabled=false,raw=null) {
  let record,traits,dirty=false
  function reset(saved) {
    const day=today()
    // Project the last active day before pruning a long absence. A long
    // break never erases the last update or manufactures new evidence.
    const last=Array.isArray(saved?.days)?saved.days.at(-1)?.day:null
    record=restore(saved,Number.isInteger(last) && last<=day?last:day)
    traits=project(record)
    record.lean=letters(traits,record.lean)
    dirty=!!(record.days.length || traits.some((v,i)=>v!==initial[i]) ||
      record.bond.some((v,i)=>v!==firstBond[i]) || Object.keys(record.likes).length)
    roll(day)
  }
  function roll(day) {
    const prior=record.days.at(-1)
    let changed=false
    if(prior && prior.day!==day) {
      changed=true
      record.base=[...traits]
      record.days=record.days.filter(d=>d.day<day && d.day>=day-6)
      // Prior days need only their axis totals. No replay of old choices.
      for(const d of record.days) { d.counts={}; d.earned=[0,0,0] }
      record.days.push(fresh(day))
    }
    for(const id of Object.keys(record.likes)) if(!level(id,day)) {
      delete record.likes[id]
      changed=true
    }
    return changed
  }
  function level(id,day=today()) {
    const like=record.likes[id]
    return like && day>=like.day?Math.max(0,like.level-Math.floor((day-like.day)/7)):0
  }
  function persist() {
    if(enabled) write?.(dirty?structuredClone(record):null)
  }
  function canPraise(id) {
    const day=today(),row=record.days.at(-1)
    return praiseable.includes(id) && record.likes[id]?.day!==day &&
      (row?.day!==day || (row.counts.praise??0)<2)
  }
  function reward(key,id) {
    if(!Object.hasOwn(rewards,key)) return false
    const day=today()
    roll(day)
    let row=record.days.at(-1)
    if(row?.day!==day) {row=fresh(day);record.days.push(row)}
    const n=row.counts[key]??0
    if(n>=2) return false
    if(key==='praise') {
      if(!canPraise(id)) return false
      record.likes[id]={day,level:Math.min(3,level(id,day)+1)}
    }
    row.counts[key]=n+1
    const reward=rewards[key]
    limits.forEach((max,i)=>{
      const add=Math.min(reward[i],max-row.earned[i],100-record.bond[i])
      row.earned[i]+=add
      record.bond[i]+=add
    })
    const votes=reward[3]??''
    for(const letter of votes) {
      if(n && votes.indexOf(letter)!==votes.lastIndexOf(letter)) continue
      const sign=axes[0].includes(letter)?1:-1
      row.votes[axes[Number(sign<0)].indexOf(letter)]+=sign
    }
    // Recompute from the day-start base, so reloading or clicking again
    // cannot apply the same daily delta twice.
    traits=project(record)
    record.lean=letters(traits,record.lean)
    dirty=true
    persist()
    return true
  }
  reset(enabled?raw:null)
  // Remove expired rows on reopening, even if there is no new interaction.
  if(enabled && raw?.version===1 && JSON.stringify(raw)!==JSON.stringify(record)) persist()
  return {
    reward,level,canPraise,
    refreshDay(){if(roll(today())) persist()},
    get traits(){return traits},get bond(){return record.bond},
    get lean(){return record.lean},get changed(){return dirty},
    remember(on){enabled=on; if(on) persist(); else write?.(null)},
    clear(){reset(null);write?.(null)}
  }
}
