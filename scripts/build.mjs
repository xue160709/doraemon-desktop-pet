import {handCursor} from './hand-cursor.mjs'
import {packTakes} from './pack-takes.mjs'
import { build, context } from 'esbuild'
import { cp, mkdir, readFile, readdir, realpath, writeFile, copyFile, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { feelings, firstFeelingFace } from '../src/feelings.js'

const {version}=JSON.parse(await readFile('package.json','utf8'))
const dir = resolve('assets')
const serve = process.argv.includes('--serve')
const alias = { 'three/addons':resolve('node_modules/three/examples/jsm'), three:resolve('node_modules/three/build/three.module.js') }
await mkdir('dist/thumbs',{recursive:true})

// Build the catalog from the original motion and expression definitions.
const {outputFiles} = await build({
  stdin:{ contents:`
    import { motions, motionGroups } from './motions.js'
    import { expressions, expressionGroups } from './face-rig.js'
    import { affectMotions, affectExpressions } from './affect.js'
    import { negativeMotions, negativeExpressions } from './affect/negative.js'
    export default {
      affect: [...affectMotions,...negativeMotions].map(({id,label,duration,poster,view=[0,0,4.5],markers=[]})=>({id,label,duration,poster,view,markers})),
      affectFaces: [...affectExpressions,...negativeExpressions].map(([label,face])=>({label,face})),
      moves: motions.map(({id,label,duration,poster,view})=>({id,label,duration,poster,view})),
      faces: expressions.map(([label])=>label), motionGroups, expressionGroups
    }`, resolveDir:resolve(dir,'rig') },
  alias, write:false, bundle:true, format:'esm', platform:'node', minify:true
})
const {default:catalog} = await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const glb = await readFile(resolve(dir,'Doraemon-Actions.glb'))
const doc = JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)))
assert.deepEqual(doc.animations.map(a=>[a.name,a.extras.label]),catalog.moves.map(m=>[m.id,m.label]),'工作室动作目录与 GLB 不一致')
assert.equal(catalog.moves.length,8*catalog.motionGroups.length)
assert.equal(catalog.faces.length,8*catalog.expressionGroups.length)
for(const [name,entries] of [['motions',catalog.moves],['faces',catalog.faces]]){
  await Promise.all(entries.map(async (_,i)=>{
    const file = `thumbs/${name}-${i}.png`
    await copyFile(resolve(dir,file),resolve('dist',file))
  }))
}
// Story takes bind the same body and leave the original 4 × 8 grids in order.
const pack=JSON.parse(await readFile(resolve(dir,'story/manifest.json'),'utf8'))
const hash=data=>createHash('sha256').update(data).digest('hex')
assert.equal(pack.version,1)
assert.equal(pack.target.sha256,hash(glb),'剧情资源不是为当前骨骼制作的')
// Validate the proxy bindings at build time so the runtime can compile
// interpolants lazily without discovering a bad target during playback.
function bindings(model,clip) {
  return clip.channels.map(({target,sampler})=>{
    const {input,output}=clip.samplers[sampler]
    const {type,count}=model.accessors[output]
    return [model.nodes[target.node].name,target.path,type,count/model.accessors[input].count]
  }).sort()
}
const rig=bindings(doc,doc.animations[0])
const takes=[]
const ids=new Set(catalog.moves.map(m=>m.id))
const propIds=new Set(pack.props.map(p=>p.id))
assert.equal(propIds.size,pack.props.length)
for(const scene of pack.clips) {
  assert.ok(!ids.has(scene.id) && scene.file==='clips/'+scene.id+'.glb' && /^[a-z][a-z0-9]*$/i.test(scene.id))
  ids.add(scene.id)
  const bytes=await readFile(resolve(dir,'story',scene.file))
  assert.equal(hash(bytes),scene.sha256,scene.id)
  const source=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  assert.equal(source.animations[0].name,scene.id)
  assert.equal(source.animations[0].channels.length,pack.target.tracks)
  assert.deepEqual(bindings(source,source.animations[0]),rig,'剧情动作绑定不一致 '+scene.id)
  takes.push({source,bytes,file:scene.file})
  for(const id of scene.props??[]) assert.ok(propIds.has(id),scene.id+' 缺少 '+id)
  if(scene.window) assert.ok(scene.window[0]>=0 && scene.window[0]<scene.window[1] && scene.window[1]<=scene.duration)
  for(const [i,m] of scene.markers.entries())
    assert.ok(m.at>=0 && m.at<=scene.duration && (!i || m.at>=scene.markers[i-1].at),scene.id)
}
for(const prop of pack.props) {
  assert.ok(prop.file==='props/'+prop.id+'.glb' && /^[a-z][a-z0-9]*$/i.test(prop.id))
  assert.ok(doc.nodes.some(n=>n.name===prop.anchor),prop.anchor)
  const bytes=await readFile(resolve(dir,'story',prop.file))
  assert.equal(hash(bytes),prop.sha256,prop.id)
  const source=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  assert.deepEqual(source.animations.map(a=>a.name),[...prop.states,...prop.clips])
  assert.deepEqual(prop.clips,pack.clips.filter(t=>t.props?.includes(prop.id)).map(t=>t.id))
}
catalog.props=pack.props
// The source manifest still refers to individual editable files. The app
// loads one immutable GLB, with its own size and digest, for all takes.
catalog.scenes=pack.clips.map(({file,bytes,sha256,...scene})=>scene)
const sing=pack.clips.find(s=>s.id==='Sing')
assert.deepEqual(sing.expressions.map(e=>e.id),['Hum','Lilt','HighNote'])
assert.equal(sing.markers.filter(m=>m.event==='sing.note').length,13)
assert.equal(pack.props.find(p=>p.id==='Microphone').anchor,'Hand_R')
catalog.expressionGroups.push('唱歌')
for(const {label,at,face} of sing.expressions) {
  assert.ok(at>=0 && at<sing.duration && Object.values(face).every(Number.isFinite))
  const file='thumbs/faces-'+catalog.faces.length+'.png'
  await copyFile(resolve(dir,file),resolve('dist',file))
  catalog.faces.push(label)
}
await cp('assets/story/props','dist/story/props',{recursive:true})
// Private story takes share the supplied skeleton without renumbering the
// public action grid, pinned faces or the three singing mouth positions.
assert.equal(catalog.faces.length+6,firstFeelingFace)
assert.deepEqual(catalog.affectFaces.map(x=>x.label),['舒服','气消一半','专心听','认出你','小失落','思考',...feelings.map(f=>f.label)])
const faceKeys=Object.keys(catalog.affectFaces[0].face).sort()
for(const {label,face} of catalog.affectFaces) {
  assert.deepEqual(Object.keys(face).sort(),faceKeys,label)
  assert.ok(Object.values(face).every(Number.isFinite),label)
}
assert.deepEqual(catalog.affect.slice(0,8).map(m=>m.id).sort(),
  ['InviteSoft','MakePeace','NuzzleL','NuzzleR','PointClue','QuietCompany','ReceiveGift','Recognize'])
