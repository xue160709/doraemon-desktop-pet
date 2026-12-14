import {smooth} from './geometry.mjs'
import {expressions,neutral} from './face-rig.js'
import {track,arms,both,blink,speech,still,tau} from './tracks.js'

const {sin,max}=Math
const poses=Object.fromEntries(expressions)
const fields=Object.keys(neutral)
const hold=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t))
const easy={open:.08,smile:.55}
const feet=k=>({
  Thigh_L:[-.56*k,0,0],Shin_L:[k,0,0],Foot_L:[-.44*k,0,0],
  Thigh_R:[-.56*k,0,0],Shin_R:[k,0,0],Foot_R:[-.44*k,0,0]
})

// A performance may briefly visit several expressions. Interpolate their
// actual controls before solving the eye surface, eyelids and mouth, so the
// face stays on the same rig as the editor and the exported one-clip files.
function acting(...beats){
  const keys=beats.map(([time,name,patch])=>{
    if(typeof name==='string'&&!poses[name])throw Error('Unknown expression '+name)
    const state={...neutral,...(typeof name==='string'?poses[name]:name),...patch}
    return [time,...fields.map(key=>state[key])]
  })
  return t=>{
    const values=track(t,keys),result={}
    for(const [i,k] of fields.entries())result[k]=values[i]
    return result
  }
}
const drowsy={...easy,blinkL:.26,blinkR:.26,arc:-.73,lookY:-.36}
const doze=acting([0,drowsy],[.14,'困倦'],[.228,'打盹',{open:.15}],[.31,'打盹'],
  [.367,'困倦',{open:.07,blinkL:.54,blinkR:.54}],[.46,'打盹',{open:.13}],
  [.56,'打盹',{open:.29}],[.625,'打盹'],[.689,'打盹',{open:.11}],
  [.737,'发呆',{open:.62,lookY:.1,iris:-.09}],[.789,'发呆',{open:.35,iris:-.34}],[.92,easy],[1,drowsy])
const relief=acting([0,easy],[.13,'担忧',{lookX:0,open:.16}],[.224,'担忧',{lookX:.1,open:.23}],
  [.304,'好奇',{lookX:0,open:.42}],[.397,'安心',{open:.32,round:.94,width:-.5}],
  [.53,'安心',{open:.12,round:.76}],[.625,'安心'],[.785,'安心'],[.919,'微笑'],[1,easy])

