import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {Euler,Quaternion,MathUtils} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const {scenes,takes}=JSON.parse(readFileSync('dist/catalog.json'))
const file=readFileSync('dist/story/'+takes.file)
const {animations}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'')
function atPose(id) {
  const row=scenes.find(clip=>clip.id===id)
  const clip=animations.find(take=>take.name===id)
  const rotation=(name,seconds)=>{
    const q=clip.tracks.find(t=>t.name===name+'.quaternion').createInterpolant().evaluate(seconds)
    return new Euler().setFromQuaternion(new Quaternion().fromArray(q)).toArray().slice(0,3).map(MathUtils.radToDeg)
  }
  return {row,rotation}
}

test('peeking and offering a hand retain a slight tilt without twisting the pocket',()=>{
  const poses={}
  for(const id of ['SulkPeek','HandRetry','HandRetryL']) {
    const {row,rotation}=atPose(id)
    const torso=rotation('Spine',row.posterAt)
    const head=rotation('Head',row.posterAt)
    assert.ok(Math.abs(torso[1])<7 && Math.abs(torso[2])<1.5,id)
    assert.ok(Math.abs(head[2])>1 && Math.abs(head[2])<5,id)
    poses[id]=[...torso,...head]
    for(let frame=0;frame<=row.duration*30;frame++) {
      const [,yaw,roll]=rotation('Spine',frame/30)
      assert.ok(Math.abs(yaw)<8 && Math.abs(roll)<1.5,id+' at '+frame)
    }
  }
  for(const [i,v] of poses.HandRetry.entries())
    assert.ok(Math.abs(v-poses.HandRetryL[i]*(i%3===0?1:-1))<.001)
})
