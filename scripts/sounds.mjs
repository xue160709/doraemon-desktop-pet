// From desktop-pet: node scripts/sounds.mjs. Original, offline sound design,
// no imported recordings. All times are seconds relative to a single cue.
import {mkdirSync,writeFileSync} from 'node:fs'
import {studio} from './foley.mjs'

mkdirSync('assets/sounds',{recursive:true})
const made=new Set()
const alarms=new Set(['reminder','done','back','finish','aiask','aiapprove'])
// Two independent reference levels. Keep timer calls easy to locate and
// leave the frequent responses in the background.
const db=level=>10**(level/20)
function cue(id,peak,draw,room=.069) {
  if(made.has(id)) throw Error(id)
  made.add(id)
  const s=studio(id)
  draw(s)
  writeFileSync('assets/sounds/'+id+'.wav',s.wav(peak*db(alarms.has(id)?-1.25:-2.5),room))
}
const rubber=[1,.215,.069,.021]
const bounce=[.08,1,.62,.43,.21,.07,0]
const oo=[[480,580,475],[1030,1220,1110]], ah=[[645,908,720],[1420,1710,1480]]
const ee=[[440,575,460],[2070,2380,2120]]
const hum=[[357,488,380],[1010,1160,920]]

// Fingertips. A soft impact gives way to a little pitched response.
// The collar bell has a brass rim and an answering, smaller clapper.
cue('head',.334,({air,pluck,glide})=>{
  air(0,.193,[1420,811,1430,764],.377,1.82,[.21,1,.32,.74,0])
  pluck(.027,523.25,.51,.079)
  pluck(.111,659.26,.37,.082)
  glide(.018,.146,[336,451,543,509],.208)
})
cue('nose',.257,({pop,glide,knock})=>{
  pop(0,315,.53,.088)
  knock(.008,390,.22,.019)
  glide(.04,.161,[643,919,776,447],.46,{partials:rubber,vib:.016,speed:12})
})
cue('hand',.33,({knock,air,pop})=>{
  knock(0,574,.64,.031)
  air(0,.063,[1990,880],.18,1.7,[.7,1,.24,0])
  pop(.035,421,.48,.104)
})
cue('belly',.28,({glide,knock,pop})=>{
  knock(.003,477,.305,.026)
  glide(.002,.207,[505,278,363,309],.545,{env:bounce,partials:rubber})
  pop(.127,307,.233,.104)
})
cue('foot',.329,({thump,knock,glide})=>{
  thump(0,.6,1.23)
  knock(.008,659,.415,.024)
  glide(.071,.129,[496,636,532],.24,{partials:rubber})
})
cue('drop',.34,({thump,pop,pluck})=>{
  thump(0,.62,1.12)
  pluck(.009,440,.327,.036)
  pop(.06,287,.382,.112)
  pop(.144,415,.157,.08)
})
cue('bell',.354,({strike,bell,knock})=>{
  knock(0,758,.31,.024)
  bell(.005,1046.5,.78,.15)
  strike(.006,1201,.14,.058,[[1,1,1],[2.86,.39,.5]])
  bell(.092,1567.98,.37,.104)
  bell(.196,1046.5,.26,.105)
},.13)
cue('wake',.265,({voice,pop})=>{
  voice(0,.256,[273,319,302,464],oo,.48)
  pop(.209,425,.42,.094)
})
cue('angry',.273,({voice,knock,air})=>{
  knock(0,349,.47,.043)
  voice(.025,.126,[274,328,311],hum,.441,[0,1,.87,0])
  voice(.146,.241,[322,355,264,229],hum,.63,[0,1,.91,.27,0],.02)
  air(.251,.163,[1056,637],.188,2)
})

