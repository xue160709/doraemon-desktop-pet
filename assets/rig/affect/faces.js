import {neutral} from '../face-rig.js'
import {blink, track} from '../tracks.js'

// These are independent presets. No mutation of the base face registry and
// no cheek scaling or head deformation. Iris is the existing pupil control.
export const affectExpressions=[
  ['舒服',{open:.24,smile:.94,width:-.55,blinkL:1,blinkR:1,arc:.96,blush:.45,lookY:.35}],
  ['气消一半',{open:0,smile:-.76,width:-.44,crook:-.21,lookX:.85,lookY:-.16,brow:.67,bias:-.035,iris:.15,blush:.16}],
  ['专心听',{open:0,smile:.43,width:-.36,lookY:.13,iris:.54}],
  ['认出你',{open:.57,smile:1,round:.09,width:-.13,lookY:.19,iris:.94,blush:.37}],
  ['小失落',{open:0,smile:-.88,width:-.33,brow:-.61,lookY:-.83,iris:.24}],
  ['思考',{open:.04,smile:.06,round:.58,width:-.6,bias:.348,brow:-.348,lookX:-.91,lookY:.86,iris:.08}]
].map(([name,f])=>[name,Object.freeze({...neutral,...f})])

const byName=new Map(affectExpressions), fields=Object.keys(neutral)
export const idle={open:.07,smile:.8}
export function faceAt(s,keys,...blinks){
  const frames=keys.map(([at,preset,extra])=>{
    const base=typeof preset==='string'?byName.get(preset):preset
    if(!base)throw new Error('Unknown affect face '+preset)
    const value={...neutral,...base,...extra}
    return [at,...fields.map(k=>value[k])]
  })
  const values=track(s,frames)
  const out=Object.fromEntries(fields.map((name,i)=>[name,values[i]]))
  const close=blink(s,...blinks)
  out.blinkL+=close*(1-out.blinkL)
  out.blinkR+=close*(1-out.blinkR)
  return out
}
