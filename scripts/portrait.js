import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {studioLight,finish,trackLights} from '../assets/rig/light.js'
import {faceDriver,expressions} from '../assets/rig/face-rig.js'

window.portrait=async(icon=false)=>{
  const {scene:model}=await new GLTFLoader().loadAsync('/pet.glb')
  const scene=new T.Scene()
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
  renderer.setSize(1024,1024)
  studioLight(renderer,scene)
  scene.add(model)
  const bones={}
  model.traverse(n=>{if(n.isBone) bones[n.name]=n})
  bones.UpperArm_R.rotation.set(.05,.07,.65)
  const head=new Set()
  bones.Head.traverse(n=>head.add(n))
  const bounds=new T.Box3()
  const point=new T.Vector3()
  model.updateMatrixWorld(true)
  faceDriver(model)(expressions[1][1])
  model.updateMatrixWorld(true)
  model.traverse(n=>{
    if(!n.isSkinnedMesh) return
    const g=n.geometry
    for(let i=0;i<g.attributes.position.count;i++){
      if(head.has(n.skeleton.bones[g.attributes.skinIndex.getX(i)])){
        bounds.expandByPoint(n.getVertexPosition(i,point).applyMatrix4(n.matrixWorld))
      }
    }
    n.frustumCulled=false
    finish(n)
  })
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3())
  // Zoom only the app icon, keeping the crown and bell inside the frame.
  const r=size.x*(icon ? .54 : .605)
  center.y=bounds.max.y-r*(icon ? .95 : .84)
  const camera=new T.OrthographicCamera(-r,r,r,-r,.01,10)
  camera.position.copy(center)
  camera.position.z+=4
  camera.updateMatrixWorld()
  trackLights(bones,camera)
  renderer.render(scene,camera)
  const canvas=renderer.domElement
  document.body.style.cssText='margin:0;background:transparent'
  canvas.style.borderRadius='45%'
  document.body.append(canvas)
}
