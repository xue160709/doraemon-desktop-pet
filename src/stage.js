import {applyAffectProp} from '../assets/rig/affect.js'
import {doorMask} from '../assets/story/door-mask.mjs'
import {micBridge} from './singing.js'
import {lazySampler} from './sampler.js'
import {feelingFace,firstFeelingFace} from './feelings.js'
import {memoryFace} from './memory-cues.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { studioLight, finish, trackLights, floorLight } from '../assets/rig/light.js'
import { floorSolver } from '../assets/rig/ground.js'
import { faceDriver, expressions, faceNames } from '../assets/rig/face-rig.js'
import { neckLift } from '../assets/rig/normals.js'
import { px } from '../assets/rig/geometry.mjs'

const { sin, PI } = Math
const { degToRad, clamp, smoothstep, damp } = T.MathUtils
const { moves, props, affectFaces } = __CATALOG__
const scenes=[...__CATALOG__.scenes,...__CATALOG__.affect]
const facePresets = [...expressions.map(([,params])=>params), ...scenes.find(s=>s.id==='Sing').expressions.map(e=>e.face), ...affectFaces.map(e=>e.face)]
const HEIGHT = 1.76, SIDE_YAW = { Run: 48, Kick: 36, March: 25, Bow: -21 }

function poseSnapshot(model,only) {
  const bones = [], surfaces = []
  model.traverse(n => {
    if (n.isBone && (!only || only.includes(n.name))) bones.push({ n, p: new T.Vector3(), q: new T.Quaternion(), s: new T.Vector3() })
    if (n.morphTargetInfluences) surfaces.push({ dst: n.morphTargetInfluences, src: new Float32Array(n.morphTargetInfluences.length) })
  })
  return {
    save() {
      for (const { n, p, q, s } of bones) { p.copy(n.position); q.copy(n.quaternion); s.copy(n.scale) }
      for (const { dst, src } of surfaces) src.set(dst)
    },
    restore() {
      for (const { n, p, q, s } of bones) { n.position.copy(p); n.quaternion.copy(q); n.scale.copy(s) }
      for (const { dst, src } of surfaces) for (let k = 0; k < dst.length; k++) dst[k] = src[k]
    },
    mix(w) {
      for (const { n, p, q, s } of bones) { n.position.lerp(p, w); n.quaternion.slerp(q, w); n.scale.lerp(s, w) }
      for (const { dst, src } of surfaces) for (let k = 0; k < dst.length; k++) dst[k] += (src[k] - dst[k]) * w
    }
  }
}

