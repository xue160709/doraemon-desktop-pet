import {Vector3} from 'three'
import {smooth} from './geometry.mjs'

// A quadratic patch fitted over two rings removes the bias from unequal
// triangle sizes. Its tangent coefficients depend on the bind coordinates
// only. During posing we evaluate the two derivatives on the live vertices.
export function tangentFit(position,active,triangles){
  const n=position.count
  const links=new Array(n),rest=new Float64Array(3*n)
  for(const i of active)links[i]=new Set()
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  for(let k=0;k<triangles.length;k+=3){
    const i=triangles[k],j=triangles[k+1],l=triangles[k+2]
    a.fromBufferAttribute(position,i)
    b.fromBufferAttribute(position,j).sub(a).cross(c.fromBufferAttribute(position,l).sub(a))
    for(let p=0;p<3;p++){
      const u=triangles[k+p]
      links[u].add(triangles[k+(p+1)%3]);links[u].add(triangles[k+(p+2)%3])
      rest[3*u]+=b.x;rest[3*u+1]+=b.y;rest[3*u+2]+=b.z
    }
  }
  const starts=new Uint32Array(n+1),ids=[],us=[],vs=[]
  const frame=new Vector3(),diff=new Vector3()
  const gram=new Float64Array(48),basis=new Float64Array(6)
  const hood=new Set(),samples=new Float64Array(7*256)
  for(const i of active){
    starts[i]=ids.length
    hood.clear()
    for(const j of links[i]){
      hood.add(j)
      for(const l of links[j])hood.add(l)
    }
    // Give the smooth sleeve a wider stencil. The free constant in the
    // quadratic fit avoids locking an unevenly spaced ring to its centre.
    a.fromBufferAttribute(position,i)
    const underside=Math.abs(a.x)>.318&&a.y<.414&&Math.abs(a.z)<.052
    const wide=Math.abs(a.x)>.206&&a.y>.32&&a.y<.58&&Math.abs(a.z)<.134&&!underside
    if(wide)for(const j of [...hood])for(const l of links[j])hood.add(l)
    if(hood.size>samples.length/7)throw Error('Unexpected surface valence')
    frame.fromArray(rest,3*i).normalize()
    if(Math.abs(frame.x)<.85)b.set(1,0,0);else b.set(0,1,0)
    b.cross(frame).normalize()
    c.crossVectors(frame,b)
    gram.fill(0)
    let k=0
    for(const j of hood){
      diff.fromBufferAttribute(position,j).sub(a).multiplyScalar(135)
      const u=diff.dot(b),v=diff.dot(c),w=1/((wide?2.2:.5)+diff.lengthSq())**1.3
      basis[0]=u;basis[1]=v;basis[2]=u*u;basis[3]=u*v;basis[4]=v*v
      basis[5]=wide?1:0
      samples[k++]=3*j
      for(let row=0;row<6;row++){
        const value=w*basis[row]
        samples[k++]=value
        for(let col=0;col<6;col++)gram[8*row+col]+=value*basis[col]
      }
    }
    // Solve the two columns of the inverse moment matrix needed for du and dv.
    gram[6]=gram[15]=1
    for(let row=0;row<6;row++){
      const pivot=row*8
      const scale=1/(gram[pivot+row]+1e-9)
      for(let j=row;j<8;j++)gram[pivot+j]*=scale
      for(let r=0;r<6;r++)if(r!==row){
        const f=gram[r*8+row]
        for(let j=row;j<8;j++)gram[r*8+j]-=gram[pivot+j]*f
      }
    }
    for(let j=0;j<k;j+=7){
      let du=0,dv=0
      for(let r=0;r<6;r++){
        du+=gram[r*8+6]*samples[j+r+1]
        dv+=gram[r*8+7]*samples[j+r+1]
      }
      ids.push(samples[j]);us.push(du);vs.push(dv)
    }
    starts[i+1]=ids.length
  }
  const indices=new Uint32Array(ids),du=new Float32Array(us),dv=new Float32Array(vs)
  const estimate=new Vector3()
  return (pts,i,normal)=>{
    let ux=0,uy=0,uz=0,vx=0,vy=0,vz=0
    const x=pts[3*i],y=pts[3*i+1],z=pts[3*i+2]
    for(let k=starts[i];k<starts[i+1];k++){
      const j=indices[k],dx=pts[j]-x,dy=pts[j+1]-y,dz=pts[j+2]-z
      ux+=dx*du[k];uy+=dy*du[k];uz+=dz*du[k]
      vx+=dx*dv[k];vy+=dy*dv[k];vz+=dz*dv[k]
    }
    estimate.set(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx).normalize()
    normal.normalize()
    // At tight folds prefer the measured triangle fan to a wider smooth fit.
    normal.lerp(estimate,smooth(.961,.9988,normal.dot(estimate)))
  }
}
