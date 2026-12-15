// A reminder belongs to one request in one session. Parallel tasks, late
// tool results and the instant ACK of an async question are independent.
export const agents=['codex','claude','antigravity','deepseek']
export const chats=['wechat','feishu']
export const sources=[...agents,...chats,'music']
const priority={question:0,approval:1,failed:2,unread:3,finished:4,cancelled:5,working:6,playing:7}
const waits=new Set(['question','approval'])
const terminal=new Set(['failed','finished','cancelled'])
export function selectedSources(list) {
  return sources.filter(s=>Array.isArray(list) && list.includes(s))
}
export const waiting=item=>waits.has(item.kind)
export const reminder=item=>waiting(item) || ['failed','unread','finished'].includes(item.kind)

// One cue for a batch of requests, including arrivals behind a pending
// question. A rerender, expanding the bubble or changing focus stays silent.
export function aiChimes(){
  let seen=new Set()
  return (items,enabled)=>{
    const pending=items.filter(waiting)
    const token=item=>item.key+'|'+item.at+'|'+item.kind
    const fresh=pending.find(item=>!item.snoozed && !seen.has(token(item)))
    seen=new Set(pending.map(token))
    if(enabled && fresh) return fresh.kind==='question'?'aiask':'aiapprove'
  }
}

export function activityBook() {
  const sessions=new Map(), messages=new Map(), closed=new Map()
  let active=[],status={}, song=null, lastPlayer=null,previews=false
  function select(list,allowPreviews=false) {
    active=selectedSources(list)
    previews=allowPreviews===true && active.some(s=>agents.includes(s))
    for(const [key,row] of sessions) if(!active.includes(row.source)) sessions.delete(key)
    if(!previews) for(const row of sessions.values()) for(const item of row.pending.values()) delete item.excerpt
    for(const key of messages.keys()) if(!active.includes(key)) messages.delete(key)
    for(const [key,item] of closed) if(!active.includes(item.source)) closed.delete(key)
    for(const key of Object.keys(status)) if(!active.includes(key)) delete status[key]
    if(!active.includes('music')) song=lastPlayer=null
  }

  // A late copy of PreToolUse must not resurrect an answered or dismissed
  // request. Compare timestamps because AGY and some permissions reuse IDs.
  function remember(key,source,at) {
    if(closed.get(key)?.at>=at) return
    closed.delete(key)
    closed.set(key,{source,at})
    if(closed.size>512) closed.delete(closed.keys().next().value)
  }
  function event({source,session,request,kind,at,excerpt,background}) {
    if(!agents.includes(source) || !active.includes(source) || !session || !Number.isFinite(at)) return
    const key=source+'/'+session,requestKey=key+'/'+request
    let row=sessions.get(key)
    const child=source==='codex' && background===true
    if(child && !row && ['work','start','finished','cancelled'].includes(kind)) return
    if(child && row) row.background=true
    const ask=kind==='asyncQuestion' || waits.has(kind)
    const snippet=previews && (kind==='asyncQuestion'||kind==='question') && typeof excerpt==='string'
      ?Array.from(excerpt).slice(0,72).join(''):undefined
    if(ask && closed.get(requestKey)?.at>=at) return
    if(kind==='resolved' || kind==='resultReady') {
      const item=row?.pending.get(request)
      if(kind==='resultReady' && item?.async) return
      if(item && at>=item.at) row.pending.delete(request)
      if(item || (kind==='resolved' && source!=='antigravity')) remember(requestKey,source,at)
      return
    }
    if(!row) {
      if(['reply','continued'].includes(kind)) return
      if(sessions.size>=128) {
        const oldest=[...sessions.values()].filter(x=>!x.pending.size).sort((a,b)=>a.at-b.at)[0]
        if(!oldest) return
        sessions.delete(oldest.key)
      }
      row={source,session,key,background:child,kind:'working',at,pending:new Map(),until:0}
      sessions.set(key,row)
    }
    const pending=row.pending
    const match=pending.get(request)
    if(ask && match && (match.kind==='question' || kind==='approval')) {
      if(kind==='asyncQuestion') match.async=true
      if(snippet) match.excerpt=snippet
      return
    }
    if(kind==='continued') {
      if(match) match.async=true
      return
    }
    if(at<row.at && !(ask && row.kind==='working')) return
    if(kind==='reply') {
      // Some Codex clients provide a user message without a call ID.
      // Only use that fallback when there is exactly one async question.
      const questions=[...pending].filter(([,item])=>item.async && source==='codex' && at>=item.at)
      if(questions.length===1) {
        const [id,item]=questions[0]
        pending.delete(id)
        remember(item.key,source,at)
      }
      return
    }
    if(terminal.has(kind)) {
      for(const [id,item] of pending) if(!item.async || kind==='cancelled') {
        pending.delete(id)
        remember(item.key,source,at)
      }
      if(terminal.has(row.kind) && at-row.at<3000 && (row.kind===kind || row.kind==='failed')) return
      row.kind=kind;row.at=at;row.until=0
      return
    }
    if(kind==='start') {
      for(const [id,item] of pending) if(!item.async) {
        pending.delete(id)
        remember(item.key,source,at)
      }
    }
    if(['start','work','question','asyncQuestion','approval'].includes(kind)) {
      row.kind='working';row.at=Math.max(at,row.at);row.until=0
    }
    if(ask && (match || pending.size<32)) {
      const type=kind==='approval'?'approval':'question'
      pending.set(request,{source,session,key:requestKey,kind:type,at,until:0,async:kind==='asyncQuestion',excerpt:snippet})
    }
  }
  function ingest(sample,now) {
    if(sample.status) status=Object.fromEntries(active.filter(s=>s in sample.status).map(s=>[s,sample.status[s]]))
    for(const e of sample.events??[]) event(e)
    for(const source of chats) {
      if(!active.includes(source) || !sample.status) continue
      const n=sample.badges?.[source], old=messages.get(source)
      if(n===0 || !['ready','flash'].includes(status[source])) {messages.delete(source);continue}
      if(!Number.isInteger(n)) continue
      if(!old || (n>old.count && now-old.at>=12000) || (status[source]==='flash' && now-old.at>=30000)) {
        messages.set(source,{source,session:'',key:source,kind:'unread',at:now,count:n,until:0})
      } else old.count=n
    }
    // Ignore a short sound and avoid re-triggering on every sample.
    if('player' in sample || sample.status) {
      const player=active.includes('music')?sample.player:null
      if(!player || song?.player!==player) song=null
      if(player && !song && player===lastPlayer) song={key:'music',source:'music',kind:'playing',player,at:now}
      lastPlayer=player
    }
    for(const [key,row] of sessions) {
      if(row.pending.size) continue
      const ttl=row.kind==='working'?6*3600000:row.kind==='failed'?3600000:120000
      if(now-row.at>ttl) sessions.delete(key)
    }
  }

  function entries(now) {
    const items=[...messages.values()]
    for(const s of sessions.values()) {
      if(s.pending.size) {
        // Automatic permission checks often close in the same batch.
        for(const p of s.pending.values()) if(p.kind!=='approval' || now-p.at>=2500) items.push(p)
      } else if(!s.background || s.kind==='failed') items.push(s)
    }
    if(song) items.push(song)
    return items.sort((a,b)=>priority[a.kind]-priority[b.kind] || a.at-b.at)
  }
  function snapshot(now) {
    const items=entries(now).map(({key,source,session,kind,at,count,player,until,excerpt})=>
      ({key,source,session,kind,at,count,player,snoozed:until>now,...(previews && excerpt?{excerpt}:{})}))
    const notice=items.find(item=>!item.snoozed && reminder(item) &&
      (waiting(item) || now-item.at<(item.kind==='failed'?20000:8000)))
    return {active:[...active],status:{...status},items,previews,notice}
  }
  function dismiss(key,now,later=false) {
    const item=entries(now).find(x=>x.key===key)
    if(!item) return
    if(later){item.until=now+300000;return}
    if(item.kind==='unread') {item.until=Infinity;return}
    const row=sessions.get(item.source+'/'+item.session)
    if(!row) return
    if(waiting(item)) {
      remember(item.key,item.source,now)
      for(const [id,p] of row.pending) if(p===item) row.pending.delete(id)
      if(!row.pending.size && row.kind==='working') sessions.delete(row.key)
    } else sessions.delete(row.key)
  }
  return {select,ingest,snapshot,dismiss}
}

