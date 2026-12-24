// Exact point / posed triangle distance. Exclude only the palm's own
// attached sleeve, and the two balls (tested separately as rigid spheres).
import {Triangle,Vector3} from 'three'
export const radius=.06945263
const tri=new Triangle(),v=new Vector3()
function distance(points,indices,p,d){
  const {x,y,z}=p
  let limit=Math.sqrt(d)
  for(let j=0;j<indices.length;j+=3){
    const a=indices[j],b=indices[j+1],c=indices[j+2]
    const ax=points[a]-x,bx=points[b]-x,cx=points[c]-x
    if((ax>limit&&bx>limit&&cx>limit)||(ax< -limit&&bx< -limit&&cx< -limit))continue
    const ay=points[a+1]-y,by=points[b+1]-y,cy=points[c+1]-y
    if((ay>limit&&by>limit&&cy>limit)||(ay< -limit&&by< -limit&&cy< -limit))continue
    const az=points[a+2]-z,bz=points[b+2]-z,cz=points[c+2]-z
    if((az>limit&&bz>limit&&cz>limit)||(az< -limit&&bz< -limit&&cz< -limit))continue
    tri.a.fromArray(points,a);tri.b.fromArray(points,b);tri.c.fromArray(points,c)
    const dsq=tri.closestPointToPoint(p,v).distanceToSquared(p)
    if(dsq<d){d=dsq;limit=Math.sqrt(d)}
  }
  return d
}
export function contactSolver(scene,side){
  const parts=[]
  scene.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const {geometry,skeleton}=mesh
    const {skinIndex,skinWeight}=geometry.attributes,indices=geometry.index.array
    const attached=skeleton.bones.map(b=>mesh.name==='Snow'?b.name.startsWith('Hand_'):
      b.name==='UpperArm_'+side||b.name==='Forearm_'+side||b.name==='Hand_'+side)
    const keep=new Uint8Array(skinIndex.count).fill(1)
    for(let i=0;i<keep.length;i++)for(let k=0;k<4;k++){
      if(skinWeight.getComponent(i,k)>0&&attached[skinIndex.getComponent(i,k)])keep[i]=0
    }
    const faces=[]
    for(let k=0;k<indices.length;k+=3){
      const a=indices[k],b=indices[k+1],c=indices[k+2]
      if(keep[a]&&keep[b]&&keep[c])faces.push(3*a,3*b,3*c)
    }
    parts.push([mesh,Uint32Array.from(faces)])
  })
  return (posed,centre)=>{
    let d=Infinity,part=null
    for(const [mesh,faces] of parts){
      const measured=distance(posed.get(mesh).points,faces,centre,d)
      if(measured<d){d=measured;part=mesh.name}
    }
    return {mm:1000*(Math.sqrt(d)-radius),part}
  }
}
