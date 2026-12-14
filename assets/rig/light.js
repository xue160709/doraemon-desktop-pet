import * as T from 'three'
import {px} from './geometry.mjs'

// HDR studio environment. Large diffusers, dark flags and a low reflector are
// photographed by the smooth enamel and brass, softly integrated by the vinyl.
export function studioLight(renderer,scene){
  const W=1024,H=W/2
  const data=new Float32Array(W*H*4)
  const pi=Math.PI
  const soft=(u,w,b)=>1-T.MathUtils.smoothstep(Math.abs(u),w-b,w+b)
  for(let j=0,k=0;j<H;j++){
    const lat=(j+.5)/H*pi-pi/2, y=Math.sin(lat), r=Math.cos(lat)
    for(let i=0;i<W;i++){
      const a=((i+.5)/W-.5)*pi*2
      const x=Math.cos(a)*r,z=Math.sin(a)*r
      const box=(yaw,pitch,w,h,b)=>{
        const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch)
        const depth=sy*x+cy*z, d=cp*depth+sp*y
        if(d<=0)return 0
        return soft((cy*x-sy*z)/d,w,b)*soft((cp*y-sp*depth)/d,h,b)
      }
      const level=.107+.08*Math.max(0,y)+.18*Math.max(0,-x)
      const flags=.32*soft(y-.015,.165,.015)+.205*soft(y+.53,.11,.01)
      const key=box(-.92,.29,.5,.58,.029)*3.23
      const fill=box(.42,1.11,1.16,.44,.16)*.23
      const rim=box(-2.13,.47,.37,1.04,.15)*1.15
      const bounce=box(-.72,-.86,.73,.28,.11)*.6
      const wall=box(2.52,.18,.65,.96,.31)*.4
      const reflector=soft(y+.237,.043,.008)*(.45+.57*Math.max(0,-x))
      const c=Math.max(.011,level-flags)+key+fill+bounce*.7+rim+wall+reflector
      data[k++]=c;data[k++]=c*1.012;data[k++]=c*1.035+rim*.17;data[k++]=1
    }
  }
  const map=new T.DataTexture(data,W,H,T.RGBAFormat,T.FloatType)
  map.mapping=T.EquirectangularReflectionMapping
  map.needsUpdate=true
  const pmrem=new T.PMREMGenerator(renderer)
  scene.environment=pmrem.fromEquirectangular(map).texture
  map.dispose();pmrem.dispose()
  scene.environmentIntensity=.36
  scene.add(new T.HemisphereLight(0xf4f9ff,0xfffaf1,1.43))
}

// Broad studio lights are fixed relative to the camera. Each finish has a
// different diffuse response and lobe width; the normal follows the actual skin.
// All colours, roughness and metalness also live in the exported PBR materials.
export function reflectedFeet(feet){
  const material=feet.material.clone()
  material.side=T.BackSide
  material.transparent=true
  material.depthWrite=false
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float aboveFloor;\n'+shader.vertexShader.replace('#include <skinning_vertex>', `
      #include <skinning_vertex>
      aboveFloor=transformed.y;
      transformed.y=-transformed.y;
    `)
    shader.fragmentShader='varying float aboveFloor;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(aboveFloor>.075)discard;
      diffuseColor.a=.42*pow(1.-smoothstep(.0,.074,aboveFloor),1.7);
      outgoingLight=vec3(.47,.52,.57)+.46*totalDiffuse;
      #include <opaque_fragment>
    `)
  }
  const reflection=new T.SkinnedMesh(feet.geometry,material)
  reflection.bind(feet.skeleton,feet.bindMatrix)
  reflection.frustumCulled=false
  return reflection
}