// A sliding whistle, felt soles and a little elastic recoil. Three
// successive stamps have different weights and contact pitches.
cue('crouch',.237,({glide,air,pluck})=>{
  glide(.009,.304,[529,386,294,237],.47,{partials:rubber,vib:.018,speed:9})
  air(.009,.272,[1460,627],.112,2.35)
  pluck(.012,493.88,.26,.032)
})
cue('jump',.29,({whistle,glide,air})=>{
  glide(.003,.213,[205,344,531,363],.56,{env:bounce,partials:rubber})
  whistle(.021,.347,[392,537,864,1187,1060],.42)
  air(.01,.216,[730,1720,2350],.22,2.3)
})
cue('land',.35,({thump,glide,knock})=>{
  thump(0,.69,1.16)
  knock(.009,532,.372,.033)
  glide(.024,.176,[239,404,295,342,314],.341,{env:bounce,partials:rubber})
  thump(.141,.174,1.62)
})
for(const [name,pitch,peak] of [['stomp',1.12,.337],['stomp2',1.24,.347],['stomp3',1.02,.364]]){
  cue(name,peak,({thump,knock,glide})=>{
    thump(0,.755,pitch)
    knock(.013,481*pitch,.515,.039)
    glide(.012,.134,[453*pitch,322*pitch,256*pitch],.234,{env:bounce,partials:rubber})
    if(name==='stomp3') knock(.089,681,.247,.022)
  },.069)
}
cue('step',.324,({knock,thump})=>{thump(0,.55,1.41);knock(.015,554,.59,.034)},.05)
cue('tip',.32,({knock,pop})=>{knock(0,698,.73,.027);pop(.012,325,.49,.092)},.05)
cue('swish',.233,({air,glide})=>{
  air(0,.198,[627,1217,1540,811],.67,1.53)
  air(.013,.142,[558,710,472],.39,1.94)
  glide(.027,.147,[233,375,320,244],.114,{partials:[1,.08]})
})
cue('kick',.286,({air,whistle,knock})=>{
  air(.014,.253,[470,1120,2510,1980],.28,2.16,[0,.4,1,.17,0])
  whistle(.023,.21,[321,596,1042],.39)
  knock(.206,554,.44,.023)
})
cue('wobble',.244,({glide,knock})=>{
  knock(.003,453,.23,.026)
  glide(.004,.469,[318,554,298,483,351,414,392],.49,{partials:rubber,env:[0,1,.64,.45,.21,0]})
})
cue('spin',.24,({whistle,air,pop})=>{
  air(0,.669,[670,1860,553,2010,816],.34,2.3,[0,1,.25,.72,0])
  whistle(.008,.307,[468,912,788,354],.29)
  whistle(.328,.325,[335,715,941,745],.22)
  pop(.603,455,.13,.111)
})
cue('shuffle',.309,({air,knock,glide})=>{
  knock(0,524,.62,.034)
  glide(.013,.164,[335,240,267],.47,{env:bounce,partials:rubber})
  air(.042,.118,[880,2280,960],.22,2.1)
  knock(.171,805,.33,.029)
})

// A round, wordless voice. Consonants are brief and quieter than the
// vowels. The nose, intake and sneeze remain three separate interactions.
cue('wink',.279,({pop,bell,glide})=>{
  pop(0,523,.59,.086)
  glide(.034,.114,[998,1357,1520],.18,{partials:[1,.045]})
  bell(.092,1567.98,.32,.089)
})
cue('kiss',.283,({air,glide,pop})=>{
  air(0,.093,[1330,980],.15,2.6)
  glide(.004,.103,[586,398,368],.27)
  pop(.092,364,.78,.12)
  pop(.16,589,.37,.098)
})
cue('puzzle',.25,({voice,pop,pluck})=>{
  voice(.007,.325,[293,265,276,444,470],oo,.58)
  pop(.275,511,.27,.083)
  pluck(.289,880,.16,.051)
})
cue('ha',.308,({voice,air})=>{
  air(0,.115,[1394,838],.342,1.71,[0,1,.48,0])
  voice(.027,.183,[304,419,343,253],ah,.664,[.15,1,.55,.16,0])
})
cue('hee',.265,({voice,air,glide})=>{
  air(.001,.089,[1756,1026],.222,2)
  voice(.021,.184,[389,524,467,337],ee,.569,[0,1,.76,.39,0])
  glide(.16,.092,[541,440,351],.071)
})
cue('sniff',.264,({air,voice})=>{
  air(0,.126,[876,1950,2466],.56,2.54,[0,.28,1,0])
  air(.167,.214,[830,1720,2290],.562,2.48,[0,.57,1,.2,0])
  voice(.201,.197,[242,334,447],oo,.249,[0,.46,1,0])
})
cue('sneeze',.336,({voice,air,glide,knock})=>{
  air(0,.128,[1190,3130,1840],.519,1.85,[0,1,.53,0])
  knock(.047,472,.49,.025)
  air(.04,.245,[2550,1760,800,510],.431,1.85,[0,1,.57,.21,0])
  voice(.045,.322,[561,450,281,196],[[884,631,415],[1980,1435,970]],.81,[0,1,.73,.29,0])
  glide(.073,.237,[956,528,357,196],.25,{partials:[1,.09]})
})
cue('gasp',.25,({air,voice,pop})=>{
  air(.004,.157,[870,1960],.158,2.4)
  voice(.007,.23,[234,447,535,470],oo,.58,[0,.73,1,.29,0])
  pop(.142,556,.097,.113)
})
cue('tear',.231,({glide,pop,bell})=>{
  glide(.006,.185,[1070,810,471],.41,{partials:[1,.06]})
  pop(.161,358,.41,.119)
  bell(.226,1318.51,.135,.089)
},.134)
cue('babble',.243,({voice})=>{
  voice(.004,.131,[330,426,370],ah,.54)
  voice(.148,.144,[312,360,324],ee,.48)
  voice(.314,.168,[399,537,457],oo,.45)
})
cue('nod',.306,({voice,knock})=>{
  voice(0,.179,[331,386,293],hum,.47)
  knock(.087,588,.268,.025)
})
cue('cheer',.266,({voice,whistle})=>{
  voice(.006,.345,[336,478,619,531],[[659,882,716],[1435,2120,1850]],.61)
  whistle(.123,.201,[903,1217,1051],.072)
})
cue('huff',.253,({air,voice})=>{
  voice(.003,.25,[350,394,302,227],hum,.66,[0,1,.74,.35,0],.013)
  air(.04,.207,[1210,625],.201,2.2)
})
cue('yawn',.222,({voice,air})=>{
  voice(.004,1.051,[251,298,347,328,285,231],[[483,836,874,552],[1190,1565,1450,1060]],.53,[0,.5,1,.87,.39,.15,0],.021)
  air(.006,1.12,[835,1330,830],.11,1.96,[0,.6,.21,.16,.51,0])
})
cue('snore',.222,({air,voice,whistle})=>{
  voice(0,.46,[195,229,255,226],hum,.47,[0,.53,1,.61,0],.035)
  air(.026,.45,[590,1160,728],.108,2.26)
  whistle(.304,.18,[390,488,409],.095)
})
cue('sigh',.229,({air,voice})=>{
  air(.002,.537,[1350,905,571],.23,2.3)
  voice(.003,.465,[363,330,275,217],oo,.39,[0,.9,1,.31,.11,0])
})
cue('whistle',.227,({whistle})=>{
  whistle(0,.261,[612,755,806,757],.51)
  whistle(.301,.167,[776,955,988],.37)
})
cue('whistle2',.202,({whistle})=>{
  whistle(0,.225,[957,1098,1038],.41)
  whistle(.26,.3,[956,864,794,688],.51)
})

