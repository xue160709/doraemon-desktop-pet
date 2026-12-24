import {neutral} from '../../face-rig.js'
import {smooth} from '../../geometry.mjs'
import {faceAt,idle} from '../faces.js'

// Named independently of the numbered expression bank. The resting pupil,
// tear bead, lid edges and lip shapes all belong to the supplied rig.
export const negativeExpressions=[
  ['悲伤',{open:0,smile:-1,width:-.25,brow:-.86,iris:.72,tears:1,lookY:-.37,lookX:-.14}],
  ['沮丧',{open:.18,smile:-.91,width:-.38,brow:-.65,blinkL:.23,blinkR:.23,lookY:-.97,iris:-.18}],
  ['无聊',{open:0,smile:-.69,width:-.46,crook:.075,blinkL:.645,blinkR:.645,lookX:.87,lookY:-.2,iris:-.16}],
  ['焦虑',{open:.24,smile:-.95,round:.37,width:-.28,brow:-.75,bias:.095,lookX:-.78,lookY:.35,iris:-.23,blush:.17}],
  ['恐惧',{open:.86,round:.79,smile:-1,brow:-.71,lookY:.24,iris:-1,width:-.17}],
  ['烦躁',{open:0,smile:-.84,width:-.62,crook:-.24,blinkL:.16,blinkR:.3,brow:.75,bias:.07,lookX:-.86,lookY:.08,blush:.43}],
  ['失望',{open:0,smile:-.98,width:-.13,crook:-.15,lookX:-.51,lookY:-.68,brow:-.68,bias:.12,iris:.43}],
  ['孤独',{open:0,smile:-.77,width:-.38,lookX:.94,lookY:.21,iris:-.3,blinkL:.22,blinkR:.22}]
].map(([label,f])=>[label,Object.freeze({...neutral,...f})])
export const [sad,low,bored,tense,scared,cross,letDown,alone]=negativeExpressions.map(([,f])=>f)
export const still={open:0,smile:.18,width:-.27}
export const calm={open:0,smile:.46,width:-.23,lookY:.06}
export {idle}

// Partial brow weights can leave an isolated line over a white. Change the
// lid slope under a blink. Keep the pupils and the mouth on separate beats.
export function actFace(s,keys,blinks,windows=[]){
  const f=faceAt(s,keys,...blinks)
  f.brow=0;f.bias=0
  for(const [start,end,style] of windows){
    const weight=smooth(start-.03,start+.03,s)*(1-smooth(end-.03,end+.03,s))
    f.brow+=weight*style.brow
    f.bias+=weight*style.bias
  }
  return f
}