export function floorLight(scene,model){
  const shadow=new T.Group()
  const map=document.createElement('canvas');map.width=map.height=256
  const ctx=map.getContext('2d'),grad=ctx.createRadialGradient(128,128,0,128,128,128)
  for(const [x,a] of [[0,1],[.34,.73],[.7,.18],[1,0]])grad.addColorStop(x,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=grad;ctx.fillRect(0,0,256,256)
  const texture=new T.CanvasTexture(map)
  function spot(w,h,opacity){
    const p=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture,color:0x596777,transparent:true,depthWrite:false,opacity,side:T.DoubleSide}))
    p.rotation.x=-Math.PI/2;shadow.add(p);return p
  }
  scene.add(shadow)
  spot(1.05,.82,.07)
  const contacts=[spot(.43,.48,.31),spot(.43,.48,.31)]
  const feet=model.getObjectByName('Snow')
  const reflection=reflectedFeet(feet)
  shadow.add(reflection)
  const place=lowest=>lowest.forEach((p,i)=>{
    contacts[i].position.set(p.x,0,p.z)
    contacts[i].material.opacity=.31*Math.exp(-15*p.y)
  })
  return {shadow,reflection,place}
}

// Project the main round forms onto a broad softbox. Moving the skeleton
// changes the contact shadows as the parts move relative to each other.
const blockers={
  spineLocal:{value:new T.Matrix4()},
  tailBase:{value:new T.Vector3()},tailMid:{value:new T.Vector3()},tailBall:{value:new T.Vector3()},
  headBall:{value:new T.Vector3()}, noseBall:{value:new T.Vector3()},
  bellBall:{value:new T.Vector3()}, bellyBall:{value:new T.Vector3()},
  leftPaw:{value:new T.Vector3()},rightPaw:{value:new T.Vector3()},
  leftCuff:{value:new T.Vector3()},rightCuff:{value:new T.Vector3()}
}
export function trackLights(bones){
  blockers.spineLocal.value.copy(bones.Spine.matrixWorld).invert()
  const at=(uniform,bone,x=0,y=0,z=0)=>{
    blockers[uniform].value.set(x*px,y*px,z*px).applyMatrix4(bones[bone].matrixWorld)
  }
  at('headBall','Head',0,18)
  at('noseBall','Head',0,129,268)
  at('bellBall','Bell',0,-27.5,24)
  at('bellyBall','Spine',0,-24,0)
  at('leftPaw','Hand_L');at('rightPaw','Hand_R')
  at('leftCuff','Forearm_L');at('rightCuff','Forearm_R')
  at('tailBase','Tail');at('tailMid','Tail',0,-33.5,-37);at('tailBall','TailTip')
}

