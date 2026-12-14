import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { studioLight, finish, trackLights, floorLight } from '../assets/rig/light.js'
import { floorSolver } from '../assets/rig/ground.js'
import { faceDriver, expressions } from '../assets/rig/face-rig.js'
import { neckLift } from '../assets/rig/normals.js'
import { px } from '../assets/rig/geometry.mjs'

const { sin, cos, PI } = Math
const { degToRad, clamp, smoothstep, damp } = T.MathUtils
const { moves,scenes,props } = __CATALOG__
const height = 1.76

// Sample the baked quaternion, position, scale and morph curves unconditionally.
// The gaze and expression driver can otherwise leave stale mixer-cached values
// on the first frame after an override is removed.
function sampler(model,clip) {
  const tracks = clip.tracks.map(track=>{
    const {nodeName,propertyName} = T.PropertyBinding.parseTrackName(track.name)
    const dst = model.getObjectByName(nodeName)[propertyName]
    const curve = track.createInterpolant()
    if(propertyName==='morphTargetInfluences') return time=>{
      const weights=curve.evaluate(time)
      for(let i=0;i<weights.length;i++) dst[i]=weights[i]
    }
    return time=>dst.fromArray(curve.evaluate(time))
  })
  return time=>{ for(const write of tracks) write(time) }
}

// Save the actual current pose, including partial cross-fades. Interrupting a
// jump, a held expression or a complete spin always takes the shortest arc.
function transitions(model) {
  const bones=[], surfaces=[]
  model.traverse(node=>{
    if(node.isBone) bones.push({node,p:new T.Vector3(),q:new T.Quaternion(),s:new T.Vector3()})
    if(node.morphTargetInfluences) surfaces.push({dst:node.morphTargetInfluences,src:[]})
  })
  return {
    save() {
      for(const {node,p,q,s} of bones) {
        p.copy(node.position); q.copy(node.quaternion); s.copy(node.scale)
      }
      for(const row of surfaces) row.src=row.dst.slice()
    },
    mix(weight) {
      for(const {node,p,q,s} of bones) {
        node.position.lerp(p,weight)
        node.quaternion.slerp(q,weight)
        node.scale.lerp(s,weight)
      }
      for(const {dst,src} of surfaces) {
        for(let k=0;k<dst.length;k++) dst[k]+=(src[k]-dst[k])*weight
      }
    }
  }
}

