import {Matrix4,Vector3} from 'three'
import {px} from './geometry.mjs'

// Shoes have rigid weights. Calculate the two support points in a single
// transform per shoe, shared by playback, inverse-baked GLB and the shadows.
export function floorSolver(model){
  const feet=model.getObjectByName('Snow')
  const root=model.getObjectByName('Root')
  const {position,skinIndex}=feet.geometry.attributes
  const shoes=['Foot_R','Foot_L'].map(name=>{
    const id=feet.skeleton.bones.findIndex(b=>b.name===name)
    const vertices=[]
    for(let i=0;i<position.count;i++)if(skinIndex.getX(i)===id)
      vertices.push(new Vector3().fromBufferAttribute(position,i))
    return {vertices,bone:feet.skeleton.bones[id],inverse:feet.skeleton.boneInverses[id]}
  })
  const mat=new Matrix4(),lows=[new Vector3(),new Vector3()]
  return (jump=0)=>{
    if(jump!==null)root.position.y=0
    model.updateMatrixWorld(true)
    shoes.forEach(({vertices,bone,inverse},side)=>{
      mat.multiplyMatrices(bone.matrixWorld,inverse)
      const e=mat.elements
      let pick=vertices[0],low=Infinity
      for(const v of vertices){
        const y=e[1]*v.x+e[5]*v.y+e[9]*v.z
        if(y<low){low=y;pick=v}
      }
      lows[side].copy(pick).applyMatrix4(mat)
    })
    // Imported motion already includes the root track. In this mode only
    // read its contact points, without changing the authored trajectory.
    if(jump===null)return lows
    root.position.y=jump*px-Math.min(lows[0].y,lows[1].y)
    for(const p of lows)p.y+=root.position.y
    model.updateMatrixWorld(true)
    return lows
  }
}