const finishes={
  Blue:`
    float key=dot(n,normalize(vec3(-.73,.33,.59)));
    float wrap=smoothstep(-.57,1.,key);
    float edge=pow(max(0.,1.-n.z),1.6);
    float gain=.246+.73*wrap-.115*n.y*n.y+.147*edge;
    float body=smoothstep(.385,.436,length(vHead));
    float shadow=max(block(vHead,.379),max(block(vLeft,.069),block(vRight,.069)));
    gain*=1.-.33*body*shadow;
    gain*=.924+.076*smoothstep(.069,.092,min(length(vLeft),length(vRight)));
    vec3 worldPoint=cameraPosition-vViewPosition*mat3(viewMatrix);
    float stem=min(segmentDistance(worldPoint,tailBase,tailMid),segmentDistance(worldPoint,tailMid,tailBall));
    float tail=1.-smoothstep(.010,.038,stem);
    float ball=1.-smoothstep(.047,.096,distance(worldPoint,tailBall));
    gain*=1.-.32*max(tail,ball);
    gain*=1.-.26*body*smoothstep(.106,.205,-vBelly.y);
    float sheen=exp(-(26.-6.*body)*(1.-dot(n,normalize(vec3(-.41,.16,.9)))));
    vec3 base=diffuseColor.rgb*vec3(gain,.974*gain,gain+.013);
    outgoingLight=base+vec3(.004,.121,.081)*sheen*occlusion*(1.-.49*body)
      +vec3(.001,.024,.021)*edge*occlusion;
  `,
  Porcelain:`
    float key=dot(n,normalize(vec3(-.55,.23,.8)));
    float wrap=smoothstep(-.91,.9,key);
    float gain=(.28+.632*wrap)*(.81+.19*smoothstep(.0,.685,n.z));
    vec3 warmth=mix(vec3(1.02,.998,.925),vec3(.99,1.,1.037),smoothstep(-.82,.46,n.y));
    vec3 tintShadow=mix(vec3(1.),vec3(.79,.71,.66),block(vNose,.055));
    tintShadow*=mix(vec3(1.),vec3(.68,.68,.65),block(vBell,.061));
    gain*=1.-.085*smoothstep(.0,.23,-vViewPosition.x);
    float lip=1.-.048*smoothstep(.08,.82,-n.y)*(1.-smoothstep(.20,.33,vNose.y));
    outgoingLight=diffuseColor.rgb*gain*warmth*tintShadow*lip+.22*totalSpecular;
  `,
  Ivory:`
    float key=dot(n,normalize(vec3(-.36,-.14,.92)));
    vec3 tintShadow=mix(vec3(1.),vec3(.74,.64,.59),block(vNose,.055));
    float balance=1.-.108*smoothstep(-.04,.16,-vViewPosition.x);
    outgoingLight=diffuseColor.rgb*(.46+.397*smoothstep(-.76,.92,key))*tintShadow*balance+.23*totalSpecular;
  `,
  Snow:`
    float key=dot(n,normalize(vec3(-.59,.18,.78)));
    float wrap=smoothstep(-.43,.91,key);
    float side=smoothstep(.03,.42,-vViewPosition.x);
    float paw=1.-smoothstep(.109,.172,min(length(vLeft),length(vRight)));
    float falloff=(.94+.06*paw-(.14-.085*paw)*side)*(.88+.12*smoothstep(.0,.72,n.z));
    vec3 cold=mix(vec3(.75,.87,1.06),vec3(1.),smoothstep(-.35,.55,key));
    float shade=max(block(vBelly,.234),block(vHead,.374));
    vec3 tintShadow=mix(vec3(1.),vec3(.67,.71,.74),shade);
    vec3 axis=normalize(mat3(viewMatrix)*(length(vLeft)<length(vRight)?leftCuff-leftPaw:rightCuff-rightPaw));
    float contact=paw*smoothstep(.37,.8,dot(n,axis));
    tintShadow*=mix(vec3(1.),vec3(.67,.76,.88),contact);
    outgoingLight=diffuseColor.rgb*mix(cold,vec3(1.),side)*(.22+.68*wrap)*falloff*tintShadow+.17*totalSpecular;
  `,
  Cherry:`
    float diffuseKey=dot(n,normalize(vec3(-.72,.32,.61)));
    float wrap=smoothstep(-.94,.9,diffuseKey);
    vec3 base=diffuseColor.rgb*(.295+.54*wrap);
    float gloss=panel(n,vec3(-.354,.19,.913),vec2(.211,.283),.074);
    float shade=max(block(vBelly,.228),block(vHead,.382));
    base*=1.-.33*shade;
    outgoingLight=base+vec3(.083,.11,.1)*gloss+.27*totalSpecular;
  `,
  Pupil:`
    vec3 axis=normalize(vNose-vHead);
    vec3 offset=.72*(axis-vec3(0.,.31,.951));
    vec3 lit=normalize(vec3(-.135,.578,.802)+offset);
    float gleam=smoothstep(.995,.9996,dot(lit,n));
    float sparkle=pow(max(0.,dot(n,normalize(vec3(-.16,.405,.9)+offset))),1700.);
    outgoingLight=diffuseColor.rgb+.98*gleam+.32*sparkle+.21*totalSpecular;
  `,
  EyeRim:`outgoingLight=diffuseColor.rgb*(.77+.3*normal.z);`,
  Dew:`
    float glint=panel(n,vec3(-.38,.48,.79),vec2(.24,.155),.09);
    float rim=pow(1.-max(0.,n.z),1.65);
    vec3 water=mix(vec3(.79,.95,1.),vec3(.16,.61,.94),smoothstep(-.68,.75,n.y));
    outgoingLight=mix(water,vec3(.088,.37,.70),rim)+glint*.93+.29*totalSpecular;
  `,
  Whisker:`outgoingLight=diffuseColor.rgb*.94;`,
  Mouth:`
    float key=dot(n,normalize(vec3(-.49,.75,.6)));
    outgoingLight=diffuseColor.rgb*(.42+.55*smoothstep(-.6,.74,key))+.10*totalSpecular;
  `,
  Tongue:`
    float key=dot(n,normalize(vec3(-.52,.14,.81)));
    outgoingLight=diffuseColor.rgb*(.42+.47*smoothstep(-.52,1.,key))+.20*totalSpecular;
  `
}
finishes.Pocket=finishes.Porcelain+'outgoingLight*=vec3(.91,.925,.96);'
finishes.Scarlet=finishes.Cherry
finishes.Lids=finishes.Ivory
finishes.LidEdge=finishes.Whisker
const common=`
uniform vec3 headBall, noseBall, bellBall, bellyBall, leftPaw, rightPaw;
uniform vec3 tailBase, tailMid, tailBall;
uniform vec3 leftCuff, rightCuff;
uniform mat4 spineLocal;
float segmentDistance(vec3 p,vec3 a,vec3 b){
  vec3 d=b-a;
  return distance(p,a+d*clamp(dot(p-a,d)/dot(d,d),0.,1.));
}
float contactAtCollar(vec3 toEye){
  vec3 world=cameraPosition-toEye*mat3(viewMatrix);
  vec3 p=(spineLocal*vec4(world,1.)).xyz/${px};
  p.z/=.96;
  p.y-=114.5;
  float gap=length(vec2(length(p.xz)-162.5,p.y))-21.6;
  return 1.-.37*smoothstep(-6.,9.,p.y)*exp(-max(0.,gap)/14.);
}
float block(vec3 ray,float radius){
  vec3 source=normalize(vec3(-.76,.43,.64));
  float d=dot(ray,source);
  float width=max(radius*.18,d*.57);
  float offset=length(ray-source*d);
  float cover=1.-smoothstep(radius-width,radius+width,offset);
  return cover*min(1.,radius*radius/(width*width))*smoothstep(.03*radius,.51*radius,d);
}

float panel(vec3 n,vec3 axis,vec2 extent,float softness){
  vec3 center=normalize(axis);
  vec3 x=normalize(cross(vec3(0.,1.,0.),center));
  vec3 y=cross(center,x);
  vec2 d=abs(vec2(dot(x,n),dot(y,n)))-extent;
  return (1.-smoothstep(-softness,softness,max(d.x,d.y)))*step(.0,dot(n,center));
}
`
export function finish(mesh){
  const name=mesh.material.name
  if(!finishes[name])return
  mesh.material.customProgramCacheKey=()=>name
  mesh.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,blockers)
    shader.fragmentShader=common+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 n=normalize(normal);
      float occlusion=vColor.g;
      vec3 vNose=(viewMatrix*vec4(noseBall,1.)).xyz+vViewPosition;
      vec3 vHead=(viewMatrix*vec4(headBall,1.)).xyz+vViewPosition;
      vec3 vBell=(viewMatrix*vec4(bellBall,1.)).xyz+vViewPosition;
      vec3 vBelly=(viewMatrix*vec4(bellyBall,1.)).xyz+vViewPosition;
      vec3 vLeft=(viewMatrix*vec4(leftPaw,1.)).xyz+vViewPosition;
      vec3 vRight=(viewMatrix*vec4(rightPaw,1.)).xyz+vViewPosition;
      ${finishes[name]}
      ${['Blue','Porcelain'].includes(name)?'outgoingLight*=contactAtCollar(vViewPosition);':''}
      #include <opaque_fragment>
    `)
  }
}
