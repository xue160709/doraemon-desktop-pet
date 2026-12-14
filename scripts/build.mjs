import { build, context } from 'esbuild'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const dir = resolve('assets')
const serve = process.argv.includes('--serve')
const alias = { 'three/addons':resolve('node_modules/three/examples/jsm'), three:resolve('node_modules/three/build/three.module.js') }
await mkdir('dist/thumbs',{recursive:true})

// Build the catalog from the original motion and expression definitions.
const {outputFiles} = await build({
  stdin:{ contents:`
    import { motions, motionGroups } from './motions.js'
    import { expressions, expressionGroups } from './face-rig.js'
    export default {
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
await writeFile('dist/pet.glb',glb)
await writeFile('dist/catalog.json',JSON.stringify(catalog))
for(const f of ['index.html','panel.html','portrait.png']) await copyFile('src/'+f,'dist/'+f)
const options = {
  entryPoints:['src/main.js','src/panel.js','src/style.css'], outdir:'dist', alias,
  bundle:true, format:'esm', splitting:true, target:'safari16', minify:!serve,
  define:{__CATALOG__:JSON.stringify(catalog)}, logLevel:'info'
}
if(serve) {
  const ctx = await context(options)
  await ctx.watch()
  await ctx.serve({host:'127.0.0.1',port:14723,servedir:'dist'})
} else await build(options)
console.log(`已接入 ${catalog.moves.length} 段动作、${catalog.faces.length} 种表情。`)
