import * as T from 'three'
import {px} from './geometry.mjs'

const BOXES=Float32Array.from([
  [-.92,.29,.5,.58,.029,3.23],[.42,1.11,1.16,.44,.16,.23],[-2.13,.47,.37,1.04,.15,1.15],
  [-.72,-.86,.73,.28,.11,.42],[2.52,.18,.65,.96,.31,.4]
].flatMap(([yaw,pitch,w,h,b,g])=>[Math.cos(yaw),Math.sin(yaw),Math.cos(pitch),Math.sin(pitch),w-b,1/(2*b),h-b,1/(2*b),g]))

const soft=(u,lo,inv)=>{const t=(u<0?-u:u)-lo;if(t<=0)return 1;const s=t*inv;return s>=1?0:1-s*s*(3-2*s)}

// PMREM derives its cube face size from W / 4. Keep all 256 texels for the brass and pupil highlights.
export function buildStudioEnvData(W=1024,H=W>>1){
  const data=new Float32Array(W*H*4), pi=Math.PI, cosA=new Float32Array(W), sinA=new Float32Array(W), B=BOXES
  for(let i=0;i<W;i++){const a=((i+.5)/W-.5)*pi*2;cosA[i]=Math.cos(a);sinA[i]=Math.sin(a)}
  for(let j=0,k=0;j<H;j++){
    const lat=(j+.5)/H*pi-pi/2, y=Math.sin(lat), r=Math.cos(lat)
    const levelY=.107+.08*(y>0?y:0), flags=.32*soft(y-.015,.15,1/.03)+.205*soft(y+.53,.1,1/.02), reflY=soft(y+.237,.035,1/.016)
    for(let i=0;i<W;i++){
      const x=cosA[i]*r, z=sinA[i]*r, negX=x<0?-x:0
      let sum=Math.max(.011,levelY+.18*negX-flags)+reflY*(.45+.57*negX), rim=0
      for(let o=0;o<B.length;o+=9){
        const depth=B[o+1]*x+B[o]*z, d=B[o+2]*depth+B[o+3]*y
        if(d<=0)continue
        const inv=1/d, v=soft((B[o]*x-B[o+1]*z)*inv,B[o+4],B[o+5])*soft((B[o+2]*y-B[o+3]*depth)*inv,B[o+6],B[o+7])*B[o+8]
        sum+=v; if(o===18)rim=v
      }
      data[k++]=sum;data[k++]=sum*1.012;data[k++]=sum*1.035+rim*.17;data[k++]=1
    }
  }
  return {data,W,H}
}

export function studioLight(renderer,scene){
  const {data,W,H}=buildStudioEnvData()
  const map=new T.DataTexture(data,W,H,T.RGBAFormat,T.FloatType)
  map.mapping=T.EquirectangularReflectionMapping; map.needsUpdate=true
  const pmrem=new T.PMREMGenerator(renderer)
  scene.environment=pmrem.fromEquirectangular(map).texture
  map.dispose(); pmrem.dispose()
  scene.environmentIntensity=.36
  scene.add(new T.HemisphereLight(0xf4f9ff,0xfffaf1,1.43))
}

export function reflectedFeet(feet){
  const m=feet.material.clone()
  Object.assign(m,{side:T.BackSide,transparent:true,depthWrite:false})
  m.onBeforeCompile=s=>{
    s.vertexShader='varying float aboveFloor;\n'+s.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\naboveFloor=transformed.y;transformed.y=-transformed.y;')
    s.fragmentShader='varying float aboveFloor;\n'+s.fragmentShader.replace('#include <opaque_fragment>','if(aboveFloor>.075)discard;diffuseColor.a=.42*pow(1.-smoothstep(.0,.074,aboveFloor),1.7);outgoingLight=vec3(.47,.52,.57)+.46*totalDiffuse;\n#include <opaque_fragment>')
  }
  const r=new T.SkinnedMesh(feet.geometry,m)
  r.bind(feet.skeleton,feet.bindMatrix); r.frustumCulled=false
  return r
}

export function floorLight(scene,model,{reflect=true}={}){
  const shadow=new T.Group(), map=document.createElement('canvas'); map.width=map.height=256
  const ctx=map.getContext('2d'), grad=ctx.createRadialGradient(128,128,0,128,128,128)
  for(const [x,a] of [[0,1],[.34,.73],[.7,.18],[1,0]])grad.addColorStop(x,`rgba(255,255,255,${a})`)
  ctx.fillStyle=grad; ctx.fillRect(0,0,256,256)
  const tex=new T.CanvasTexture(map)
  const spot=(w,h,opacity)=>{
    const p=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,color:0x596777,transparent:true,depthWrite:false,opacity,side:T.DoubleSide}))
    p.rotation.x=-Math.PI/2; shadow.add(p); return p
  }
  scene.add(shadow); spot(1.05,.82,.07)
  const contacts=[spot(.43,.48,.31),spot(.43,.48,.31)]
  const reflection=reflect?reflectedFeet(model.getObjectByName('Snow')):null
  if(reflection)shadow.add(reflection)
  return {shadow,reflection,place(lowest){
    for(let i=0;i<2;i++){contacts[i].position.set(lowest[i].x,0,lowest[i].z);contacts[i].material.opacity=.31*Math.exp(-15*lowest[i].y)}
  }}
}

