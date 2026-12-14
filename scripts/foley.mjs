// Offline, deterministic Foley synthesis. Work at 48 kHz in floating point.
// The desktop player receives pre-rendered mono PCM, never oscillators or DSP.
const rate=48000, tau=Math.PI*2
const {sin,cos,exp,sqrt,log,abs,min,max}=Math
const ease=x=>x*x*(3-2*x)
function curve(points,u) {
  if(typeof points==='number') return points
  const i=u*(points.length-1), j=Math.floor(i)
  return points[j]+(points[j+1]-points[j])*ease(i-j)
}

// Two cascaded band-pass sections keep breath, fabric and paper in their
// intended frequency range. A single stage leaves a wide, audible hiss.
function band() {
  let low=0,mid=0
  return (x,g,k)=>{
    const b=(mid+g*(x-low))/(1+g*(g+k)),l=low+g*b
    mid=2*b-mid
    low=2*l-low
    return k*b
  }
}

// A small reflection cluster feeding four damped delay lines. The short
// decay gives soft attacks a sense of space without filling in the pauses.
function room(buffer,end,wet) {
  if(!wet) return end
  const taps=[853,1117,1453,1901].map(n=>new Float64Array(n))
  const s=[0,0,0,0]
  let n=end+Math.round(.24*rate)
  const out=new Float64Array(n)
  for(let i=0;i<n;i++){
    let sum=0
    for(let j=0;j<4;j++) {
      const tap=taps[j]
      s[j]+=.46*(tap[i%tap.length]-s[j])
      sum+=s[j]
    }
    for(let j=0;j<4;j++) {
      const tap=taps[j]
      tap[i%tap.length]=buffer[i]+.46*(s[j]-.5*sum)
    }
    out[i]=buffer[i]+wet*(.54*(s[0]+s[1]-s[2]+s[3])+.43*(buffer[i-483]||0)-.25*(buffer[i-692]||0))
  }
  buffer.set(out)
  return n
}

// Linear mastering. Only remove DC and frequencies outside the delivery
// band. Applying a waveshaper to the sum used to distort simultaneous tones.
const fir=Array.from({length:79},(_,k)=>{
  const x=k-39
  return (x?sin(.36*Math.PI*x)/(Math.PI*x):.36)*(.42+.5*cos(Math.PI*x/39)+.08*cos(tau*x/39))
})
function pcm(mix,end,peak,name) {
  let dc=0
  for(let i=0;i<end;i++){
    dc+=.004*(mix[i]-dc)
    mix[i]-=dc
  }
  const y=new Float64Array(Math.ceil((end+.01*rate)/2))
  let top=0
  for(let i=0;i<y.length;i++){
    let v=0
    for(let j=0;j<fir.length;j++) v+=fir[j]*(mix[2*i+j-39]||0)
    y[i]=v*ease(min(1,i/28,(y.length-1-i)/500))
    top=max(top,abs(y[i]))
  }
  if(!Number.isFinite(top) || !top || !end || !(peak>0 && peak<1)) throw Error('Bad signal: '+name)
  // Trim only after the quiet tail, with a final 10 ms smooth fade.
  let n=y.length
  while(n>240 && abs(y[n-1])<top*.00025) n--
  n=min(y.length,n+240)
  const b=Buffer.alloc(44+2*n)
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
  b.writeUInt32LE(rate/2,24);b.writeUInt32LE(rate,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34)
  b.write('data',36);b.writeUInt32LE(n*2,40)
  for(let i=0;i<n;i++) b.writeInt16LE(Math.round(y[i]/top*peak*32767*ease(min(1,(n-i-1)/240))),44+i*2)
  return b
}

