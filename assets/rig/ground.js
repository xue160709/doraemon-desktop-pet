import {Matrix4,Vector3} from 'three'
import {px} from './geometry.mjs'

// Each rigid shoe consists of convex horizontal rings. On a convex ring
// the height decreases monotonically towards one minimum in either direction.
// Start at last frame's support, preserving vertex order for exact ties.
function shoeSupport(feet,name) {
  const {position,skinIndex}=feet.geometry.attributes
  const id=feet.skeleton.bones.findIndex(b=>b.name===name)
  const points=[], rings=[]
  for(let i=0;i<position.count;i++) {
    if(skinIndex.getX(i)!==id) continue
    const y=position.getY(i), start=points.length
    if(!rings.length || rings.at(-1).y!==y) rings.push({start,end:start,pick:start,y})
    points.push(position.getX(i),y,position.getZ(i))
    rings.at(-1).end=points.length
  }
  const v=new Float32Array(points), mat=new Matrix4()
  const bone=feet.skeleton.bones[id], inverse=feet.skeleton.boneInverses[id]
  let ax,ay,az,best=0
  return out=>{
    const e=mat.multiplyMatrices(bone.matrixWorld,inverse).elements
    const x=e[1], y=e[5], z=e[9]
    if(x!==ax || y!==ay || z!==az) {
      ax=x; ay=y; az=z
      let low=Infinity
      for(let i=0;i<rings.length;i++) {
        const ring=rings[i], {start,end}=ring
        let k=ring.pick, d=x*v[k]+z*v[k+2]
        if(x===0 && z===0) k=start
        else if(end-start>3) {
          let next=k+3===end?start:k+3
          const step=x*v[next]+z*v[next+2]<d?3:-3
          for(;;) {
            next=k+step
            if(next<start) next=end-3
            if(next===end) next=start
            const test=x*v[next]+z*v[next+2]
            if(test>d || (test===d && next>=k)) break
            k=next; d=test
          }
        }
        ring.pick=k
        const h=x*v[k]+y*ring.y+z*v[k+2]
        if(h<low){ low=h; best=k }
      }
    }
    out.fromArray(v,best).applyMatrix4(mat)
  }
}

export function floorSolver(model) {
  const feet=model.getObjectByName('Snow'), root=model.getObjectByName('Root')
  const right=shoeSupport(feet,'Foot_R'), left=shoeSupport(feet,'Foot_L')
  const lows=[new Vector3(),new Vector3()]
  return (jump=0)=>{
    if(jump!==null) root.position.y=0
    model.updateMatrixWorld(true)
    right(lows[0]); left(lows[1])
    // Baked clips already contain the root trajectory.
    if(jump===null) return lows
    root.position.y=jump*px-Math.min(lows[0].y,lows[1].y)
    lows[0].y+=root.position.y; lows[1].y+=root.position.y
    model.updateMatrixWorld(true)
    return lows
  }
}