const viewKeys=['vHead','vNose','vBell','vBelly','vLeft','vRight','vLeftCuff','vRightCuff']
const vecUniforms=[...viewKeys,'tailBase','tailMid','tailBall']
const blockers=Object.fromEntries([['spineLocal',{value:new T.Matrix4()}],...vecUniforms.map(k=>[k,{value:new T.Vector3()}])])

export function trackLights(bones,camera){
  blockers.spineLocal.value.copy(bones.Spine.matrixWorld).invert()
  const at=(u,b,x=0,y=0,z=0)=>blockers[u].value.set(x*px,y*px,z*px).applyMatrix4(bones[b].matrixWorld)
  at('vHead','Head',0,18); at('vNose','Head',0,129,268); at('vBell','Bell',0,-27.5,24); at('vBelly','Spine',0,-24,0)
  at('vLeft','Hand_L'); at('vRight','Hand_R'); at('vLeftCuff','Forearm_L'); at('vRightCuff','Forearm_R')
  at('tailBase','Tail'); at('tailMid','Tail',0,-33.5,-37); at('tailBall','TailTip')
  if(camera){const vm=camera.matrixWorldInverse; for(let i=0;i<viewKeys.length;i++) blockers[viewKeys[i]].value.applyMatrix4(vm)}
}

const porcelainBody=`float key=dot(n,normalize(vec3(-.55,.23,.8))),wrap=smoothstep(-.91,.9,key),gain=(.28+.632*wrap)*(.81+.19*smoothstep(.0,.685,n.z));
  vec3 warmth=mix(vec3(1.02,.998,.925),vec3(.99,1.,1.037),smoothstep(-.82,.46,n.y)),tintShadow=mix(vec3(1.),vec3(.79,.71,.66),block(pNose,.055))*mix(vec3(1.),vec3(.68,.68,.65),block(pBell,.061));
  gain*=1.-.085*smoothstep(.0,.23,-vViewPosition.x);
  float lip=1.-.048*smoothstep(.08,.82,-n.y)*(1.-smoothstep(.20,.33,pNose.y));
  outgoingLight=diffuseColor.rgb*gain*warmth*tintShadow*lip+.22*totalSpecular;`