// Serial reads: reconfiguring while a native probe is in flight must not
// re-enable a revoked source or briefly redisplay its old notifications.
export function activityMonitor(read,apply,book=activityBook()) {
  let enabled=[],revision=0,inFlight=null,timer,previews=false
  const show=()=>apply(book.snapshot(Date.now()))
  async function poll() {
    if(inFlight) return
    inFlight=new Set(enabled)
    const token=revision
    let sample
    try {sample=await read(enabled,previews)} catch {
      sample={status:Object.fromEntries(enabled.map(s=>[s,'unavailable']))}
    }
    const kept=inFlight
    inFlight=null
    if(token!==revision) {
      // File events are consumed once. Preserve events from subscriptions
      // that stayed enabled throughout this read, even after other toggles.
      // Never replay text from a previous disclosure preference.
      book.ingest({events:sample?.events?.filter(e=>kept.has(e.source)).map(({excerpt,...event})=>event)},Date.now())
      show()
      return poll()
    }
    book.ingest(sample??{},Date.now())
    show()
    if(enabled.length) timer=setTimeout(poll,1800)
  }
  return {
    select(list,allowPreviews=false) {
      clearTimeout(timer)
      revision++
      enabled=selectedSources(list)
      previews=allowPreviews===true && enabled.some(s=>agents.includes(s))
      if(inFlight) for(const s of inFlight) if(!enabled.includes(s)) inFlight.delete(s)
      book.select(enabled,previews);show();poll()
    },
    dismiss(key,later){book.dismiss(key,Date.now(),later);show()}
  }
}