// Two soft digital pulses, followed by an upward inflection for questions.
// The lower, even pair signals a permission request.
function pulse(s,at,hz,gain,long=false) {
  const len=long?.27:.13
  s.glide(at,len,[hz*.987,hz,hz,hz],gain,{env:[0,.94,1,.82,.54,.27,.09,0],partials:[1,.13,.035]})
  s.strike(at+.004,hz*2,gain*.22,.036,[[1,1,1],[2.01,.16,.5]],.006)
  s.pluck(at+.002,hz/2,gain*.25,.054)
}
cue('aiask',.744,s=>{
  pulse(s,.015,587.33,.75)
  pulse(s,.157,739.99,.72)
  pulse(s,.343,987.77,.88,true)
},.046)
cue('aiapprove',.728,s=>{
  pulse(s,.015,659.26,.84)
  pulse(s,.237,493.88,.88,true)
},.046)

// Clockwork. The key, warm wood and a high glass answer recur together,
// while breaks, the walk back and the end of a set have different rhythms.
function wind({knock,air},at,steps=4) {
  for(let i=0;i<steps;i++){
    const t=at+i*.046+i*i*.0025
    knock(t,665+i*118,i%2?.24:.36,.018)
    air(t,.048,1780,.077,1.79,[1,.56,.13,0])
  }
}
function chime(s,at,hz,amp) {
  s.pluck(at,hz*.5,amp*.213,.106)
  s.strike(at+.005,hz,amp*.69,.205,[[1,1,1],[2.003,.26,.71],[3.014,.075,.47]],.006)
  s.bell(at+.013,hz*2,amp*.421,.158)
}
cue('reminder',.716,s=>{
  wind(s,0)
  s.whistle(.18,.253,[427,516,821,896],.238)
  for(const at of [.403,1.381]) {
    chime(s,at,493.88,.69)
    s.bell(at+.103,987.77,.23,.074)
    chime(s,at+.255,659.26,.78)
    s.bell(at+.346,1318.51,.189,.074)
  }
  s.pluck(1.046,293.66,.41,.071)
  s.pluck(1.211,369.99,.394,.079)
},.153)
cue('done',.739,s=>{
  s.thump(.005,.35,1.32)
  s.pop(.078,289,.49)
  s.pop(.218,394,.41)
  s.whistle(.308,.313,[493,738,952,991],.25)
  s.pluck(.501,587.33,.62,.133)
  s.pluck(.509,246.94,.41,.132)
  s.pluck(.687,493.88,.55,.087)
  s.pluck(.841,391.99,.58,.129)
  s.pluck(.854,293.66,.235,.112)
  s.pluck(1.129,392,.215,.114)
  chime(s,1.132,783.99,.7)
  s.bell(1.238,1174.66,.136,.135)
},.157)
cue('back',.722,s=>{
  wind(s,0,4)
  for(const [i,t] of [.245,.397,.521,.634].entries()){
    s.thump(t,.25+.045*i,1.25+i*.094)
    s.knock(t+.009,548+i*92,.29,.024)
  }
  s.whistle(.599,.206,[493,620,669],.31)
  s.whistle(.813,.197,[732,871,881],.349)
  chime(s,1.023,739.99,.643)
  s.pluck(1.171,493.88,.481,.081)
  chime(s,1.349,587.33,.697)
},.152)
cue('finish',.744,s=>{
  s.thump(.003,.52,1.08)
  s.air(0,.34,[920,2380,1225],.102)
  for(const [at,hz] of [[.052,392],[.227,493.88],[.407,587.33],[.724,783.99]]) {
    s.glide(at,.245,[hz*.92,hz,hz,hz*1.004],.417,{partials:[1,.25,.086,.02],env:[0,1,.82,.64,0]})
    s.pluck(at+.009,hz/2,.385,.096)
    s.knock(at+.017,hz*1.27,.126,.034)
  }
  s.bell(.826,1174.66,.225,.138)
  s.whistle(.962,.342,[1060,788,594,760],.236)
  chime(s,1.273,493.88,.518)
  chime(s,1.458,587.33,.5)
  chime(s,1.714,783.99,.668)
  s.air(1.722,.355,[3320,2460,2930],.103,1.84,[.65,1,.48,.14,0])
  s.thump(1.712,.221,.97)
  s.strike(1.727,392,.264,.229,[[1,1,1],[1.5,.33,.78],[2,.236,.63]],.004)
},.168)
cue('focus',.35,s=>{
  wind(s,0,3)
  s.knock(.162,436,.48,.045)
  s.pop(.189,365,.54,.122)
  s.bell(.286,1174.66,.224,.104)
})
cue('rest',.3,s=>{
  s.air(.004,.253,[1490,638],.138,2.03)
  s.whistle(.018,.327,[838,762,572,496],.352)
  s.pluck(.313,392,.424,.079)
  s.pluck(.442,587.33,.28,.094)
})
cue('later',.326,s=>{
  s.knock(.004,984,.45,.019)
  s.knock(.068,773,.362,.015)
  s.glide(.071,.152,[661,493,353,392],.215,{partials:rubber})
  s.pluck(.221,392,.45,.062)
  s.bell(.236,784,.146,.093)
})
cue('praise',.347,s=>{
  s.pop(.001,298,.386,.112)
  s.pluck(.036,523.25,.57,.095)
  s.pluck(.127,659.26,.506,.091)
  s.bell(.207,1046.5,.313,.112)
  s.pluck(.213,523.25,.23,.086)
},.123)