const finishes={
  Blue:{need:['Head','Belly','Left','Right'],code:`float key=dot(n,normalize(vec3(-.73,.33,.59))),wrap=smoothstep(-.57,1.,key),edge=pow(max(0.,1.-n.z),1.6);
    float gain=.246+.73*wrap-.115*n.y*n.y+.147*edge,body=smoothstep(.385,.436,length(pHead));
    gain*=(1.-.33*body*max(block(pHead,.379),max(block(pLeft,.069),block(pRight,.069))))*(.924+.076*smoothstep(.069,.092,min(length(pLeft),length(pRight))));
    vec3 wp=cameraPosition-vViewPosition*mat3(viewMatrix);
    float tail=1.-smoothstep(.010,.038,min(segmentDistance(wp,tailBase,tailMid),segmentDistance(wp,tailMid,tailBall)));
    gain*=(1.-.32*max(tail,1.-smoothstep(.047,.096,distance(wp,tailBall))))*(1.-.26*body*smoothstep(.106,.205,-pBelly.y));
    float sheen=exp(-(26.-6.*body)*(1.-dot(n,normalize(vec3(-.41,.16,.9)))));
    outgoingLight=(diffuseColor.rgb*vec3(gain,.974*gain,gain+.013)+vec3(.004,.121,.081)*sheen*vColor.g*(1.-.49*body)+vec3(.001,.024,.021)*edge*vColor.g)*contactAtCollar(wp);`},
  Porcelain:{need:['Nose','Bell'],code:porcelainBody+'outgoingLight*=contactAtCollar(cameraPosition-vViewPosition*mat3(viewMatrix));'},
  Pocket:{need:['Nose','Bell'],code:porcelainBody+'outgoingLight*=vec3(.91,.925,.96);'},
  Ivory:{need:['Nose'],code:`float key=dot(n,normalize(vec3(-.36,-.14,.92)));
    outgoingLight=diffuseColor.rgb*(.46+.397*smoothstep(-.76,.92,key))*mix(vec3(1.),vec3(.74,.64,.59),block(pNose,.055))*(1.-.108*smoothstep(-.04,.16,-vViewPosition.x))+.23*totalSpecular;`},
  Snow:{need:['Head','Belly','Left','Right'],code:`float key=dot(n,normalize(vec3(-.59,.18,.78))),wrap=smoothstep(-.43,.91,key),side=smoothstep(.03,.42,-vViewPosition.x);
    float lLen=length(pLeft),rLen=length(pRight),paw=1.-smoothstep(.109,.172,min(lLen,rLen));
    float falloff=(.94+.06*paw-(.14-.085*paw)*side)*(.88+.12*smoothstep(.0,.72,n.z));
    vec3 cold=mix(vec3(.75,.87,1.06),vec3(1.),smoothstep(-.35,.55,key));
    vec3 tintShadow=mix(vec3(1.),vec3(.67,.71,.74),max(block(pBelly,.234),block(pHead,.374)));
    vec3 axis=normalize(lLen<rLen?vLeftCuff-vLeft:vRightCuff-vRight);
    tintShadow*=mix(vec3(1.),vec3(.67,.76,.88),paw*smoothstep(.37,.8,dot(n,axis)));
    outgoingLight=diffuseColor.rgb*mix(cold,vec3(1.),side)*(.22+.68*wrap)*falloff*tintShadow+.17*totalSpecular;`},
  Cherry:{need:['Head','Belly'],code:`float wrap=smoothstep(-.94,.9,dot(n,normalize(vec3(-.72,.32,.61))));
    vec3 base=diffuseColor.rgb*(.295+.54*wrap)*(1.-.33*max(block(pBelly,.228),block(pHead,.382)));
    outgoingLight=base+vec3(.083,.11,.1)*panel(n,vec3(-.354,.19,.913),vec2(.211,.283),.074)+.27*totalSpecular;`},
  Pupil:{need:['Head','Nose'],code:`vec3 offset=.72*(normalize(pNose-pHead)-vec3(0.,.31,.951));
    float gleam=smoothstep(.995,.9996,dot(normalize(vec3(-.135,.578,.802)+offset),n));
    float sparkle=pow(max(0.,dot(n,normalize(vec3(-.16,.405,.9)+offset))),1700.);
    outgoingLight=diffuseColor.rgb+.98*gleam+.32*sparkle+.21*totalSpecular;`},
  EyeRim:{need:[],code:`outgoingLight=diffuseColor.rgb*(.77+.3*normal.z);`},
  Dew:{need:[],code:`vec3 water=mix(vec3(.79,.95,1.),vec3(.16,.61,.94),smoothstep(-.68,.75,n.y));
    outgoingLight=mix(water,vec3(.088,.37,.70),pow(1.-max(0.,n.z),1.65))+panel(n,vec3(-.38,.48,.79),vec2(.24,.155),.09)*.93+.29*totalSpecular;`},
  Whisker:{need:[],code:`outgoingLight=diffuseColor.rgb*.94;`},
  Mouth:{need:[],code:`outgoingLight=diffuseColor.rgb*(.42+.55*smoothstep(-.6,.74,dot(n,normalize(vec3(-.49,.75,.6)))))+.10*totalSpecular;`},
  Tongue:{need:[],code:`outgoingLight=diffuseColor.rgb*(.42+.47*smoothstep(-.52,1.,dot(n,normalize(vec3(-.52,.14,.81)))))+.20*totalSpecular;`}
}
finishes.Scarlet=finishes.Cherry; finishes.Lids=finishes.Ivory; finishes.LidEdge=finishes.Whisker

const common=`uniform vec3 vHead,vNose,vBell,vBelly,vLeft,vRight,vLeftCuff,vRightCuff,tailBase,tailMid,tailBall;uniform mat4 spineLocal;
float segmentDistance(vec3 p,vec3 a,vec3 b){vec3 d=b-a;return distance(p,a+d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
float contactAtCollar(vec3 w){vec3 p=(spineLocal*vec4(w,1.)).xyz/${px};p.z/=.96;p.y-=114.5;return 1.-.37*smoothstep(-6.,9.,p.y)*exp(-max(0.,length(vec2(length(p.xz)-162.5,p.y))-21.6)/14.);}
float block(vec3 ray,float r){vec3 s=normalize(vec3(-.76,.43,.64));float d=dot(ray,s),w=max(r*.18,d*.57),c=1.-smoothstep(r-w,r+w,length(ray-s*d));return c*min(1.,r*r/(w*w))*smoothstep(.03*r,.51*r,d);}
float panel(vec3 n,vec3 axis,vec2 e,float s){vec3 c=normalize(axis),x=normalize(cross(vec3(0.,1.,0.),c)),y=cross(c,x);vec2 d=abs(vec2(dot(x,n),dot(y,n)))-e;return (1.-smoothstep(-s,s,max(d.x,d.y)))*step(.0,dot(n,c));}\n`

export function finish(mesh){
  const name=mesh.material.name, spec=finishes[name]
  if(!spec)return
  mesh.material.customProgramCacheKey=()=>name
  mesh.material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,blockers)
    const decls=spec.need.map(k=>`vec3 p${k}=v${k}+vViewPosition;`).join('')
    s.fragmentShader=common+s.fragmentShader.replace('#include <opaque_fragment>',`vec3 n=normalize(normal);${decls}${spec.code}\n#include <opaque_fragment>`)
  }
}
