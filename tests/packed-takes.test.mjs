import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {packTakes} from '../scripts/pack-takes.mjs'

const catalog=JSON.parse(readFileSync('dist/catalog.json'))
const manifest=JSON.parse(readFileSync('assets/story/manifest.json'))
const inputs=[
  ...manifest.clips.map(row=>'assets/story/'+row.file),
  ...catalog.affect.map(row=>'assets/rig/affect/baked/'+row.id+'.glb')
]
const decode=bytes=>new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')

test('every packed take preserves the exact three.js track, interpolation, times and values',async()=>{
  const bytes=readFileSync('dist/story/'+catalog.takes.file)
  assert.equal(bytes.length,catalog.takes.bytes)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),catalog.takes.sha256)
  const {animations}=await decode(bytes)
  const rows=[...catalog.scenes,...catalog.affect]
  assert.deepEqual(animations.map(clip=>clip.name),rows.map(row=>row.id))
  assert.equal(inputs.length,animations.length)
  for(const [i,path] of inputs.entries()) {
    const {animations:[original]}=await decode(readFileSync(path))
    const clip=animations[i]
    assert.equal(clip.name,original.name)
    assert.equal(clip.duration,original.duration,clip.name)
    assert.equal(clip.tracks.length,original.tracks.length,clip.name)
    for(const [j,t] of original.tracks.entries()) {
      const packed=clip.tracks[j]
      const key=clip.name+' '+t.name
      assert.equal(packed.name,t.name,key)
      assert.equal(packed.constructor,t.constructor,key)
      assert.equal(packed.getInterpolation(),t.getInterpolation(),key)
      assert.deepEqual(packed.times,t.times,key)
      assert.deepEqual(packed.values,t.values,key)
    }
  }
})

test('packing refuses a changed proxy skeleton or a truncated binary chunk',()=>{
  const bytes=readFileSync(inputs[0])
  const source=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  const changed=structuredClone(source)
  changed.nodes[0].name='Other'
  assert.throws(()=>packTakes([{source,bytes},{source:changed,bytes}]),/nodes/)
  assert.throws(()=>packTakes([{source,bytes:bytes.subarray(0,-4)}]),assert.AssertionError)
})
