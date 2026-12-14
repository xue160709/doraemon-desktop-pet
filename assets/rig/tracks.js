import {smooth} from './geometry.mjs'

const {PI}=Math
const tau=2*PI
// Local, monotone cubic Hermite tracks. Time is normalized per clip.
// The tangent vanishes at direction changes, so an eyelid or planted
// foot never overshoots just because two beats are close together.
function track(t,keys){
  const last=keys.length-1
  if(t<=keys[0][0])return keys[0].slice(1)
  if(t>=keys[last][0])return keys[last].slice(1)
  let i=0
  while(i<last-1&&t>keys[i+1][0])i++
  const h=keys[i+1][0]-keys[i][0],u=(t-keys[i][0])/h,v=1-u
  const slope=(j,k)=>(keys[j+1][k]-keys[j][k])/(keys[j+1][0]-keys[j][0])
  const tangent=(j,k)=>{
    if(!j||j===last)return 0
    const a=slope(j-1,k),b=slope(j,k)
    return a*b<=0?0:2*a*b/(a+b)
  }
  return keys[i].slice(1).map((a,k)=>{
    const b=keys[i+1][k+1]
    return a+(b-a)*u*u*(3-2*u)+u*v*h*(v*tangent(i,k+1)-u*tangent(i+1,k+1))
  })
}
const mirrored=([x,y,z])=>[x,-y,-z]
const arms=(l,e=[0,0,0])=>({UpperArm_L:l,UpperArm_R:mirrored(l),Forearm_L:e,Forearm_R:mirrored(e)})
const both=blink=>({blinkL:blink,blinkR:blink})
const blink=(t,...events)=>Math.max(0,...events.map(([c,width=.043])=>1-smooth(.003,width,Math.abs(t-c))))
const speech=(t,keys)=>track(t,keys)[0]
const still=[0,0,0,0]
export {track,mirrored,arms,both,blink,speech,still,tau}
