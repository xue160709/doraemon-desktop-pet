// The review uses the shipping GLBs, light setup and lazy sampler. No
// procedural character poses, replacement meshes or retouched stills.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {finish,studioLight,floorLight,trackLights} from '../light.js'
import {floorSolver} from '../ground.js'
import {faceDriver} from '../face-rig.js'
import {lazySampler} from '../../../src/sampler.js'
import {affectExpressions as firstFaces,affectMotions as firstBank,applyAffectProp} from '../affect.js'
import {negativeMotions,negativeExpressions} from './negative.js'
import {negativeSheets,smallBeats} from './negative/sheets.js'

const negative=typeof __NEGATIVE__!=='undefined'&&__NEGATIVE__
const affectMotions=negative?negativeMotions:firstBank
const affectExpressions=negative?negativeExpressions:firstFaces

const loader=new GLTFLoader()
const load=async name=>loader.parseAsync(await (await fetch('/'+name+'.glb')).arrayBuffer(),'')
const rad=T.MathUtils.degToRad
const motions=new Map(affectMotions.map(m=>[m.id,m]))
window.boot=async function(width){
  const {scene:model,animations}=await load('Doraemon-Actions')
  const bones={},scene=new T.Scene()
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(width,width,false)
  scene.add(model)
  model.traverse(n=>{
    if(n.isSkinnedMesh){n.frustumCulled=false;finish(n)}
    if(n.isBone)bones[n.name]=n
  })
  studioLight(renderer,scene)
  const gold=model.getObjectByName('Gold').material
  gold.envMap=scene.environment;gold.envMapIntensity=.85
  const address=new Map()
  for(const {id} of affectMotions){
    const {animations:[clip]}=await load(id)
    address.set(id,lazySampler(model,clip))
  }
  const slots=[]
  for(const id of negative?[]:['Wrapper','Dorayaki']){
    const {scene:object,animations:anims}=await load(id)
    bones.Spine.add(object)
    slots.push({id,object,players:new Map(anims.map(a=>[a.name,lazySampler(object,a)]))})
  }
  const face=faceDriver(model),rest=lazySampler(model,animations.find(a=>a.name==='Wave'))
  const floor=floorSolver(model),{place,shadow}=floorLight(scene,model,{reflect:false})
  for(const spot of shadow.children)spot.material.color.set(0x172635)
  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,30)
  function actor(id,seconds=0,yaw=0,elev=4.5,span=1.48,y=.64,x=0,z=0){
    for(const item of slots)item.object.visible=false
    if(typeof id==='number'){
      rest(0)
      face(affectExpressions[id][1],0)
    }else{
      address.get(id)(seconds)
      if(!negative)applyAffectProp(id,seconds/motions.get(id).duration,slots)
    }
    const target=new T.Vector3(x,y,z)
    camera.zoom=2/span
    camera.updateProjectionMatrix()
    camera.position.setFromSphericalCoords(6,Math.PI/2-rad(elev),rad(yaw)).add(target)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    scene.environmentRotation.y=gold.envMapRotation.y=rad(yaw)
    const contact=floor(null)
    place(contact)
    shadow.children[0].material.opacity=.18*Math.exp(-7*Math.min(...contact.map(p=>p.y)))
    trackLights(bones,camera)
    renderer.render(scene,camera)
    return renderer.domElement
  }
  const blue='#006eb8',dark='#153858',grey='#58728a',line='#d7e6ee',pale='#eff6fa'
  function canvas(w,h,bg='#ffffff'){
    const el=document.createElement('canvas')
    el.width=w;el.height=h
    const c=el.getContext('2d',{alpha:false})
    c.imageSmoothingQuality='high'
    c.textBaseline='middle'
    c.fillStyle=bg;c.fillRect(0,0,w,h)
    return c
  }
  function label(c,text,x,y,size,color=dark,weight=600,align='left'){
    c.font=weight+' '+size+'px "PingFang SC", "Microsoft Yahei", sans-serif'
    c.fillStyle=color;c.textAlign=align;c.fillText(text,x,y)
  }
  function pad(n){return String(n).padStart(2,'0')}
  function data(c,type='image/png'){return c.canvas.toDataURL(type,.97).split(',')[1]}
  function sheets(rows,w){
    const h=w+44,head=49
    const c=canvas(4*w,rows.length*(head+h),line)
    rows.forEach(([title,id,shots],i)=>{
      const off=i*(head+h)
      c.fillStyle=pale;c.fillRect(0,off,4*w,head-1)
      label(c,title,22,off+24,21,blue)
      label(c,id+'    /    '+motions.get(id).duration.toFixed(1)+' s',4*w-22,off+24,16,grey,500,'right')
      shots.forEach(([s,caption,yaw=0,elev=4.5,span=1.49,y=.64,x=0,z=0],j)=>{
        const ax=j*w,ay=off+head
        c.fillStyle='#fff';c.fillRect(ax,ay,w-1,h-1)
        c.drawImage(actor(id,s,yaw,elev,span,y,x,z),ax,ay,w-1,w-1)
        label(c,caption,ax+18,ay+w+15,17)
        label(c,s.toFixed(2)+' s',ax+w-18,ay+w+15,15,grey,500,'right')
      })
    })
    return data(c)
  }
  window.faces=()=>{
    const cols=negative?4:3,w=360,h=w+50,c=canvas(w*cols,h*2,line)
    affectExpressions.forEach(([title],i)=>{
      const x=i%cols*w,y=Math.floor(i/cols)*h
      c.fillStyle='#fff';c.fillRect(x,y,w-1,h-1)
      c.drawImage(actor(i,0,0,4.5,.998,.852),x,y,w-1,w-1)
      label(c,title,x+w/2,y+w+17,23,dark,600,'center')
    })
    return data(c)
  }
  window.first=()=>sheets([
    ['轻抚 · 观众左侧','NuzzleL',[[.25,'视线先跟过去'],[.9,'左靠'],[1.59,'再蹭一下'],[2.4,'回正']]],
    ['轻抚 · 观众右侧','NuzzleR',[[.25,'看向手心'],[.9,'右靠'],[1.59,'再蹭一下'],[2.4,'回正']]],
    ['安静陪伴','QuietCompany',[[3.6,'看看旁边'],[5.5,'回头听你'],[6.19,'轻轻点头'],[9.05,'放松站好']]],
    ['慢慢和好','MakePeace',[[.2,'还背着身'],[1.48,'回头看你'],[2.56,'迟疑半步'],[3.7,'靠过来']]]
  ],305)
  window.second=()=>sheets([
    ['指着线索求助','PointClue',[[1.15,'看地图'],[2.4,'碰红叉'],[3.26,'抬眼问你'],[4.6,'收好地图']]],
    ['轻轻邀请','InviteSoft',[[.76,'抬手'],[1.07,'招一下'],[1.93,'等一等'],[3.25,'放下手']]],
    ['认出老朋友','Recognize',[[.1,'四处看看'],[.8,'眼睛先亮'],[1.39,'探身确认'],[2.02,'挥手打招呼']]],
    ['接住小半块','ReceiveGift',[[.61,'发现小半块'],[1.6,'双手接稳'],[2.44,'护在胸前'],[3.37,'抬头道谢']]]
  ],305)
  window.detail=()=>sheets([
    ['红叉与左手掌','PointClue',[[1.47,'指之前',0,6,.76,.37,0,.28],[2.4,'触点正面',0,6,.76,.37,0,.28],[2.4,'触点侧面',72,11,.82,.37,.07,.24],[3.16,'手回纸边',-31,6,.78,.37,0,.26]]],
    ['小半块与双手','ReceiveGift',[[1.2,'靠近',0,5,.76,.359,0,.28],[1.6,'接触',0,5,.76,.359,0,.28],[2.41,'收稳',60,12,.85,.375,.04,.237],[3.4,'手与胸口',-90,0,.8,.365,0,.225]]],
    ['转身与落脚','MakePeace',[[.91,'起步',0,6,1.18,.445],[1.32,'转身',0,6,1.18,.445],[2.55,'犹豫',60,6,1.18,.445],[3.56,'迈近',-65,6,1.18,.445]]],
    ['前伸时的肩肘','ReceiveGift',[[.8,'背面',180,5,1.1,.44],[1.25,'左侧',75,5,1.1,.44],[1.6,'右侧',-66,7,1.1,.44],[2.45,'背面',180,5,1.1,.44]]]
  ],308)
  window.acting=()=>sheets([
    ['拿图与收图','PointClue',[[.53,'取出'],[.71,'看纸背'],[.9,'沿折痕展开'],[4.03,'放回']]],
    ['碰红叉与求助','PointClue',[[1.42,'找线索'],[2.27,'确认位置'],[2.64,'抬眼'],[3.14,'等你帮忙']]],
    ['肩肘与夹层','ReceiveGift',[[.72,'张开手'],[1.39,'靠近'],[1.6,'接稳',47,8,1,.4,0,.19],[2.45,'护住',34,8,1,.4,0,.19]]],
    ['转身与眼神','MakePeace',[[1.62,'回身'],[1.96,'气消一半'],[2.38,'眉先松'],[2.79,'缓缓抬头']]]
  ],288)
  if(negative)negativeSheets(sheets)
  window.size=()=>{
    const w=180,h=215,c=canvas(w*6,h*4,line)
    const shots=negative?smallBeats(affectMotions):Array.from({length:18},(_,i)=>['QuietCompany',i*30/17%12,(i*30/17).toFixed(1)+' s'])
    if(!negative)for(const [i,[label]] of affectExpressions.entries())shots.push([i,0,label])
    shots.forEach(([id,s,labelText],i)=>{
      const x=i%6*w,y=Math.floor(i/6)*h
      c.fillStyle='#fff';c.fillRect(x,y,w-1,h-1)
      c.drawImage(actor(id,s,0,4.5,1.76,.79),x,y,w-1,w-1)
      label(c,labelText,x+w/2,y+w+12,14,dark,500,'center')
    })
    return data(c)
  }
  const film=canvas(960,800)
  window.frame=(i,k,frames)=>{
    const motion=affectMotions[i],s=k/30
    const c=film
    c.fillStyle='#fff';c.fillRect(0,0,960,800)
    c.drawImage(actor(motion.id,s),120,0,720,720)
    c.fillStyle=pale;c.fillRect(0,720,960,80)
    label(c,pad(i+1)+'   /   08',36,759,21,blue,600)
    label(c,motion.label,480,759,27,dark,600,'center')
    label(c,s.toFixed(2)+' s',924,759,20,grey,500,'right')
    c.fillStyle=line;c.fillRect(0,719,960,3)
    c.fillStyle=blue;c.fillRect(0,719,960*(k+1)/frames,3)
    return data(c,'image/jpeg')
  }
  window.checkView=(...args)=>{
    const c=canvas(width,width)
    c.drawImage(actor(...args),0,0)
    return data(c)
  }
}