// Story props. Small irregular bursts imply paper, a soft crust and pencil
// contact. Low resonances give each object its own size and material.
function flakes(s,at,count,hz,amp) {
  for(let i=0;i<count;i++){
    const t=at+i*.014+(i%3)*.004
    s.air(t,.027+i%3*.007,hz*(.75+.37*Math.sin(i*1.8)),amp*(1-i/count*.6),1.9,[.4,1,.13,0])
    s.knock(t+.004,523+181*Math.cos(i*2),amp*.24,.012)
  }
}
cue('rustle',.253,s=>{
  s.air(.002,.146,[1180,2470,1350],.412,1.86)
  flakes(s,.021,5,2710,.35)
  s.air(.1,.173,[1040,2680,1070],.32,1.74)
  flakes(s,.134,6,1954,.216)
  s.glide(.133,.132,[319,476,498],.089)
})
cue('split',.294,s=>{
  s.knock(.003,355,.42,.035)
  s.glide(.003,.101,[269,381,329],.3,{partials:rubber})
  flakes(s,.019,7,1750,.295)
  s.pop(.089,259,.48,.124)
  s.knock(.143,457,.286,.025)
  flakes(s,.149,4,2135,.15)
})
cue('bite',.31,s=>{
  s.knock(.008,516,.365,.028)
  flakes(s,.004,6,2350,.363)
  s.voice(.025,.177,[351,288,238],oo,.289)
  for(const [i,t] of [.277,.516].entries()){
    s.knock(t,473-83*i,.303-i*.043,.03)
    s.voice(t+.024,.127,[229,296-i*27,261-i*38],hum,.173-i*.024)
    flakes(s,t+.006,4,1750,.235-i*.029)
  }
},.052)
cue('gulp',.283,s=>{
  s.glide(.001,.134,[466,324,257],.472,{partials:rubber})
  s.pop(.055,228,.38,.131)
  s.thump(.118,.313,1.04)
  s.pop(.218,317,.21,.081)
})
cue('fold',.303,s=>{
  s.air(0,.216,[857,2170,1380],.416,2)
  flakes(s,.083,5,2310,.186)
  s.knock(.166,536,.43,.029)
  s.knock(.181,307,.21,.024)
  s.air(.172,.07,[2630,1530],.31,1.65,[1,.42,.16,0])
})
cue('stamp',.35,s=>{
  s.thump(.003,.47,1.14)
  s.knock(.008,490,.512,.036)
  s.pop(.073,318,.261,.103)
  s.bell(.125,1046.5,.141,.081)
})
cue('pencil',.245,s=>{
  for(const [i,t] of [.002,.207].entries()){
    s.knock(t,816+i*56,.133,.014)
    s.air(t,.132+.026*i,[1358,2430,1870,1520],.494,1.41,[.31,1,.65,.52,.79,0])
    s.air(t+.017,.11,[970,1239,1406],.191,2.9,[1,.17,.62,.44,.9,0])
    s.glide(t+.015,.116,[897-i*154,1027-i*206,954-i*148],.039,{vib:.012,speed:11})
  }
},.044)