export async function stage(canvas) {
  const loader = new GLTFLoader()
  const fetchGlb = async (url, label) => {
    const res = await fetch(url)
    if (!res.ok) throw new Error(label + ' ' + res.status)
    return loader.parseAsync(await res.arrayBuffer(), '')
  }
  const loading = Promise.all([
    fetchGlb('pet.glb', '无法读取动作模型'),
    fetchGlb('story/' + __CATALOG__.takes.file, '无法读取剧情动作'),
    Promise.all(props.map(r => fetchGlb('story/' + r.file, r.id)))
  ])
  // Prepare the HDR lighting while the model and clips are in flight.
  const scene = new T.Scene(), bones = {}
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' })
  renderer.setClearColor(0, 0)
  renderer.debug.onShaderError = (gl, p, vs, fs) => { throw Error(gl.getProgramInfoLog(p) + ' ' + gl.getShaderInfoLog(vs) + ' ' + gl.getShaderInfoLog(fs)) }
  studioLight(renderer, scene)
  const [mainGltf, storyGltf, propGltfs] = await loading
  const { scene: model, animations } = mainGltf
  if (animations.length !== moves.length || animations.some((a, i) => a.name !== moves[i].id || Math.abs(a.duration - moves[i].duration) > .001))
    throw new Error('动画与目录不一致')

  scene.add(model)
  model.traverse(n => {
    if (n.isSkinnedMesh) { n.frustumCulled = false; finish(n) }
    if (n.isBone) bones[n.name] = n
  })
  const gold = model.getObjectByName('Gold').material
  gold.envMap = scene.environment; gold.envMapIntensity = .85

  const floor = floorSolver(model), { place, shadow } = floorLight(scene, model, { reflect: false })
  for (const spot of shadow.children) spot.material.color.set(0x172635)
  const face = faceDriver(model), spineY = bones.Spine.position.y
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 30), target = new T.Vector3(0, .79, 0)
  // The contact and light solvers need up-to-date bones before rendering.
  // Keep the renderer from traversing the same skeleton a second time.
  scene.matrixWorldAutoUpdate = false
  scene.updateMatrixWorld(true)
  const clips = animations.map(a => lazySampler(model, a))
  if (storyGltf.animations.length !== scenes.length) throw Error('剧情动作数量与目录不一致')
  const takes = new Map(scenes.map((row, i) => {
    const clip = storyGltf.animations[i]
    if (clip.name !== row.id || Math.abs(clip.duration - row.duration) > .001) throw Error('剧情动作绑定不一致 ' + row.id)
    return [row.id, { move: row, sample: lazySampler(model, clip) }]
  }))

  const restPose = poseSnapshot(model), transition = poseSnapshot(model)
  const authoredFace=poseSnapshot(model,faceNames)
  const marker=(id,event)=>takes.get(id).move.markers.find(m=>m.event===event).at
  const askAt=marker('PointClue','map.ask'),emptyAt=marker('PaperOpen','paper.empty'),drawAt=marker('PaperSketch','paper.draw')
  // Keep the hands, paper and landing on their authored trajectories. Only
  // shade the face after the event occurs, then blend back before the reply.
  function storyExpression(state,move) {
    const t=state.elapsed
    const {cause,feeling}=state.affect??{}
    const preset=facePresets[feelingFace(feeling)]
    if(!preset) return
    let w=0
    if(cause==='stage' && move.id==='Jump') {
      w=.78*smoothstep(t,0,.22)*(1-smoothstep(t,1.05,move.duration))
      if(state.stageEase) w*=1-smoothstep(t,state.stageEase,state.stageEase+.52)
    }
    if(cause==='clue' && move.id==='PointClue')
      w=.78*smoothstep(t,askAt,askAt+.32)*(1-smoothstep(t,move.duration-.48,move.duration))
    if(cause==='emptyPaper') {
      if(move.id==='PaperOpen') w=.9*smoothstep(t,emptyAt,move.duration)
      if(move.id==='PaperSketch') w=.9*(1-smoothstep(t,drawAt,drawAt+.55))
    }
    if(w>0) {
      authoredFace.save()
      face(preset,neckLift(bones.Head.quaternion))
      authoredFace.mix(1-w)
    }
  }
  clips[moves.findIndex(m => m.id === 'Wave')](0); restPose.save()

  const objects = props.map((row, i) => {
    const { scene: object, animations: anims } = propGltfs[i]
    object.visible = false; bones[row.anchor].add(object)
    const players = new Map(row.clips.map(id => {
      const clip = anims.find(a => a.name === id)
      if (!clip || Math.abs(clip.duration - takes.get(id).move.duration) > .001) throw Error('道具时长不一致 ' + id)
      return [id, lazySampler(object, clip)]
    }))
    return { id: row.id, object, players }
  })
  const door = props.findIndex(p => p.id === 'AnywhereDoor')
  const mask = doorMask(model, {clips: scenes}, {
    row: props[door], scene: objects[door].object, parent: bones.Root
  })
  const snack = objects[props.findIndex(p => p.id === 'Dorayaki')]?.object
  const rotor = objects.find(p => p.id === 'Copter')?.object.getObjectByName('Spin')
  const ray = new T.Raycaster(), rayPt = { x: 0, y: 0 }, pixel = new Uint8Array(4), gl = renderer.getContext()
  const softFace = {}, defaults=Object.keys(expressions[0][1])
  const idleFace = { blinkL: 0, blinkR: 0, arc: .55, open: .105, lookX: 0, lookY: 0, iris: .1 }
  const fbFace = { blinkL: 0, blinkR: 0, arc: 1, lookX: 0, lookY: 0, iris: .32, open: .09, smile: .82, width: -.29, blush: 0 }
  const local = new T.Vector3(), projected = { x: 0, y: 0 }

  let offered = false, width = 0, h = 0, prevKey, blend = 0, yaw = 0, gazeX = 0, gazeY = 0
  let nextBlink = 3.7, eyeX = 0, eyeY = 0, standing = false, hitX = -1, hitY = -1

  const density = () => clamp(window.devicePixelRatio, 1.5, 2)
  function resize() {
    const w = canvas.clientWidth, height = canvas.clientHeight
    const ratio = density()
    if (!w || !height || (w === width && height === h && ratio === renderer.getPixelRatio())) return false
    width = w; h = height
    // setPixelRatio calls setSize internally. Resize the buffer once at
    // the new dimensions instead of first clearing a full-size old one.
    renderer.setDrawingBufferSize(width, h, ratio)
    camera.top = HEIGHT / 2; camera.bottom = -camera.top
    camera.right = camera.top * width / h; camera.left = -camera.right
    camera.updateProjectionMatrix(); hitX = -1
    return true
  }
  function repaint() {
    // Resizing clears the WebGL buffer after the frame callback. Repaint
    // the current pose immediately, including during paused reminders.
    if (resize()) renderer.render(scene, camera)
  }
  // A move between screens can change density without a resize or a media
  // query event. Use the existing visible-window clock, even while paused.
  let checkAt = 0
  function checkDensity(now) {
    if (now < checkAt) return
    checkAt = now + 500
    if (density() !== renderer.getPixelRatio()) repaint()
  }
  resize()
  new ResizeObserver(repaint).observe(canvas)

  const spin=moves.findIndex(m=>m.id==='Spin')
  function draw(state, clock, dt, point, applyRotor, mouth, gesture) {
    if(gesture){
      const {type,t,u,start}=gesture
      state={mode:'idle',serial:'gesture-'+start,index:0,scene:null,face:-1,storyFace:-1,idleFace:-1,gaze:true}
      if(type==='give' || type==='invite') Object.assign(state,{mode:'playing',scene:'InviteSoft',elapsed:u*3.4})
      if(type==='dizzy' && t<1.12) Object.assign(state,{mode:'playing',index:spin,elapsed:t/1.12*moves[spin].duration})
    }
    const playing = state.mode === 'playing', asleep = state.mode === 'sleep', held = state.mode === 'drag'
    const expression = state.chapter || state.scene ? -1 : state.face >= 0 ? state.face : state.storyFace
    const key = state.serial + '/' + expression + '/' + (state.mode==='idle' && expression<0?state.idleFace:'')
    const entering = key !== prevKey
    if (entering) {
      if ((state.scene === 'FlyIn' || state.scene === 'DoorIn') && state.elapsed === 0) blend = yaw = 0
      else if (prevKey !== undefined) { transition.save(); blend = 1 }
      prevKey = key
    }
    const breath = sin(clock * 2.05), follow = state.gaze && !asleep && !held && point
    const gx = follow ? point.x : 0, gy = follow ? point.y : 0
    eyeX = damp(eyeX, gx, 15, dt); eyeY = damp(eyeY, gy, 15, dt)
    gazeX = damp(gazeX, gx, 8.5, dt); gazeY = damp(gazeY, gy, 8.5, dt)

    const take = state.scene ? takes.get(state.scene) : null
    const bridge = state.scene==='Sing' && !state.manual ? micBridge(state.elapsed) : null
    for (const { id, object, players } of objects) {
      const play = state.scene ? players.get(state.scene) : null
      object.visible = !!play
      if (!play) continue
      play(state.elapsed,bridge)
      if (id === 'Microphone' && !state.manual) {
        object.scale.setScalar(1)
      } else if (id === 'Computer' || id === 'Microphone') {
        const d = take.move.duration
        object.scale.setScalar(smoothstep(state.elapsed, 0, .22) * (1 - smoothstep(state.elapsed, d - .22, d)))
      }
    }
    if (state.scene==='ReceiveGift' || state.scene==='PointClue')
      applyAffectProp(state.scene,clamp(state.elapsed/take.move.duration,0,1),objects)
    if (applyRotor && rotor) applyRotor(rotor)
    offered = state.scene === 'SnackOffer'
    const move = take?.move ?? moves[state.index]
    bones.Spine.position.y = spineY

    if (playing) {
      (take?.sample ?? clips[state.index])(state.elapsed,bridge)
      if(state.affect?.feeling) storyExpression(state,move)
      if(state.memoryCue && state.face<0 && !state.activity?.notice) {
        const glance=memoryFace(state.memoryCue,state.elapsed)
        if(glance) {
          authoredFace.save()
          face({...facePresets[glance.index],...glance.params},neckLift(bones.Head.quaternion))
          authoredFace.mix(1-glance.weight)
        }
      }
      if (mouth && state.scene==='Sing') face.mouth(mouth,neckLift(bones.Head.quaternion))
      if (state.scene==='Sing') {
        face.smoothMouth(entering || (state.manual && !mouth) ? 1 : state.paused ? 0 : 1-Math.exp(-Math.min(dt,.04)/.045))
      }
      if (state.feedback && expression < 0) {
        const t = state.elapsed, later = state.feedback === 'later'
        const glance = later ? smoothstep(t, 0, .27) * (1 - smoothstep(t, .46, .84)) : 0
        const smile = smoothstep(t, .08, .5) * (1 - smoothstep(t, 1.8, 2.78))
        const lid = later ? 1 - smoothstep(Math.abs(t - .92), .035, .16) : smoothstep(t, .43, .72) * (1 - smoothstep(t, 1.08, 1.47))
        bones.Head.rotateY(degToRad(7) * glance)
        Object.assign(fbFace, { blinkL: lid, blinkR: lid, lookX: .61 * glance, lookY: .68 * glance, open: .09 + (later ? .02 : .25) * smile, blush: smile * (later ? .14 : .48) })
        face(fbFace, neckLift(bones.Head.quaternion))
      }
    } else {
      restPose.restore()
      bones.Spine.rotation.x = degToRad((asleep ? 4 : 0) + breath * .7)
      bones.Spine.position.y = spineY + .0028 * breath
      bones.Head.rotation.set(
        degToRad(asleep ? 13 + breath * 1.8 : held ? -6 : -gazeY * 5 + breath * .85),
        degToRad(asleep ? -4 : gazeX * 9),
        degToRad(asleep ? -8 : held ? 6 * sin(clock * 7) : 1.65 * sin(clock * 1.37) - gazeX * 3)
      )
      bones.Bell.rotation.z = degToRad((held ? 14 : 2) * sin(clock * (held ? 10 : 2)))
      bones.Tail.rotation.y = degToRad(13 * sin(clock * 1.76))
      if (held) {
        bones.Thigh_L.rotation.x = -.23 + .19 * sin(clock * 9)
        bones.Thigh_R.rotation.x = -.23 - .19 * sin(clock * 9)
        bones.Root.position.y += .054
      }
      if (clock > nextBlink + .14) nextBlink = clock + 2.7 + Math.random() * 3.9
      if (asleep || held) face(expressions[asleep ? 10 : 4][1], 0)
      else if (expression < 0) {
        idleFace.blinkL = idleFace.blinkR = 1 - smoothstep(Math.abs(clock - nextBlink), .012, .109)
        idleFace.open = .105 + .025 * breath; idleFace.lookX = .78 * eyeX; idleFace.lookY = .8 * eyeY + .04
        const preset=facePresets[state.idleFace]
        if(!preset) face(idleFace,0)
        else {
          // Never freeze the authored smile, closed eyelids or gaze. Keep
          // tracking and the natural blink clock alive between reactions.
          const after=state.idleFace>=firstFeelingFace
          const mix=after?.34:state.idleFace>=35?.84:.62
          for(const name of defaults) softFace[name]=T.MathUtils.lerp(idleFace[name]??expressions[0][1][name],preset[name],mix)
          softFace.blinkL=Math.max(idleFace.blinkL,softFace.blinkL)
          softFace.blinkR=Math.max(idleFace.blinkR,softFace.blinkR)
          softFace.lookX=clamp(.72*idleFace.lookX+.55*preset.lookX,-1,1)
          softFace.lookY=clamp(.72*idleFace.lookY+.55*preset.lookY,-1,1)
          if(after) {
            // The clip already wiped the tears and relaxed the brows. Leave
            // a glance, not another cry, gasp or scowl, at the hand-off.
            softFace.tears=softFace.brow=softFace.bias=0
            softFace.open=Math.min(.09,softFace.open)
            softFace.smile=Math.min(.46,softFace.smile)
          }
          face(softFace,0)
        }
      }
    }
    if (expression >= 0 && !asleep && !held) face(facePresets[expression], neckLift(bones.Head.quaternion))
    let prizeZoom=1
    if(gesture){
      const {type,u,t,side}=gesture
      if(type==='slap'){
        const bounce=sin(Math.PI*u)*Math.exp(-u*2)
        bones['UpperArm_'+side].rotateZ((side==='L'?1:-1)*bounce*.66)
        bones['Forearm_'+side].rotateY((side==='L'?-1:1)*bounce*.5)
        face(expressions[2][1],0)
      }else if(type==='hold'){
        const lift=.68+.06*sin(t*6)
        bones['UpperArm_'+side].rotateZ((side==='L'?1:-1)*lift)
        bones['Forearm_'+side].rotateY((side==='L'?-1:1)*.48)
        bones.Head.rotateZ((side==='L'?-1:1)*.12)
        face({...expressions[2][1],lookX:side==='L'?.45:-.45},0)
      }else if(type==='pocket'){
        const prize=gesture.prize,peek=smoothstep(t,.24,.73)*(1-smoothstep(t,1.5,1.91))
        bones.Head.rotateX(.32*sin(Math.PI*Math.min(1,t/.76))-(prize==='copter'?.21:0)*peek)
        bones.Head.rotateY(-.26*peek)
        if(prize==='empty')bones.Head.rotateZ(.27*sin(t*8)*peek)
        else bones.UpperArm_R.rotateZ(-peek*(prize==='snack'?1.05:.64))
        if(prize==='grow' || prize==='shrink')prizeZoom=1+(prize==='grow'?.09:-.34)*peek
        const happy=prize==='snack' || prize==='copter'
        face({...expressions[t<.46 || !happy?8:2][1],lookY:-.7+peek*(prize==='copter'?1.4:.8),lookX:-.68*peek},0)
      }else if(type==='watch'){
        bones.Head.rotateY(.33*sin(28*t))
        face({...expressions[8][1],lookX:sin(28*t)},0)
      }else if(type==='dizzy' && t>=1.12){
        const fall=smoothstep(t,1.12,1.54)*(1-smoothstep(t,2.22,2.70))
        bones.Root.rotation.z+=fall*1.36
        bones.Root.position.x+=fall*.56
        bones.Root.position.y+=fall*.12
        bones.Head.rotateZ(.15*sin(17*t)*fall)
        face(expressions[10][1],0)
      }
    }
    if(state.mouseFlight){
      const {lean,flight}=state.mouseFlight
      const swing=sin(clock*7)*.09*flight
      bones.Spine.rotateX(lean*.19)
      bones.Head.rotateX(flight*.18-lean*.09)
      bones.Thigh_L.rotateX(lean*.18+swing)
      bones.Thigh_R.rotateX(lean*.18-swing)
    }
    if (blend > 0) { blend = Math.max(0, blend - dt / .21); transition.mix(smoothstep(blend, 0, 1)) }
    const aim = state.mouseYaw ?? (playing ? SIDE_YAW[move.id] ?? (move.view[0] + move.view[1]) * .14 : 0)
    yaw = damp(yaw, degToRad(aim), 7, dt)
    // Pull back while the door is on stage, returning to the idle framing.
    const portal = move?.portal
    const edge = move?.id === 'DoorIn' ? move.duration - state.elapsed : state.elapsed
    const wide = portal ? smoothstep(edge, 0, .55) : 0
    const [x,y,z,span] = portal?.view ?? [0,.79,0,HEIGHT]
    target.set(x * wide, .79 + (y - .79) * wide, z * wide)
    const zoom = prizeZoom*T.MathUtils.lerp(1, Math.min(HEIGHT / 2.1, 2 * camera.right / span), wide)
    if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix() }
    camera.position.setFromSphericalCoords(6, PI / 2 - degToRad(4.5), yaw).add(target)
    camera.lookAt(target); camera.updateMatrixWorld()
    scene.environmentRotation.y = gold.envMapRotation.y = yaw
    const contact = floor(null)
    place(contact)
    const lift = Math.min(contact[0].y, contact[1].y)
    shadow.children[0].material.opacity = held || lift > .65 ? 0 : .18 * Math.exp(-7 * lift) * (1-(state.mouseFlight?.flight??0))
    mask.set(state.scene, state.elapsed)
    mask.placeShadow(shadow)
    shadow.updateMatrixWorld(true)
    trackLights(bones, camera)
    standing = state.mode === 'idle' && blend === 0
    renderer.render(scene, camera)
    hitX = -1
  }

  function opaque(x, y) {
    if (x < 0 || y < 0 || x >= width || y >= h) return false
    // Adjacent Retina pixels can straddle the silhouette within one CSS pixel.
    const u = Math.floor(x * canvas.width / width), v = canvas.height - 1 - Math.floor(y * canvas.height / h)
    if (hitX !== u || hitY !== v) {
      gl.readPixels(u, v, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      hitX = u; hitY = v
    }
    return pixel[3] > 145
  }
  function project(bone, x = 0, y = 0, z = 0) {
    local.set(x * px, y * px, z * px).applyMatrix4(bones[bone].matrixWorld).project(camera)
    projected.x = (local.x + 1) * width * .5; projected.y = (1 - local.y) * h * .5
    return projected
  }
  function hit(x, y) {
    if (standing) {
      const head = project('Head', 0, 18)
      const d = Math.hypot(x - head.x, y - head.y) * HEIGHT / h
      if (d < .32) return true
      if (y < h * .56 && d > .5) return false
      // Keep the fast solid region above the transparent gap between the shoes.
      const belly = project('Spine')
      if (Math.hypot(x - belly.x, y - belly.y) * HEIGHT / h < .19) return true
    }
    return opaque(x, y)
  }
  function zone(x, y) {
    if (offered && snack?.visible) {
      rayPt.x = 2 * x / width - 1; rayPt.y = 1 - 2 * y / h
      ray.setFromCamera(rayPt, camera)
      if (ray.intersectObject(snack, true).length) return 'snack'
    }
    const near = (p, r) => Math.hypot(x - p.x, y - p.y) < r * h / HEIGHT
    if (near(project('Bell', 0, -27.5, 24), .079)) return 'bell'
    if (near(project('Head', 0, 129, 268), .073)) return 'nose'
    for (const side of ['L', 'R']) {
      if (near(project('Hand_' + side), .094)) return 'hand'
      if (near(project('Foot_' + side), .12)) return 'foot'
    }
    return near(project('Head', 0, 18), .409) ? 'head' : 'belly'
  }
  function handSide(x, y) {
    const l = project('Hand_L'), lx = l.x - x, ly = l.y - y
    const r = project('Hand_R'), rx = r.x - x, ry = r.y - y
    return lx * lx + ly * ly < rx * rx + ry * ry ? 'L' : 'R'
  }
  function handArea(x,y,offset=8) {
    // Palm centre sits 8 points below and right of the actual hotspot.
    const palmX=x+offset,palmY=y+offset
    for(const side of ['R','L']){
      const p=project('Hand_'+side)
      if(Math.hypot(palmX-p.x,palmY-p.y)<.082*h/HEIGHT+9)return side
    }
    const p=project('Spine',0,-45,160)
    if(Math.hypot((palmX-p.x)/(.144*h/HEIGHT),(palmY-p.y)/(.079*h/HEIGHT))<1)return 'pocket'
    return ''
  }
  function pocketOrigin(){return {...project('Spine',0,-45,160),h}}
  return { draw, hit, zone, handSide, handArea, pocketOrigin, checkDensity }
}
