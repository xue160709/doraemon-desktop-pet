// Construction coordinates match an orthographic drawing. X is horizontal,
// y runs down the drawing, z comes towards the viewer. Convert to Y-up at the boundary.
import * as T from 'three'

export const floor = 1353
export const px = 1.293 / 875
export const tilt = 4.6 * Math.PI / 180
export const P = (x,y,z) => new T.Vector3(x,floor-y,z)
export const V = (x,y,z) => new T.Vector3(x,y,z)
export const smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b)
export const mix = (a,b,t) => a+(b-a)*t
export const sat = x => Math.max(0,Math.min(1,x))

export function geometry(vertices, faces) {
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

// Join circular cross-sections. A one-point section is a true welded pole.
// Keep shared normals when the material changes across an edge.
export function loft(rows, reverse=false) {
  const xyz=[], faces=[], starts=[]
  for (const row of rows) {
    starts.push(xyz.length/3)
    for (const point of row) xyz.push(point.x,point.y,point.z)
  }
  const cuts=[0]
  for(let k=1;k<rows.length;k++){
    const n=rows[k-1].length, m=rows[k].length
    if(n!==m&&n!==1&&m!==1)throw Error('Incompatible rings')
    for(let j=0;j<Math.max(m,n);j++){
      const a=starts[k-1]+j%n, b=starts[k-1]+(j+1)%n
      const c=starts[k]+j%m, d=starts[k]+(j+1)%m
      if(a!==b)faces.push(a,b,c)
      if(c!==d)faces.push(b,d,c)
    }
    cuts.push(faces.length)
  }
  if(reverse)for(let k=0;k<faces.length;k+=3){
    const t=faces[k];faces[k]=faces[k+1];faces[k+1]=t
  }
  const g=geometry(xyz,faces)
  g.section=(begin,end)=>{
    const offset=starts[begin],length=(starts[end+1]??xyz.length/3)-offset
    const piece=new T.BufferGeometry()
    for (const name of ['position','normal']){
      const buf=g.attributes[name].array.slice(offset*3,(offset+length)*3)
      piece.setAttribute(name,new T.BufferAttribute(buf,3))
    }
    piece.setIndex(faces.slice(cuts[begin],cuts[end]).map(i=>i-offset))
    return piece
  }
  return g
}

export const samples=(count,func)=>Array.from({length:count},(_,i)=>func(i/count,i))

// A path uses cubic Bezier handles and a per-segment tessellation count.
export function curve(start,...segments) {
  const points=[start]
  for(const [n,b,c,d] of segments) {
    const a=points.at(-1)
    for (let k=1;k<=n;k++){
      const t=k/n,u=1-t
      points.push(a.map((v,i)=>v*u*u*u+3*b[i]*u*u*t+3*c[i]*u*t*t+d[i]*t*t*t))
    }
  }
  return points
}
export const reflectPath=half=>half.concat(half.slice(1,-1).reverse().map(([x,y])=>[-x,y]))

export function oval(center,r,segments=40,spin=0) {
  const g=new T.SphereGeometry(1,segments,Math.ceil(segments*.625)).scale(...r)
  if(spin)g.rotateY(spin)
  return g.translate(...center)
}

export function tube(radius,points,segments=32,radial=10){
  const path=new T.CatmullRomCurve3(points)
  return new T.TubeGeometry(path,segments,radius,radial,false)
}
