import { Matrix3, Vector3 } from 'three'
import {getPosition,shoulderWeights,setReach} from './correctives.js'
import {tangentFit} from './tangents.js'
import {bindPositions,elbowFitter} from './elbow.js'
import {px} from './geometry.mjs'
import {faceDriver} from './face-rig.js'

// Supports of the lower lip in Head space (the open mouth is the extreme
// pose). Evaluate both sides after yaw and roll, not just the middle of the
// chin. A soft contact ramp keeps the nod continuous at the collar.
const lip=[[179,-20,195],[166,-49,202],[147,-78,211],[123,-104,220],
  [95,-125,230],[81,-133,232],[66,-139,232],[50,-144,232],[34,-147,232],
  [18,-149,231],[0,-150,230]]
export function neckLift(q){
  const {x,y,z,w}=q
  const a=Math.abs(2*(x*y+w*z)),b=1-2*(x*x+z*z),c=2*(y*z-w*x)
  let drop=0
  for(const [u,v,d] of lip)drop=Math.max(drop,u*a-v*b-d*c)
  const pressure=drop-188
  return pressure<-12?0:pressure>=12?pressure:(pressure+12)**2/48
}
export function seatHead(head,face){
  const lift=neckLift(head.quaternion)
  // Share the contact reaction between a small neck glide and tucking
  // the very wide smile. Lifting the entire sphere exposes the neck cap.
  head.position.set(0,(337+lift*.46)*px,lift*.23*px)
  face.refresh(lift)
}

// Skinning a direction by the bone matrices misses the spatial derivative of
// the blend weights. Rebuild area-weighted normals on the posed triangles,
// then map them back through the same blend used by the GPU. This keeps the
// armature and rest positions editable, including after saving a pose.
export function normalFitter(mesh){
  const g=mesh.geometry
  const {position,normal,skinIndex,skinWeight}=g.attributes
  const count=position.count
  const work=new Float32Array(3*count),sum=new Float32Array(3*count)
  const inverse=new Float32Array(9*count)
  const facial=mesh.skeleton.bones.map(b=>b.name==='Head'||b.parent?.name==='Head')
  const active=[]
  for(let i=0;i<count;i++)if(!facial[skinIndex.getX(i)])active.push(i)
  const indices=[]
  for(let i=0;i<g.index.count;i+=3){
    const a=g.index.getX(i)
    if(!facial[skinIndex.getX(a)])indices.push(a,g.index.getX(i+1),g.index.getX(i+2))
  }
  const transform=new Float64Array(12)
  const tangent=mesh.name==='Blue'?tangentFit(bindPositions(mesh),active,indices):null
  const matrix=new Matrix3(), v=new Vector3(), ab=new Vector3(),ac=new Vector3()
  return ()=>{
    mesh.skeleton.update()
    const matrices=mesh.skeleton.boneMatrices
    sum.fill(0)
    for(const i of active){
      transform.fill(0)
      for(let k=0;k<4;k++){
        const w=skinWeight.getComponent(i,k)
        if(!w)continue
        const offset=skinIndex.getComponent(i,k)*16
        for(let j=0;j<4;j++)for(let d=0;d<3;d++)
          transform[3*j+d]+=w*matrices[offset+4*j+d]
      }
      matrix.fromArray(transform)
      getPosition(mesh,i,v,ab).applyMatrix3(matrix)
      work[3*i]=v.x+transform[9]
      work[3*i+1]=v.y+transform[10]
      work[3*i+2]=v.z+transform[11]
      matrix.invert().toArray(inverse,9*i)
    }
    for(let k=0;k<indices.length;k+=3){
      const a=3*indices[k], b=3*indices[k+1], c=3*indices[k+2]
      v.fromArray(work,a)
      ab.fromArray(work,b).sub(v)
      ac.fromArray(work,c).sub(v)
      ab.cross(ac)
      for(let j=k;j<k+3;j++){
        const offset=3*indices[j]
        sum[offset]+=ab.x;sum[offset+1]+=ab.y;sum[offset+2]+=ab.z
      }
    }
    for(const i of active){
      v.fromArray(sum,3*i)
      if(tangent)tangent(work,i,v)
      v.applyMatrix3(matrix.fromArray(inverse,9*i))
      if(v.lengthSq()>1e-24){
        v.normalize()
        normal.setXYZ(i,v.x,v.y,v.z)
      }
    }
    normal.needsUpdate=true
  }
}

export function poseDriver(model){
  const suit=model.getObjectByName('Blue')
  const head=model.getObjectByName('Head')
  const face=faceDriver(model)
  const elbows=elbowFitter(suit)
  const left=model.getObjectByName('UpperArm_L'),right=model.getObjectByName('UpperArm_R')
  const foreL=model.getObjectByName('Forearm_L'),foreR=model.getObjectByName('Forearm_R')
  return (correct=true,bend=true,full=true)=>{
    seatHead(head,face)
    if(suit.morphTargetInfluences){
      const w=correct?shoulderWeights(left.quaternion,right.quaternion,foreL.quaternion,foreR.quaternion,full):suit.morphTargetInfluences.map(()=>0)
      for(let i=0;i<w.length;i++)suit.morphTargetInfluences[i]=w[i]
      setReach(suit.skeleton.bones,w,correct)
      model.updateMatrixWorld(true)
    }
    elbows(bend)
  }
}

export function fitters(model){
  const drive=poseDriver(model),list=[]
  model.traverse(mesh=>{
    if(mesh.isSkinnedMesh&&['Blue','Porcelain','Pocket'].includes(mesh.name))list.push(normalFitter(mesh))
  })
  return (correct=true,bend=true,full=true)=>{
    drive(correct,bend,full)
    for(const fit of list)fit()
  }
}

// The GLBs written by pack.mjs use one dense Float32 normal view per material.
export function embedNormals(model,doc,bin){
  for(const mesh of doc.meshes){
    const skin=model.getObjectByName(mesh.name)
    if(mesh.weights)mesh.weights=skin.morphTargetInfluences.slice()
    if(!['Blue','Porcelain','Pocket'].includes(mesh.name))continue
    const a=doc.accessors[mesh.primitives[0].attributes.NORMAL]
    const view=doc.bufferViews[a.bufferView]
    const normal=skin.geometry.attributes.normal
    if(a.componentType!==5126||view.byteLength!==normal.array.byteLength)throw Error('Unexpected normal layout')
    bin.set(new Uint8Array(normal.array.buffer,normal.array.byteOffset,normal.array.byteLength),view.byteOffset)
  }
}