// The switch bottoms out at key.down and springs back two frames later.
// Inharmonic plastic resonances, no long room tail between rapid contacts.
function key(s,hz,up,wide=false) {
  const shell=[[1,1,1],[1.63,.71,.73],[2.31,.51,.56],[3.17,.218,.51]]
  s.air(0,.026,[1341,1670,929],.487,1.83,[.44,1,.49,.22,0])
  s.strike(.001,hz,.387,wide ? .011 : .008,shell,.0015)
  s.air(.005,.026,[1482,813,533],.386,1.46,[.65,1,.62,.12,0])
  s.knock(.007,wide ? 376 : 508,.189,wide ? .013 : .01)
  s.air(up,.022,[1083,1662,851],.295,1.74,[.61,1,.39,.1,0])
  s.strike(up+.001,hz*1.228,.18,.006,shell,.002)
}
cue('keyleft',.139,s=>key(s,708,.061),0)
cue('keyright',.115,s=>key(s,637,.065),0)
cue('enter',.187,s=>{
  key(s,534,.064,true)
  s.knock(.012,804,.19,.01)
  s.glide(.042,.092,[422,501,646,612],.111,{env:[0,1,.73,.36,0]})
  s.pluck(.097,784,.117,.027)
},0)

// Two blades pass 9.5 times per second at full speed. Alternate their
// resonances and taper the air with distance, without a steady motor tone.
function blades(s,at,gains) {
  for(const [i,level] of gains.entries()) {
    const t=at+i/9.5, pitch=i%2 ? 1.057 : .972
    s.air(t,.118,[557,872*pitch,595],level*.288,1.81,[0,.71,1,.44,.09,0])
    s.air(t+.01,.09,[978,1375*pitch,946],level*.101,1.89)
    s.glide(t+.004,.104,[334*pitch,415*pitch,311*pitch],level*.036,{env:[0,.69,1,.51,.15,0]})
  }
}
cue('takeoff',.149,s=>{
  s.knock(0,625,.134,.018)
  s.pop(.033,379,.075,.09)
  s.air(.125,.221,[541,875,677],.169,2.04)
  s.air(.31,.145,[663,976,754],.238,1.94)
  blades(s,.441,[.94,.84,1,.81,.84,.62,.43,.28,.104])
  s.glide(.374,.252,[441,361,338,495],.101,{env:[0,.41,.72,1,.37,0]})
  s.whistle(.502,.385,[449,563,790,907,874],.144)
  s.air(.451,.747,[684,1338,971,613],.124,1.73)
},.03)
cue('approach',.139,s=>{
  blades(s,.001,[.09,.13,.25,.37,.59,.78,.96,.89,1,.93,.68])
  s.air(.113,1.028,[524,854,1268,677],.116,1.75)
  s.whistle(.285,.588,[837,864,764,614,486,429],.137)
  s.glide(.844,.306,[406,374,439,361],.086,{env:[0,1,.32,.36,0]})
},.029)
console.log('Generated '+made.size+' original mono PCM effects.')