assert.deepEqual(catalog.affect.slice(8).map(m=>[m.id,m.label]),feelings.map(f=>[f.id,f.label]))
for(const {next} of feelings) for(const id of next) assert.ok(catalog.moves.some(m=>m.id===id),id)
for(const scene of catalog.affect) {
  assert.ok(!ids.has(scene.id) && scene.duration>0)
  assert.ok(scene.poster>0 && scene.poster<1,scene.id)
  for(const [i,m] of scene.markers.entries())
    assert.ok(m.event && m.at>=0 && m.at<=scene.duration && (!i || m.at>=scene.markers[i-1].at),scene.id)
  ids.add(scene.id)
  const bytes=await readFile(resolve(dir,'rig/affect/baked',scene.id+'.glb'))
  const source=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  assert.equal(source.animations[0].name,scene.id)
  const {extras,samplers}=source.animations[0]
  assert.equal(extras.label,scene.label)
  assert.deepEqual(extras.markers,scene.markers,scene.id+' 的动作标记与目录不一致')
  assert.ok(Math.abs(source.accessors[samplers[0].input].max[0]-scene.duration)<.001,scene.id)
  if(feelings.some(f=>f.id===scene.id)) assert.ok(scene.markers.length && scene.markers.at(-1).at>scene.poster*scene.duration,scene.id)
  assert.deepEqual(bindings(source,source.animations[0]),rig,'互动动作绑定不一致 '+scene.id)
  if(scene.id==='ReceiveGift') {
    scene.contact=scene.markers.find(m=>m.event==='gift.receive')?.at
    assert.ok(scene.contact>0 && scene.contact<scene.duration)
  }
  takes.push({source,bytes,file:'affect/'+scene.id+'.glb'})
}
const packed=packTakes(takes)
catalog.takes={file:'takes.glb',bytes:packed.length,sha256:hash(packed)}
await writeFile(resolve('dist/story',catalog.takes.file),packed)
await writeFile('dist/pet.glb',glb)
await writeFile('dist/hand-cursor.png',await handCursor(glb))
await writeFile('dist/catalog.json',JSON.stringify(catalog))
for(const f of ['index.html','panel.html','portrait.png']) await copyFile('src/'+f,'dist/'+f)
await cp('assets/sounds','dist/sounds',{recursive:true})
const options = {
  entryPoints:['src/main.js','src/panel.js','src/style.css'], outdir:'dist', alias,
  bundle:true, format:'esm', splitting:true, target:'safari16', minify:!serve,
  define:{__APP_VERSION__:JSON.stringify(version),__CATALOG__:JSON.stringify(catalog)}, logLevel:'info'
}
if(serve) {
  const ctx = await context(options)
  await ctx.watch()
  await ctx.serve({host:'127.0.0.1',port:14723,servedir:'dist'})
} else {
  // Tauri embeds the entire output directory. Keep only the current hashed
  // esbuild chunks after a successful build, leaving other files untouched.
  const {metafile}=await build({...options,metafile:true})
  const outputs=new Set(Object.keys(metafile.outputs).map(path=>resolve(path)))
  for(const file of await readdir('dist',{withFileTypes:true})) {
    if(!file.isFile() || !/^chunk-[A-Z0-9]{8}\.js$/.test(file.name)) continue
    const path=resolve('dist',file.name)
    if(!outputs.has(path)) await unlink(path)
  }
  // Retire only exact copies from the older per-clip build. Files with
  // different contents and the original assets are never removed.
  async function removeOldCopy(file,bytes) {
    const path=resolve('dist/story',file)
    try {
      if(await realpath(path)===path && (await readFile(path)).equals(bytes))await unlink(path)
    } catch(e) {if(e.code!=='ENOENT')throw e}
  }
  for(const {file,bytes} of takes)await removeOldCopy(file,bytes)
  for(const file of ['manifest.json','door-mask.mjs','visibility.mjs'])
    await removeOldCopy(file,await readFile(resolve(dir,'story',file)))
}
console.log(`已接入 ${catalog.moves.length} 段动作、${catalog.faces.length} 种表情、${catalog.scenes.length} 段剧情动作、${catalog.affect.length} 段互动动作、${catalog.affectFaces.length} 种互动表情、${catalog.props.length} 件道具。`)
