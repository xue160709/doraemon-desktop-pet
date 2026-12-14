// glTF sparse, relative POSITION targets. Both the packer and the in-browser
// exporter use identical indexing, min/max and 4-byte buffer alignment.
export function sparseShape(array,accessors,store){
  const ids=[],values=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for(let i=0;i<array.length;i+=3){
    const active=array[i]||array[i+1]||array[i+2]
    if(active)ids.push(i/3)
    for(let j=0;j<3;j++){
      const v=array[i+j]
      if(active)values.push(v)
      min[j]=Math.min(min[j],v);max[j]=Math.max(max[j],v)
    }
  }
  if(!ids.length)return null
  const large=array.length/3>65535
  const keys=large?new Uint32Array(ids):new Uint16Array(ids)
  const sparse={count:keys.length,indices:{bufferView:store(keys),componentType:large?5125:5123},
    values:{bufferView:store(new Float32Array(values))}}
  return {POSITION:accessors.push({componentType:5126,type:'VEC3',count:array.length/3,min,max,sparse})-1}
}