export async function stage(canvas) {
  const response=await fetch('pet.glb')
  if(!response.ok) throw new Error('无法读取动作模型 '+response.status)
  const {scene:model,animations}=await new GLTFLoader().parseAsync(await response.arrayBuffer(),'')
  if(animations.length!==moves.length || animations.some((a,i)=>a.name!==moves[i].id || Math.abs(a.duration-moves[i].duration)>.001)) {
    throw new Error('动画与目录不一致')
  }
  const scene=new T.Scene(), bones={}
  const renderer=new T.WebGLRenderer({
    canvas, alpha:true, antialias:true, preserveDrawingBuffer:true, powerPreference:'low-power'
  })
  renderer.setClearColor(0,0)
  renderer.debug.onShaderError=(gl,program,vs,fs)=>{
    throw Error(gl.getProgramInfoLog(program)+' '+gl.getShaderInfoLog(vs)+' '+gl.getShaderInfoLog(fs))
  }
  scene.add(model)
  studioLight(renderer,scene)
  model.traverse(node=>{
    if(node.isSkinnedMesh) { node.frustumCulled=false; finish(node) }
    if(node.isBone) bones[node.name]=node
  })
  const gold=model.getObjectByName('Gold').material
  gold.envMap=scene.environment
  gold.envMapIntensity=.85
  const floor=floorSolver(model)
  const {place,shadow,reflection}=floorLight(scene,model)
  // Desktop wallpaper is transparent; don't mirror the feet into it.
  reflection.visible=false
  for(const spot of shadow.children) if(spot!==reflection) spot.material.color.set(0x172635)
  const face=faceDriver(model)
  const spineY=bones.Spine.position.y
  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,30)
  const target=new T.Vector3(0,.79,0)
  const clips=animations.map(a=>sampler(model,a))
  const takes=new Map()
  const shape=clip=>clip.tracks.map(t=>t.name+'/'+t.getValueSize()).sort().join('|')
  const binding=shape(animations[0])
  async function loadStory(row) {
    const file=await fetch('story/'+row.file)
    if(!file.ok) throw Error(row.id+' '+file.status)
    return new GLTFLoader().parseAsync(await file.arrayBuffer(),'')
  }
  await Promise.all(scenes.map(async row=>{
    // The tiny proxy meshes in each GLB only define morph channels. Never
    // render them, or add a second character to the transparent window.
    const {animations:[clip]}=await loadStory(row)
    if(clip.name!==row.id || Math.abs(clip.duration-row.duration)>.001 || shape(clip)!==binding)
      throw Error('剧情动作绑定不一致 '+row.id)
    takes.set(row.id,{move:row,sample:sampler(model,clip)})
  }))
  const stand=clips.find((_,i)=>moves[i].id==='Wave')
  const transition=transitions(model)
  // Only the real props are attached. Their curves and the character use
  // the exact same playhead, including the last frame while awaiting a tap.
  const objects=await Promise.all(props.map(async row=>{
    const {scene:object,animations}=await loadStory(row)
    object.visible=false
    bones[row.anchor].add(object)
    const players=new Map()
    for(const id of row.clips) {
      const clip=animations.find(a=>a.name===id)
      if(!clip || Math.abs(clip.duration-takes.get(id).move.duration)>.001) throw Error('道具时长不一致 '+id)
      players.set(id,sampler(object,clip))
    }
    return {id:row.id,object,players}
  }))
  const snack=objects[props.findIndex(p=>p.id==='Dorayaki')]?.object
  const rotor=objects.find(p=>p.id==='Copter')?.object.getObjectByName('Spin')
  const ray=new T.Raycaster()
  let offered=false
  let width=0, h=0, prevKey, blend=0, yaw=0, gazeX=0, gazeY=0, nextBlink=3.7
  let eyeX=0,eyeY=0,standing=false
  const pixel=new Uint8Array(4)
  const gl=renderer.getContext()
  function resize() {
    width=canvas.clientWidth
    h=canvas.clientHeight
    renderer.setPixelRatio(clamp(window.devicePixelRatio,1.5,2))
    renderer.setSize(width,h,false)
    camera.top=height/2
    camera.bottom=-camera.top
    camera.right=camera.top*width/h
    camera.left=-camera.right
    camera.updateProjectionMatrix()
  }
  resize()
  new ResizeObserver(resize).observe(canvas)

  function draw(state,clock,dt,point,applyRotor) {
    const playing=state.mode==='playing', asleep=state.mode==='sleep', held=state.mode==='drag'
    const expression=state.chapter || state.scene ? -1 : state.face>=0 ? state.face : state.storyFace
    const key=state.serial+'/'+expression
    if(key!==prevKey) {
      if(state.scene==='FlyIn' && state.elapsed===0) {
        blend=yaw=0
      } else if(prevKey!==undefined) {
        transition.save()
        blend=1
      }
      prevKey=key
    }
    const breath=sin(clock*2.05)
    const follow=state.gaze && !asleep && !held && point
    const gx=follow ? point.x : 0, gy=follow ? point.y : 0
    // The pupils lead a smooth, slightly heavier head on direction changes.
    eyeX=damp(eyeX,gx,15,dt)
    eyeY=damp(eyeY,gy,15,dt)
    gazeX=damp(gazeX,gx,8.5,dt)
    gazeY=damp(gazeY,gy,8.5,dt)
    const take=takes.get(state.scene)
    for(const {id,object,players} of objects) {
      const play=players.get(state.scene)
      object.visible=!!play
      if(!play) continue
      play(state.elapsed)
      if(id==='Computer') {
        const d=take.move.duration
        object.scale.setScalar(smoothstep(state.elapsed,0,.22)*(1-smoothstep(state.elapsed,d-.22,d)))
      }
    }
    if(applyRotor && rotor) applyRotor(rotor)
    offered=state.scene==='SnackOffer'
    const move=take?.move??moves[state.index]
    bones.Spine.position.y=spineY
    if(playing) {
      const sample=take?.sample??clips[state.index]
      sample(state.elapsed)
      if(state.feedback && expression<0) {
        // A smiling nod for an acknowledgment. On a deferral, the eyes
        // lead a quick glance toward the clock before the first nod.
        const t=state.elapsed, later=state.feedback==='later'
        const glance=later?smoothstep(t,0,.27)*(1-smoothstep(t,.46,.84)):0
        const smile=smoothstep(t,.08,.5)*(1-smoothstep(t,1.8,2.78))
        const lid=later?1-smoothstep(Math.abs(t-.92),.035,.16):
          smoothstep(t,.43,.72)*(1-smoothstep(t,1.08,1.47))
        bones.Head.rotateY(degToRad(7)*glance)
        face({blinkL:lid,blinkR:lid,arc:1,lookX:.61*glance,lookY:.68*glance,
          iris:.32,open:.09+(later?.02:.25)*smile,smile:.82,width:-.29,blush:smile*(later?.14:.48)})
        face.refresh(neckLift(bones.Head.quaternion))
      }
    } else {
      stand(0)
      bones.Spine.rotation.x=degToRad((asleep ? 4 : 0)+breath*.7)
      bones.Spine.position.y=spineY+.0028*breath
      bones.Head.rotation.set(
        degToRad(asleep ? 13+breath*1.8 : held ? -6 : -gazeY*5+breath*.85),
        degToRad(asleep ? -4 : gazeX*9),
        degToRad(asleep ? -8 : held ? 6*sin(clock*7) : 1.65*sin(clock*1.37)-gazeX*3)
      )
      bones.Bell.rotation.z=degToRad((held?14:2)*sin(clock*(held?10:2)))
      bones.Tail.rotation.y=degToRad(13*sin(clock*1.76))
      if(held) {
        bones.Thigh_L.rotation.x=-.23+.19*sin(clock*9)
        bones.Thigh_R.rotation.x=-.23-.19*sin(clock*9)
        bones.Root.position.y+=.054
      }
      if(clock>nextBlink+.14) nextBlink=clock+2.7+Math.random()*3.9
      const lid=1-smoothstep(Math.abs(clock-nextBlink),.012,.109)
      face(asleep ? expressions[10][1] : held ? expressions[4][1] : {
        blinkL:lid,blinkR:lid,arc:.55,open:.105+.025*breath,
        lookX:.78*eyeX,lookY:.8*eyeY+.04,iris:.1
      })
    }
    if(expression>=0 && !asleep && !held) {
      face(expressions[expression][1])
      face.refresh(neckLift(bones.Head.quaternion))
    }
    if(blend>0) {
      blend=Math.max(0,blend-dt/.21)
      transition.mix(smoothstep(blend,0,1))
    }
    const side={Run:48,Kick:36,March:25,Bow:-21}
    const aim=playing ? side[move.id] ?? (move.view[0]+move.view[1])*.14 : 0
    yaw=damp(yaw,degToRad(aim),7,dt)
    camera.position.setFromSphericalCoords(6,PI/2-degToRad(4.5),yaw).add(target)
    camera.lookAt(target)
    scene.environmentRotation.y=gold.envMapRotation.y=yaw
    const contact=floor(null)
    place(contact)
    const lift=Math.min(contact[0].y,contact[1].y)
    shadow.children[0].material.opacity=held || lift>.65 ? 0 : .18*Math.exp(-7*lift)
    trackLights(bones)
    standing=state.mode==='idle' && blend===0
    renderer.render(scene,camera)
  }

  function opaque(x,y) {
    if(x<0||y<0||x>=width||y>=h) return false
    const u=Math.floor(x*canvas.width/width), v=canvas.height-1-Math.floor(y*canvas.height/h)
    gl.readPixels(u,v,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    return pixel[3]>145
  }
  const local=new T.Vector3()
  function project(bone,x=0,y=0,z=0) {
    local.set(x*px,y*px,z*px).applyMatrix4(bones[bone].matrixWorld).project(camera)
    return {x:(local.x+1)*width*.5,y:(1-local.y)*h*.5}
  }
  function hit(x,y) {
    if(standing) {
      // An inscribed disc is always solid and the far corners are always
      // clear. Only the silhouette needs a synchronous framebuffer read.
      const center=project('Head',0,18)
      const distance=Math.hypot(x-center.x,y-center.y)*height/h
      if(distance<.32) return true
      if(y<h*.56 && distance>.5) return false
    }
    return opaque(x,y)
  }
  function zone(x,y) {
    if(offered && snack?.visible) {
      ray.setFromCamera({x:2*x/width-1,y:1-2*y/h},camera)
      if(ray.intersectObject(snack,true).length) return 'snack'
    }
    const near=(p,r)=>Math.hypot(x-p.x,y-p.y)<r*h/height
    if(near(project('Bell',0,-27.5,24),.079)) return 'bell'
    if(near(project('Head',0,129,268),.073)) return 'nose'
    for(const side of ['L','R']) {
      if(near(project('Hand_'+side),.094)) return 'hand'
      if(near(project('Foot_'+side),.12)) return 'foot'
    }
    if(near(project('Head',0,18),.409)) return 'head'
    return 'belly'
  }
  function handSide(x,y) {
    const distance=p=>Math.hypot(p.x-x,p.y-y)
    return distance(project('Hand_L'))<distance(project('Hand_R'))?'L':'R'
  }
  return { draw,opaque,hit,zone,handSide,resize }
}
