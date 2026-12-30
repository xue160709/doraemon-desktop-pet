// Orthographically bake the user's rig once. No runtime GL context for the pointer.
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {deflateSync,crc32} from 'node:zlib'
import assert from 'node:assert/strict'

function u32(v){const b=Buffer.alloc(4);b.writeUInt32BE(v);return b}
function chunk(name,data){
  const block=Buffer.concat([Buffer.from(name),data])
  return Buffer.concat([u32(data.length),block,u32(crc32(block))])
}
function png(w,h,pixels){
  const rows=Buffer.alloc(h*(w*4+1))
  for(let i=0;i<h;i++)pixels.copy(rows,i*(w*4+1)+1,i*w*4,(i+1)*w*4)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([u32(w),u32(h),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}

export async function handCursor(glb){
  const {scene}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'')
  const S=4,N=44*S,depth=new Float32Array(N*N).fill(-Infinity),mask=new Uint8Array(N*N)
  const rgba=Buffer.alloc(N*N*4)
  for(const [name,bone,id] of [['Blue','Forearm_R',1],['Snow','Hand_R',2]]){
    const mesh=scene.getObjectByName(name), {position:p,normal:n,skinIndex:j}=mesh.geometry.attributes
    const indices=mesh.geometry.index.array, joint=mesh.skeleton.bones.findIndex(b=>b.name===bone)
    assert.ok(joint>=0)
    const points=[],color=mesh.material.color.clone().convertLinearToSRGB().toArray()
    const a=Math.PI/4+.222,co=Math.cos(a),si=Math.sin(a)
    for(let i=0;i<p.count;i++){
      if(j.getX(i)!==joint && !(id===1 && mesh.skeleton.bones[j.getX(i)].name==='UpperArm_R'))continue
      const x=p.getX(i)+.49799,y=.41819-p.getY(i)
      const nx=n.getX(i)*co+n.getY(i)*si,ny=n.getX(i)*si-n.getY(i)*co
      const light=Math.max(0,-.44*nx-.58*ny+.69*n.getZ(i))
      points[i]=[(13.1+155*(x*co-y*si))*S,(13.1+155*(x*si+y*co))*S,p.getZ(i),light]
    }
    assert.ok(points.filter(Boolean).length>1000)
    for(let k=0;k<indices.length;k+=3){
      const A=points[indices[k]],B=points[indices[k+1]],C=points[indices[k+2]]
      if(!A||!B||!C)continue
      const [ax,ay]=A,[bx,by]=B,[cx,cy]=C
      const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
      if(Math.abs(det)<1e-8)continue
      for(let y=Math.max(0,Math.ceil(Math.min(ay,by,cy)));y<=Math.min(N-1,Math.max(ay,by,cy));y++)
      for(let x=Math.max(0,Math.ceil(Math.min(ax,bx,cx)));x<=Math.min(N-1,Math.max(ax,bx,cx));x++){
        const u=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det,v=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det,w=1-u-v
        if(Math.min(u,v,w)<-1e-6)continue
        const i=y*N+x,z=u*A[2]+v*B[2]+w*C[2]
        if((mask[i]===id && z<depth[i]) || (id===1&&Math.hypot(x/S-24,y/S-24)>10.5))continue
        const light=u*A[3]+v*B[3]+w*C[3]
        mask[i]=id;depth[i]=z
        for(let q=0;q<3;q++)rgba[4*i+q]=Math.min(255,255*color[q]*(.80+.27*light)+light**7*22+q*4)
        rgba[4*i+3]=255
      }
    }
  }
  // One soft cast shadow from the union of hand and sleeve. No internal seam.
  const sigma=1.65*S,radius=Math.ceil(sigma*3)
  const kernel=Array.from({length:2*radius+1},(_,k)=>Math.exp(-.5*((k-radius)/sigma)**2))
  const sum=kernel.reduce((a,b)=>a+b,0)
  const pass=new Float32Array(N*N)
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    for(let k=-radius;k<=radius;k++){
      const u=x+k-3
      if(u>=0 && u<N && mask[y*N+u])pass[y*N+x]+=kernel[k+radius]/sum
    }
  }
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=y*N+x
    if(mask[i])continue
    let alpha=0
    for(let k=-radius;k<=radius;k++){
      const v=y+k-6
      if(v>=0 && v<N)alpha+=pass[v*N+x]*kernel[k+radius]/sum
    }
    if(alpha>.01)rgba.set([22,46,66,Math.round(255*.21*alpha)],i*4)
  }
  return png(N,N,rgba)
}
