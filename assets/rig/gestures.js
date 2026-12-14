import {smooth} from './geometry.mjs'
import {track,arms,both,blink,speech,still,tau} from './tracks.js'

const {sin,cos,max,abs}=Math
// Head, gaze, lids and hands enter on slightly different beats so that
// the intention reads before the larger body movement.
const hold=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t))
export const gestures=[
  {
    id:'Bow',label:'鞠躬致谢',duration:3.2,poster:.434,view:[-46,-24,5],
    pose(t){
      const waist=hold(t,.105,.37,.561,.836),chin=hold(t,.056,.305,.591,.896)
      const close=hold(t,.129,.24,.67,.752)
      const bell=speech(t,[[0,0],[.19,-4],[.34,-22],[.496,-13],[.568,-17],[.763,2],[.88,-4],[1,0]])
      return {body:{Head:[19*chin,0,0],Spine:[15*waist,0,0],Hips:[6*waist,0,0],Bell:[bell,0,0],
        Tail:[-17*waist,0,0],...arms([13*waist,-5,-36-4*waist],[0,-5*waist,6*waist]),
        Thigh_L:[-6*waist,0,0],Thigh_R:[-6*waist,0,0]},
        face:{open:.24*(1-chin),width:-.53*chin,arc:-1,lookY:-.64*chin,blush:.38*waist,...both(close)}}
    }
  },
  {
    id:'Kiss',label:'送个飞吻',duration:3,poster:.471,view:[-21,7,4],
    pose(t){
      const pucker=hold(t,.18,.34,.464,.584)
      const wink=hold(t,.264,.356,.545,.651)
      const [turn,roll,reach]=track(t,[still,[.214,-12,10,.18],[.372,-4,12,.52],[.519,8,13,1],
        [.612,11,9,.94],[.746,5,5,.56],[1,0,0,0]])
      const close=blink(t,[.153],[.844])
      return {body:{Head:[5*pucker-5*reach,turn,roll],Spine:[7*pucker-4*reach,turn*.55,roll*.26],
        UpperArm_R:[-32*reach,5+22*reach,36-52*reach],Forearm_R:[-5*reach,16*reach,-11*reach],
        UpperArm_L:[4*reach,-5,-36+9*reach],Tail:[4*reach,roll*1.8,0],Bell:[-6*reach,0,-roll*.54]},
        face:{blinkR:max(wink,close),blinkL:close,arc:1,round:pucker,width:-.93*pucker,
          lookX:-.033*turn,lookY:.23*reach,iris:.4*reach,blush:.9*hold(t,.022,.29,.72,.984),
          open:speech(t,[[0,.15],[.152,0],[.448,0],[.624,.73],[.81,.57],[1,.15]])}}
    }
  },
  {
    id:'Shrug',label:'摊手疑问',duration:3.6,poster:.572,view:[-14,14,4],
    pose(t){
      const [yaw,roll,up]=track(t,[still,[.183,-18,-11,.09],[.31,-14,-8,.22],[.478,11,16,1],
        [.57,13,16,.85],[.687,10,11,.99],[.828,3,6,.41],[1,0,0,0]])
      const eye=speech(t,[[0,0],[.092,-.91],[.27,-.36],[.378,.86],[.529,.52],[.672,.1],[1,0]])
      return {body:{Head:[-5*up,yaw,roll],Spine:[-4*up,.29*yaw,-.26*roll],...arms([-19*up,-5-11*up,-36+34*up],[0,-19*up,31*up]),
        Tail:[-5*up,-.85*yaw,0],Bell:[-3*up,0,-.47*roll]},
        face:{lookX:eye,lookY:.38*up,bias:.92*up,round:.87*up,width:-.35,open:.13+.17*up,smile:.42,
          blinkL:blink(t,[.308,.034],[.815]),blinkR:max(.34*up,blink(t,[.308,.034],[.815]))}}
    }
  },
  {
    id:'Laugh',label:'哈哈大笑',duration:3.2,poster:.405,view:[-16,17,4.5],
    pose(t){
      const joy=hold(t,.057,.254,.733,.949)
      const laugh=joy*(.5+.5*cos(7*tau*(t-.405))),rock=sin(tau*2*t)*joy
      const lid=hold(t,.172,.248,.738,.821)
      const pull=joy-laugh
      return {body:{Head:[-10*joy+13*pull,5*rock,-6*rock],Spine:[-6*joy+12*pull,0,4*rock],
        ...arms([-13*joy,-5-8*joy,-36+18*joy+10*pull],[0,-14*joy,13*joy]),
        Bell:[-7*pull,0,8*rock],Tail:[12*pull,16*rock,0]},
        face:{arc:1,...both(lid),blush:.69*joy,open:.13+.39*joy+.47*laugh,width:.77*joy,
          tongue:.67*pull,lookY:.39*joy}}
    }
  },
  {
    id:'Sneeze',label:'打喷嚏',duration:3.4,poster:.544,view:[-19,-35,6],
    pose(t){
      const [pitch,lean,armsUp]=track(t,[still,[.117,-6,-3,.15],[.19,2,3,.06],[.33,-9,-5,.36],
        [.45,-17,-8,.97],[.482,-16,-8,1],[.546,21,14,.11],[.594,16,12,0],
        [.696,-4,-2,.27],[.813,4,2,.04],[1,0,0,0]])
      const breath=hold(t,.18,.423,.525,.651),squint=hold(t,.34,.452,.605,.705)
      const pulse=hold(t,.485,.541,.556,.654)
      const lid=max(squint,blink(t,[.157,.062],[.737,.036],[.833,.056]))
      return {body:{Head:[pitch,4*pulse,-5*pulse],Spine:[lean,0,0],Bell:[-pulse*21-3*armsUp,0,0],
        ...arms([-14*pulse,-5-6*armsUp,-36+46*armsUp+13*pulse],[0,-16*pulse,7*pulse]),
        Tail:[pitch,0,0],Thigh_L:[-9*pulse,0,0],Thigh_R:[-9*pulse,0,0],
        Shin_L:[16*pulse,0,0],Shin_R:[16*pulse,0,0],Foot_L:[-7*pulse,0,0],Foot_R:[-7*pulse,0,0]},
        face:{...both(lid),arc:-1,open:.08+.61*breath+.31*pulse,round:.88*breath*(1-pulse),width:-.37+.4*pulse,
          smile:.44-1.31*pulse,blush:.48*breath,lookY:.78*breath,brow:-.66*hold(t,.57,.666,.81,.93)}}
    }
  },
  {
    id:'Startle',label:'吓了一跳',duration:2.8,poster:.365,view:[14,4,5],
    pose(t){
      const [yaw,tilt,start]=track(t,[still,[.15,3,6,0],[.256,-16,4,.035],[.352,-19,-13,1],
        [.41,-14,-8,.94],[.5,-10,5,.72],[.613,-12,-5,.6],[.795,-9,4,.26],[1,0,0,0]])
      const tAir=Math.max(0,Math.min(1,(t-.28)/.193)),lift=47*4*tAir*(1-tAir)
      const shock=hold(t,.246,.321,.501,.88),focus=hold(t,.156,.232,.629,.862)
      return {lift,body:{Head:[tilt,yaw,7*start],Spine:[-9*start+9*hold(t,.415,.502,.523,.61),yaw*.3,5*start],
        ...arms([-12*start,-5-9*start,-36+60*start],[0,-9*start,10*start]),Bell:[-14*start,0,-8*start],
        Tail:[-14*start,-16*start,0],Thigh_L:[-21*start,0,8*start],Shin_L:[18*start,0,0]},
        face:{iris:-.98*shock,round:shock,lookX:-.77*focus,lookY:.21*focus,smile:.31-.98*shock,
          open:.05+.94*shock,brow:-.45*focus,...both(blink(t,[.121],[.512,.034],[.743,.037]))}}
    }
  },
  {
    id:'Sob',label:'委屈落泪',duration:4.2,poster:.536,view:[-8,9,4],
    pose(t){
      const sad=hold(t,.028,.274,.724,.985),cry=hold(t,.228,.405,.658,.801)
      const heave=(.5+.5*cos(tau*6*(t-.536)))*cry
      const tilt=14*sad-17*cry-5*heave,sway=sin(tau*2*t)*sad
      return {body:{Head:[tilt,6*sway,4*sway],Spine:[tilt*.54,0,2*sway],
        ...arms([-15*sad,-5-6*sad,-36+9*sad+5*heave],[0,-15*sad,9*cry]),
        Tail:[-16*sad,6*sway,0],Bell:[-7*heave,0,4*sway]},
        face:{lookY:-.72*sad,iris:.56*sad,brow:-.97*sad,arc:-1,...both(max(cry,blink(t,[.17,.034],[.858,.037]))),
          open:.11*(1-sad)+cry*.48+.51*heave,smile:.42-1.42*sad,width:.96*cry,blush:.49*sad,
          tears:hold(t,.16,.457,.683,.932)}}
    }
  },
  {
    id:'Explain',label:'讲个故事',duration:4.6,poster:.613,view:[13,-8,4.6],
    pose(t){
      const [yaw,roll,pitch]=track(t,[still,[.146,13,-4,6],[.235,8,-7,0],[.345,5,-3,4],
        [.45,-12,8,-4],[.537,-17,9,3],[.619,-9,2,-8],[.73,4,-8,1],[.845,6,-4,7],[1,0,0,0]])
      const left=hold(t,.047,.17,.272,.44),right=hold(t,.34,.485,.66,.834)
      const bothUp=hold(t,.49,.616,.636,.778),shape=hold(t,.339,.391,.45,.506)
      const open=speech(t,[[0,0],[.07,.45],[.127,.22],[.165,.76],[.234,.06],[.29,.43],[.333,0],[.38,.82],
        [.449,.27],[.493,.023],[.53,.44],[.572,.25],[.618,.96],[.677,.65],[.727,0],[.779,.74],[.814,.2],[.86,.61],[.969,0],[1,0]])
      return {body:{Head:[pitch,yaw,roll],Spine:[pitch*.56,yaw*.26,-.27*roll],
        UpperArm_L:[-23*left,-5-11*left,-36+42*left+55*bothUp],Forearm_L:[-4*left,-14*left,19*left],
        UpperArm_R:[-16*right,5+10*right,36-43*right-16*bothUp],Forearm_R:[-8*right,12*right,-18*right],
        Tail:[pitch,-yaw,0],Bell:[-6*open,0,-4*left+4*right]},
        face:{open,lookX:.044*yaw,lookY:.39*bothUp,round:.84*shape,iris:.58*bothUp,
          tongue:.76*open*sin(11*tau*t),...both(blink(t,[.073,.03],[.314,.023],[.739,.026],[.952,.027])),
          width:-.42*(1-bothUp)*(1-shape),bias:.83*left,blush:.35*bothUp}}
    }
  }
]
