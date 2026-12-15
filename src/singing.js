// Frame numbers in the 30 fps Sing take. Bridge the breath and the
// lower/raise sequence using the same raised poses for the hand and prop.
export function micBridge(seconds) {
  const frame=seconds*30
  if(frame>101 && frame<123) return bridge(101,123,(frame-101)/22)
  if(frame>205 || frame<32) return bridge(205,32,(frame<32?frame+35:frame-205)/67)
  return null
}
function bridge(start,end,t) {
  return {start:start/30,end:end/30,mix:t*t*(3-2*t)}
}

export function heldTrack(name) {
  return ['UpperArm_R','Forearm_R','Hand_R','StageMicRoot'].includes(name)
}