export function studio(name) {
  let seed=5381
  for(const c of name) seed=((seed*33)^c.charCodeAt(0))>>>0
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648)-1
  const mix=new Float64Array(rate*5)
  let end=0
  function layer(at,d,amp,source,attack=.003,release=.018) {
    const start=Math.round(rate*at), n=Math.round(rate*d)
    if(start<0 || n<1 || start+n>mix.length-rate*.3) throw Error('Layer bounds: '+name)
    end=max(end,start+n)
    for(let i=0;i<n;i++){
      const t=i/rate
      const gate=ease(min(1,t/attack,(n-i)/rate/release))
      mix[start+i]+=amp*gate*source(i/n,t)
    }
  }
  function air(at,d,hz,amp,q=1.65,env=[0,.88,1,.5,0]) {
    const a=band(),b=band()
    layer(at,d,amp,u=>{
      const f=curve(hz,u), g=Math.tan(Math.PI*f/rate)
      return b(a(noise(),g,1/q),g,1/q)*sqrt(4200*q/f)*curve(env,u)
    },.002,.009)
  }
  function glide(at,d,hz,amp,{env=[0,1,.77,0],partials=[1,.12,.035],vib=0,speed=6}={}) {
    let phase=0
    layer(at,d,amp,(u,t)=>{
      const f=curve(hz,u)*(1+vib*sin(tau*t*speed)*sin(Math.PI*u))
      phase+=tau*f/rate
      let v=0
      for(let i=0;i<partials.length;i++) v+=partials[i]*sin(phase*(i+1))
      return v*curve(env,u)
    })
  }

  // A soft, wordless vowel. Excite two moving mouth resonances with smooth
  // harmonics only. The underlying pitch stays continuous as the mouth opens.
  function voice(at,d,hz,formants,amp,env=[0,.9,1,.64,0],vib=.014) {
    let phase=0
    layer(at,d,amp,(u,t)=>{
      const f=curve(hz,u)*(1+(vib*sin(tau*5.7*t)+.004*sin(tau*12.6*t))*sin(Math.PI*u))
      phase+=tau*f/rate
      const lo=curve(formants[0],u),hi=curve(formants[1],u)
      let sum=.79*sin(phase),energy=.79**2
      for(let i=2;i<=9;i++){
        const a=log(i*f/lo)/.33,b=log(i*f/hi)/.22
        const gain=(.727*exp(-a*a)+.331*exp(-b*b)+.086)*Math.pow(2/i,1.4)
        sum+=gain*sin(phase*i+i*.53)
        energy+=gain*gain
      }
      return curve(env,u)*sum/sqrt(energy)
    },.006,.018)
    air(at,d,[min(1550,curve(formants[0],.5)*1.63),1440,840],amp*.047,2.2,[0,1,.27,.27,.1,0])
  }
  function strike(at,hz,amp,decay,modes,attack=.0024) {
    for(const [ratio,level,tail] of modes){
      const freq=hz*ratio,span=decay*tail
      if(freq>=7300) continue
      layer(at,span*6,amp*level,(_,t)=>sin(tau*freq*t)*exp(-t/span),attack,.012)
    }
  }
  function knock(at,hz,amp,decay=.043) {
    strike(at,hz,amp,decay,[[1,1,1],[1.51,.286,.67],[2.72,.226,.422],[4.13,.073,.29]],.003)
    air(at,.033,hz*2.1,amp*.135,1.45,[.8,1,.25,0])
  }
  function pluck(at,hz,amp,decay=.078) {
    strike(at,hz,amp,decay*.88,[[1,1,1],[2.004,.37,.64],[3.021,.171,.4],[4.05,.068,.3]],.0043)
    strike(at+.001,hz*1.002,amp*.152,decay*.864,[[1,1,1],[3.01,.36,.5]],.004)
    air(at,.036,[1550,590],amp*.09,1.72,[1,.51,.09,0])
  }
  function bell(at,hz,amp,decay=.194) {
    strike(at,hz,amp,decay,[[1,1,1],[1.003,.29,.86],[2.01,.28,.67],[2.984,.15,.5],[4.17,.083,.25],[5.44,.024,.21]],.0037)
    knock(at+.001,hz*.505,amp*.27,.016)
  }
  function pop(at,hz,amp,d=.109) {
    glide(at,d,[hz*.71,hz*1.48,hz*1.88,hz*1.77],amp,{env:[.15,1,.48,.11,0],partials:[1,.135,.044]})
    knock(at,hz*.84,amp*.38,.012)
  }
  // Felt soles land on a hollow wooden surface. The low resonance dies
  // before the shoe rebounds, keeping repeated steps light on laptop speakers.
  function thump(at,amp,scale=1) {
    glide(at,.094,[338*scale,202*scale,167*scale,156*scale],amp*.544,{partials:[1,.228,.09,.028],env:[.29,1,.46,.13,.03,0]})
    knock(at,408*scale,amp*.448,.021)
    air(at,.061,[1345,613],amp*.112,1.55,[.82,.75,.19,.05,0])
  }
  function whistle(at,d,hz,amp) {
    glide(at,d,hz,amp,{env:[0,.79,1,.88,.55,0],partials:[1,.092,.02],vib:.009})
    air(at,d,hz,amp*.114,5)
  }
  return {air,glide,voice,strike,knock,pluck,bell,pop,thump,whistle,
    wav:(peak,wet=.071)=>pcm(mix,room(mix,end,wet),peak,name)}
}
