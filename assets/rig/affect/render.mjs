import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {affectMotions as firstBank} from '../affect.js'

const path=name=>fileURLToPath(new URL(name,import.meta.url))
const args=process.argv.slice(2),movie=args.includes('--movie')
const negative=args.includes('--negative')
const affectMotions=negative?(await import('./negative.js')).negativeMotions:firstBank
const review=negative?'negative/review/':'review/'
const names=args.filter(k=>!k.startsWith('--'))
const files=new Map()
files.set('/Doraemon-Actions.glb',path('../../Doraemon-Actions.glb'))
if(!negative)for(const id of ['Wrapper','Dorayaki'])files.set('/'+id+'.glb',path('../../story/props/'+id+'.glb'))
for(const {id} of affectMotions)files.set('/'+id+'.glb',path('baked/'+id+'.glb'))
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader'],...(existsSync(chromium.executablePath())?{}:{channel:'chrome'})})
let encoder
try{
  const page=await browser.newPage()
  page.on('pageerror',e=>console.error(e))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin!=='http://affect.local')return route.abort()
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><meta charset="utf-8"><title>互动动作审片</title>'})
    if(!files.has(u.pathname))return route.abort()
    return route.fulfill({contentType:'model/gltf-binary',body:readFileSync(files.get(u.pathname))})
  })
  await page.goto('http://affect.local/')
  const script=await build({entryPoints:[path('viewer.js')],bundle:true,write:false,target:'es2022',minify:true,
    define:{__NEGATIVE__:String(negative)}})
  await page.addScriptTag({content:script.outputFiles[0].text})
  await page.evaluate(w=>window.boot(w),movie?760:720)
  mkdirSync(path(review),{recursive:true})
  if(!movie){
    for(const sheet of names.length?names:['faces','first','second','detail']){
      if(!['faces','first','second','detail','size','acting'].includes(sheet))throw Error('Unknown sheet '+sheet)
      const png=await page.evaluate(name=>window[name](),sheet)
      writeFileSync(path(review+sheet+'.png'),Buffer.from(png,'base64'))
      console.log('Rendered',sheet)
    }
  }else{
    const tmp=path(review+'preview.'+process.pid+'.mp4')
    encoder=spawn('ffmpeg',['-v','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','pipe:0',
      '-an','-pix_fmt','yuv420p','-c:v','libx264','-crf','16','-preset','fast','-movflags','+faststart',tmp],{stdio:['pipe','ignore','inherit']})
    const done=once(encoder,'close')
    for(const [i,clip] of affectMotions.entries()){
      const frames=Math.round(clip.duration*30)
      for(let k=0;k<frames;k++){
        const jpg=await page.evaluate(seq=>window.frame(...seq),[i,k,frames])
        if(!encoder.stdin.write(Buffer.from(jpg,'base64')))await once(encoder.stdin,'drain')
      }
      console.log('Rendered',clip.id,frames)
    }
    encoder.stdin.end()
    const [exitCode]=await done
    if(exitCode!==0)throw Error('Encoder exit '+exitCode)
    encoder=null
    renameSync(tmp,path(review+'preview.mp4'))
  }
}finally{
  encoder?.kill()
  await browser.close()
}