export const reactions=[
  {
    id:'Doze',label:'打盹惊醒',expression:'打盹',duration:4.8,poster:.625,view:[6,-3,5],
    pose(t){
      // First a little nod, then a longer drift sideways. The chin falls
      // before the knees give way and the hands react after the eyes open.
      const [pitch,roll,sag]=track(t,[still,[.117,4,-3,.08],[.269,15,-10,.52],
        [.361,1,-5,.14],[.47,7,5,.29],[.62,13,17,.64],[.69,21,18,1],
        [.751,-4,2,.02],[.812,3,-4,.17],[.894,-2,2,0],[1,0,0,0]])
      const start=speech(t,[[0,0],[.712,0],[.77,1],[.855,.15],[.897,.28],[1,0]])
      const swing=speech(t,[[0,0],[.29,-8],[.395,0],[.7,-17],[.78,4],[.837,-7],[1,0]])
      const f=doze(t),lid=blink(t,[.83,.027],[.9,.024])
      f.blinkR=max(f.blinkR,lid);f.blinkL=max(f.blinkL,lid)
      return {body:{Head:[pitch,-roll*.45,roll],Spine:[9*sag-2.6*start,-3*sag,roll*.31],
        ...feet(18*sag),...arms([7*sag-14*start,-5-10*start,-36-5*sag+51*start],[0,-10*start,9*start]),
        Bell:[swing,0,-roll*.69],Tail:[-12*sag+10*start,-roll,0]},face:f}
    }
  },
  {
    id:'Relief',label:'安心舒气',expression:'安心',duration:4.8,poster:.625,view:[6,-3,5],
    pose(t){
      // Contrast with Doze at the same duration and viewing angle: lift on
      // the breath in, let the shoulders drop, hold a quiet closed smile.
      const [pitch,lean,reach]=track(t,[still,[.158,8,7,.49],[.254,3,3,.62],
        [.341,-7,-4,1],[.417,-5,-2,.74],[.56,2,6,.1],[.678,-4,1,0],
        [.796,-3,0,.055],[1,0,0,0]])
      const settle=hold(t,.356,.548,.566,.726),soft=hold(t,.392,.61,.78,.96)
      const bell=speech(t,[[0,0],[.22,-8],[.36,-1],[.561,-12],[.634,2],[.738,-3],[1,0]])
      return {body:{Head:[pitch,-4*soft,-6*soft],Spine:[lean,0,2*soft],
        ...feet(12*settle),...arms([-23*reach,-5-19*reach,-36+19*reach-3*soft],[0,-19*reach,29*reach]),
        Bell:[bell,0,3*soft],Tail:[7*reach-8*settle,11*soft,0]},face:relief(t)}
    }
  },
  {
    id:'Bashful',label:'害羞躲闪',expression:'害羞',duration:3.6,poster:.45,view:[-15,9,5.5],
    pose(t){
      const hide=hold(t,.116,.36,.646,.924)
      const [yaw,roll,peek]=track(t,[still,[.132,9,4,0],[.34,-24,-12,0],[.5,-17,-9,.1],
        [.646,-1,11,1],[.765,-9,6,.06],[1,0,0,0]])
      const shut=blink(t,[.242,.057],[.719,.061])
      return {body:{Head:[12*hide-8*peek,yaw,roll],Spine:[5*hide,9*hide,-3*hide],
        ...arms([-29*hide,-5-18*hide,-36+3*hide],[0,-24*hide,7*hide]),
        Thigh_L:[-16*hide,0,4*hide],Shin_L:[21*hide,0,0],Foot_L:[-4*hide,-11*hide,0],
        Bell:[-7*hide,0,-roll*.34],Tail:[6*hide,-16*hide+11*peek,0]},
        face:{open:.18*(1-hide),width:-hide,blush:hold(t,.063,.34,.788,.982),iris:.34*hide,arc:.92,...both(shut),
          lookX:speech(t,[[0,0],[.081,.57],[.266,-.68],[.464,-.66],[.559,.93],[.673,.76],[.76,-.69],[1,0]]),
          lookY:-.83*hide+1.41*peek}}
    }
  },
  {
    id:'Curious',label:'探头细看',expression:'好奇',duration:3.8,poster:.527,view:[15,-7,4],
    pose(t){
      const intent=hold(t,.081,.308,.714,.963)
      const [lean,tip,yaw]=track(t,[still,[.134,-.13,-5,11],[.325,.69,12,-13],[.44,.65,8,-14],
        [.527,1,16,-9],[.659,.86,11,-12],[.802,.36,-4,-1],[1,0,0,0]])
      const focus=hold(t,.026,.117,.683,.893),see=hold(t,.391,.498,.565,.716)
      const check=blink(t,[.194,.047],[.714,.032],[.785,.035])
      return {body:{Head:[-6*lean,yaw,tip],Spine:[13*lean,-5*intent,11*lean],
        UpperArm_L:[18*intent,8*intent-5,-36+22*lean],UpperArm_R:[-20*intent,5+12*intent,36-26*intent],
        Forearm_R:[-3*intent,22*intent,-18*intent],Bell:[-13*lean,0,-12*lean],Tail:[16*lean,-15*lean,0],
        Thigh_L:[11*lean,0,6*lean],Shin_L:[16*lean,0,0],Foot_L:[-13*lean,0,0]},
        face:{...both(check),round:.94*intent,open:.06+.17*intent+.19*see,iris:.91*see,
          lookX:-.9*focus+.34*see,lookY:-.46*focus+.61*see,brow:-.32*focus}}
    }
  },
  {
    id:'Proud',label:'得意扬头',expression:'得意',duration:3.4,poster:.502,view:[-21,8,4.6],
    pose(t){
      const proud=hold(t,.13,.301,.72,.938),warm=hold(t,.055,.222,.78,.97)
      const [yaw,roll,pitch]=track(t,[still,[.153,-5,-4,6],[.291,19,6,-15],[.396,12,8,-9],
        [.5,18,10,-11],[.691,12,5,-6],[.778,19,7,-8],[1,0,0,0]])
      const lid=blink(t,[.172,.042],[.815,.053])
      return {body:{Head:[pitch,yaw,roll],Spine:[-7*proud,-yaw*.64,-4*proud],
        UpperArm_R:[11*proud,5-15*proud,36-17*proud],Forearm_R:[0,22*proud,19*proud],
        UpperArm_L:[-21*proud,-5-9*proud,-36+43*proud],Forearm_L:[-6*proud,-17*proud,37*proud],
        Bell:[-2*warm,0,-roll*.5],Tail:[16*warm,19*warm*sin(tau*t*2),0]},
        face:{...poses.得意,crook:warm,blinkL:max(lid,.54*proud),blinkR:max(lid,.46*proud),
          brow:.28*warm,lookX:.54*warm,lookY:.36*proud,open:.09*(1-warm)}}
    }
  },
  {
    id:'Whistle',label:'吹口哨',expression:'吹哨',duration:4,poster:.31,view:[-9,15,5],
    pose(t){
      const air=hold(t,.09,.166,.823,.91)
      const phrase=speech(t,[[0,0],[.13,0],[.216,1],[.295,.15],[.35,.63],[.411,.04],
        [.538,.93],[.637,.1],[.683,.77],[.736,.08],[.805,.89],[.892,0],[1,0]])
      const shift=sin(tau*t*2)*hold(t,0,.09,.91,1)
      const steps={Head:[-6*air-4*phrase,-14*shift,-9*shift],Spine:[-2*air,7*shift,5*shift],
        Bell:[-4*phrase,0,-8*shift],Tail:[-6*air,26*shift,0]}
      for(const [side,s] of [['L',1],['R',-1]]){
        const tap=max(0,s*shift)
        steps['Thigh_'+side]=[-12*tap,0,s*6*tap]
        steps['Shin_'+side]=[9*tap,0,0]
        steps['Foot_'+side]=[-5*tap,0,0]
        steps['UpperArm_'+side]=[9*air-11*s*shift,-5*s,-36*s+8*shift]
      }
      const lid=blink(t,[.111,.037],[.43,.036],[.884,.044])
      return {body:steps,face:{open:.1+.05*air+.18*phrase,round:air,width:-.46*air,lookY:.81*air,
        lookX:.87*shift,blinkR:max(lid,.37*air),blinkL:max(lid,.32*air),iris:-.25*air}}
    }
  },
  {
    id:'Sulk',label:'赌气扭头',expression:'气鼓鼓',duration:3.4,poster:.436,view:[5,-8,4.5],
    pose(t){
      const turn=hold(t,.173,.32,.717,.869),tense=hold(t,.061,.186,.78,.989)
      const [yaw,pitch,roll]=track(t,[still,[.169,12,8,-5],[.294,-31,-9,7],[.382,-21,-4,5],
        [.631,-24,-5,6],[.718,-11,3,4],[.781,-22,-4,5],[1,0,0,0]])
      const glance=hold(t,.552,.669,.716,.808)
      const shut=hold(t,.213,.29,.348,.43)
      return {body:{Head:[pitch,yaw,roll],Spine:[-5*turn,-14*turn,2*turn],
        ...arms([14*turn,-5+9*turn,-36+6*tense],[0,-22*tense,3*turn]),
        Bell:[-4*tense,0,-8*turn],Tail:[-4*turn,-26*turn+9*tense*sin(tau*5*t),0]},
        face:{open:.06*(1-tense),smile:.2-1.2*tense,width:-tense,brow:tense,blush:.94*tense,
          ...both(max(shut,blink(t,[.772,.034]))),arc:-.86,lookY:-.24*tense,lookX:-.37*turn+1.32*glance}}
    }
  },
  {
    id:'Moved',label:'感动含泪',expression:'感动',duration:4.2,poster:.513,view:[-11,12,4.8],
    pose(t){
      const joy=hold(t,.076,.384,.724,.946),tear=hold(t,.272,.535,.674,.852)
      const shut=hold(t,.556,.627,.693,.792),catchBreath=hold(t,.142,.222,.241,.338)
      const pitch=speech(t,[[0,0],[.173,2],[.276,-9],[.511,-5],[.643,11],[.791,3],[.883,-2],[1,0]])
      const lift=hold(t,.216,.475,.64,.916),quiver=tear*sin(tau*8*t)
      return {body:{Head:[pitch,4*joy,6*joy],Spine:[pitch*.5+catchBreath*4,0,-3*joy],
        ...arms([-25*lift,-5-21*lift,-36+24*lift+3*quiver],[-4*lift,-16*lift,18*lift]),
        Bell:[-7*shut,0,-4*joy],Tail:[-8*shut,-6*joy,0]},
        face:{open:.11+.29*joy+.08*quiver,round:.9*catchBreath,smile:1,width:-.18*joy,iris:.98*joy,
          brow:-.67*joy,blush:.57*joy,tears:.78*tear,lookY:.32*joy,
          ...both(max(shut,blink(t,[.124,.03],[.339,.038]))),arc:.88}}
    }
  }
]
