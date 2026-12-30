// Project the reveal from the animated pocket, even with the ordinary cursor.
// macOS can draw the prize on the native hand instead.
const lamp=(color,plus)=>`<path d="M9 42 28 23" stroke="${color}" stroke-width="12"/><path d="M11 40 22 29" stroke="#ffe477" stroke-width="5"/><circle cx="32" cy="18" r="15" fill="${color}"/><circle cx="32" cy="18" r="11" fill="#fff4ab"/><path d="M26 18h12${plus?'M32 12v12':''}" stroke="#284665" stroke-width="3"/>`
const icons={
  snack:'<ellipse cx="24" cy="29" rx="21" ry="11" fill="#a95820"/><ellipse cx="24" cy="25" rx="21" ry="11" fill="#612823"/><ellipse cx="24" cy="21" rx="22" ry="12" fill="#f4a43c"/><ellipse cx="24" cy="19" rx="19.5" ry="10" fill="#c96c21"/><path d="M12 17q4-4 10-4" stroke="#ffca79" stroke-width="3" fill="none"/>',
  lens:'<path d="M7 42 23 26" stroke="#254970" stroke-width="10"/><path d="M7 42 23 26" stroke="#ffba35" stroke-width="5"/><circle cx="29" cy="19" r="15" fill="#82dbef" stroke="#254970" stroke-width="4"/><path d="M20 18q1-6 7-7" stroke="white" stroke-width="4" fill="none"/>',
  grow:lamp('#e55360',true),shrink:lamp('#1686c2',false),
  pencil:'<path d="M3 45 7 31 33 5 43 15 17 41Z" fill="#f8b329"/><path d="m3 45 4-14 10 10Z" fill="#ffe0a8"/><path d="m3 45 2-7 5 5Z" fill="#244665"/><path d="m32 6 4-4q2-2 4 0l6 6q2 2 0 4l-4 4Z" fill="#ef6569"/><path d="m31 6 11 11" stroke="#becfde" stroke-width="5"/>',
  copter:'<path d="M24 15V38M18 39H30" stroke="#b87a16" stroke-width="7"/><path d="M24 15V37M18 38H30" stroke="#ffcd34" stroke-width="4"/><g class="propeller"><path d="M5 17 43 10" stroke="#af7312" stroke-width="8"/><path d="M5 15 43 8" stroke="#ffcd34" stroke-width="6"/></g><circle cx="24" cy="12" r="5" fill="#ffb824"/>',
  empty:'<path d="M15 15a10 10 0 1 1 16 8l-6 5v2M25 39v.2" fill="none" stroke="#315776" stroke-width="7"/>'
}
export function pocketPrize(actor){
  const el=document.createElement('div')
  el.id='pocket-prize';el.hidden=true;el.setAttribute('aria-hidden','true')
  actor.append(el)
  return (gesture,origin,native)=>{
    if(gesture?.type!=='pocket' || gesture.t<.26 || (native && gesture.prize!=='empty')){
      if(!el.hidden)el.hidden=true
      return
    }
    const {prize,t}=gesture
    if(el.dataset.prize!==prize){
      el.dataset.prize=prize
      el.innerHTML='<svg viewBox="0 0 48 48" stroke-linecap="round">'+icons[prize]+'</svg>'
    }
    const u=Math.min(1,(t-.26)/.49),out=Math.max(0,Math.min(1,(t-1.57)/.30))
    const rise=prize==='copter'?Math.max(0,Math.min(1,(t-1.05)/.52)):0
    const travel=1-(1-u)**3, arc=Math.sin(Math.PI*travel)
    const x=origin.x-origin.h*(.255*travel+.05*arc)*(1-rise*rise)
    const y=origin.y-origin.h*(.22*travel+.065*arc+.012*Math.sin(t*9)+.41*Math.sin(rise*Math.PI/2))
    el.style.transform=`translate(${x}px,${y}px) translate(-50%,-50%) rotate(${-18*arc}deg) scale(${(travel+.22*arc)*(1-out)})`
    if(el.hidden)el.hidden=false
  }
}
