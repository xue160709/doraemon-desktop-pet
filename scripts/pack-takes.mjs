import assert from 'node:assert/strict'

// The baked takes use the same proxy rig. Keep one copy of its scene graph
// and rebase only buffer offsets and animation accessor indices. No track
// values, interpolation modes, clip names or timing data are re-encoded.
export function packTakes(takes) {
  const rig=takes[0].source
  const out={...rig,bufferViews:[],accessors:[],animations:[],buffers:[{byteLength:0}]}
  const chunks=[]
  let offset=0
  for(const {source,bytes} of takes){
    for(const key of ['nodes','meshes','scenes','scene']) assert.deepEqual(source[key],rig[key],key)
    assert.equal(source.animations.length,1)
    assert.equal(source.buffers.length,1)
    assert.equal(source.buffers[0].uri,undefined)
    assert.equal(bytes.toString('ascii',0,4),'glTF')
    assert.equal(bytes.readUInt32LE(4),2)
    assert.equal(bytes.readUInt32LE(8),bytes.length)
    const header=20+bytes.readUInt32LE(12)
    const bin=bytes.subarray(header+8)
    assert.equal(bytes.toString('ascii',header+4,header+8),'BIN\0')
    assert.equal(bin.length,bytes.readUInt32LE(header))
    assert.equal(bin.length,Math.ceil(source.buffers[0].byteLength/4)*4)
    const base=out.accessors.length, viewBase=out.bufferViews.length
    for(const v of source.bufferViews){
      assert.equal(v.buffer,0)
      out.bufferViews.push({...v,byteOffset:offset+(v.byteOffset??0)})
    }
    for(const a of source.accessors){
      assert.ok(!a.sparse && source.bufferViews[a.bufferView])
      out.accessors.push({...a,bufferView:viewBase+a.bufferView})
    }
    const [clip]=source.animations
    out.animations.push({...clip,samplers:clip.samplers.map(s=>({
      ...s,input:base+s.input,output:base+s.output
    }))})
    chunks.push(bin)
    offset+=bin.length
  }
  out.buffers[0].byteLength=offset
  const json=Buffer.from(JSON.stringify(out))
  const length=Math.ceil(json.length/4)*4
  const header=Buffer.alloc(28+length,0x20)
  header.write('glTF')
  header.writeUInt32LE(2,4)
  header.writeUInt32LE(header.length+offset,8)
  header.writeUInt32LE(length,12)
  header.write('JSON',16)
  json.copy(header,20)
  header.writeUInt32LE(offset,20+length)
  header.write('BIN\0',24+length)
  return Buffer.concat([header,...chunks])
}
