import {Vector3,Quaternion,Matrix3,Matrix4} from 'three'
import {px,smooth} from './geometry.mjs'
import {armAxis,shoulder,hand,elbowFraction,getPosition} from './correctives.js'
import {sparseShape} from './shapes.js'

// The rigid elbow still drives the hand. Replace only the skin
// between those endpoints, using an arc tangent to both arm segments. Keep
// the unmodified bind surface for audits, repeatable dragging and GLB export.
const original=new WeakMap()
export function bindPositions(mesh){
  return original.get(mesh)??mesh.geometry.attributes.position
}

// The procedural driver belongs to the viewer. Save a detachable, per-side
// snapshot of its displacement without changing the original bind positions.
export function embedElbows(mesh,doc,bin){
  const rest=bindPositions(mesh),current=mesh.geometry.attributes.position
  const blue=doc.meshes.find(m=>m.name==='Blue')
  const chunks=[bin]
  let size=bin.byteLength
  const store=array=>{
    const index=doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:array.byteLength})-1
    const pad=(4-array.byteLength%4)%4
    chunks.push(array,new Uint8Array(pad))
    size+=array.byteLength+pad
    return index
  }
  const diff=new Float32Array(rest.count*3)
  for(const side of ['L','R']){
    diff.fill(0)
    for(let i=0;i<rest.count;i++){
      if((rest.getX(i)>0)!==(side==='L'))continue
      for(let j=3*i;j<3*i+3;j++)diff[j]=current.array[j]-rest.array[j]
    }
    const shape=sparseShape(diff,doc.accessors,store)
    if(!shape)continue
    blue.primitives[0].targets.push(shape)
    blue.extras.targetNames.push('ElbowPose_'+side)
    blue.weights.push(1)
  }
  doc.buffers[0].byteLength=size
  return [new Uint32Array([size,0x004e4942]),...chunks]
}

export function elbowFitter(mesh){
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  if(!original.has(mesh))original.set(mesh,position.clone())
  const rest=bindPositions(mesh),skeleton=mesh.skeleton
  const index=name=>skeleton.bones.findIndex(b=>b.name===name)
  const span=shoulder.distanceTo(hand)*px
  const p=new Vector3(),a=new Vector3(),radial=new Vector3(),target=new Vector3(),delta=new Vector3()
  const rotate=new Quaternion(),roll=new Quaternion()
  const blend=new Matrix3(),world=new Matrix3(),mat=new Matrix4()
  const inv=new Matrix3(),center=new Vector3(),straight=new Vector3()
  const solvers=['L','R'].map(side=>{
    const upper=index('UpperArm_'+side),fore=index('Forearm_'+side)
    const joint=skeleton.bones[fore]
    const axis=armAxis.clone(),pivot=shoulder.clone().lerp(hand,elbowFraction).multiplyScalar(px)
    if(side==='R'){axis.x*=-1;pivot.x*=-1}
    const group=[]
    for(let i=0;i<position.count;i++){
      let arm=0,lower=0
      for(let k=0;k<4;k++){
        const id=skinIndex.getComponent(i,k),w=skinWeight.getComponent(i,k)
        if(id===upper||id===fore)arm+=w
        if(id===fore)lower=w
      }
      if(!arm)continue
      p.fromBufferAttribute(rest,i).sub(pivot)
      const u=elbowFraction+p.dot(axis)/span
      if(u>.05)group.push({i,lower,weight:arm**1.18*smooth(.05,.23,u)})
    }
    const f=new Vector3(),normal=new Vector3(),cross=new Vector3(),twist=new Quaternion()
    return enabled=>{
      const q=joint.quaternion
      if(!enabled||Math.abs(q.w)>1-1e-12)return
      const matrices=skeleton.boneMatrices
      world.setFromMatrix4(mat.fromArray(matrices,16*upper))
      f.copy(axis).applyQuaternion(q)
      const angle=axis.angleTo(f),axisRoll=axis.dot(q)
      twist.set(axis.x*axisRoll,axis.y*axisRoll,axis.z*axisRoll,q.w).normalize()
      cross.crossVectors(axis,f).normalize()
      normal.crossVectors(cross,axis)
      inv.copy(world).transpose()
      joint.getWorldPosition(center)
      const length=joint.position.length()/elbowFraction
      const half=.35*length, radius=angle>1e-7?half/Math.tan(.5*angle):0
      for(const {i,lower,weight} of group){
        // Recover the posed, straight sleeve in upper-arm coordinates. Keep
        // the actual shoulder, torso and reach changes, undo only the elbow.
        getPosition(mesh,i,p,a)
        delta.copy(p).sub(pivot).applyQuaternion(q).add(pivot).sub(p).multiplyScalar(lower)
        straight.set(0,0,0)
        blend.elements.fill(0)
        for(let k=0;k<4;k++){
          const w=skinWeight.getComponent(i,k)
          if(!w)continue
          const offset=16*skinIndex.getComponent(i,k)
          for(let c=0;c<3;c++)for(let r=0;r<3;r++)blend.elements[3*c+r]+=w*matrices[offset+4*c+r]
          straight.x+=w*matrices[offset+12]
          straight.y+=w*matrices[offset+13]
          straight.z+=w*matrices[offset+14]
        }
        straight.add(p.applyMatrix3(blend)).sub(center).applyMatrix3(inv).sub(delta)
        const d=straight.dot(axis)
        if(d<=-half&&!lower)continue
        // Parallel transport of each section keeps its radius. Start axial
        // twist farther down the arm to avoid pulling the armpit along.
        const t=Math.max(0,Math.min(1,.5+.5*d/half))
        const phi=angle*t
        radial.copy(straight).addScaledVector(axis,-d)
        roll.identity().slerp(twist,smooth(.32,.875,elbowFraction+d/length))
        rotate.setFromAxisAngle(cross,phi).multiply(roll)
        target.copy(radial).applyQuaternion(rotate).sub(radial)
        if(d>=half)target.addScaledVector(f,d).addScaledVector(axis,-d)
        else if(d> -half&&radius){
          target.addScaledVector(axis,-half+radius*Math.sin(phi)-d)
          target.addScaledVector(normal,2*radius*Math.sin(phi*.5)**2)
        }
        // Remove the actual linear skinning displacement once. Pull the
        // desired world delta back through the same skin matrix as the GPU.
        target.multiplyScalar(weight).sub(delta).applyMatrix3(world)
        if(Math.abs(blend.determinant())<1e-7)continue
        target.applyMatrix3(blend.invert())
        position.setXYZ(i,rest.getX(i)+target.x,rest.getY(i)+target.y,rest.getZ(i)+target.z)
      }
    }
  })
  return enabled=>{
    position.array.set(rest.array)
    skeleton.update()
    for(const solve of solvers)solve(enabled)
    position.needsUpdate=true
  }
}
