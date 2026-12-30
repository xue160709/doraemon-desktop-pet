import { chromium } from 'playwright-core'
import { extname,resolve,sep } from 'node:path'
import { createReadStream,readFileSync,realpathSync } from 'node:fs'
import { realpath,stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
export const catalog=JSON.parse(readFileSync('dist/catalog.json'))

// Passing the entire 44 MiB model through the automation protocol on every
// reload can dominate startup. Stream the built files directly to Chrome.
const root=realpathSync('dist')
const types=new Map(Object.entries({
  '.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.glb':'model/gltf-binary','.json':'application/json','.png':'image/png',
  '.svg':'image/svg+xml','.wav':'audio/wav'
}))
const server=createServer(async(req,res)=>{
  try {
    if(req.method!=='GET' || req.headers.host!==host)return res.writeHead(403).end()
    const name=new URL(req.url,baseURL).pathname.slice(1)||'index.html'
    if(name==='favicon.ico')return res.writeHead(204).end()
    const type=types.get(extname(name))
    if(!type || !/^[a-z0-9._/-]+$/i.test(name))return res.writeHead(404).end()
    const path=await realpath(resolve(root,name))
    if(!path.startsWith(root+sep))return res.writeHead(404).end()
    const info=await stat(path)
    if(!info.isFile())return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,'Cache-Control':'no-store'})
    // Avoid hundreds of small reads for the large rig without allocating
    // a model-sized buffer for thumbnails or sound effects.
    const highWaterMark=info.size>1024*1024 ? 1024*1024 : 64*1024
    await pipeline(createReadStream(path,{highWaterMark}),res)
  } catch {
    if(!res.headersSent)res.writeHead(404).end()
    else res.destroy()
  }
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
server.unref()
const host='127.0.0.1:'+server.address().port,baseURL='http://'+host
// A full sequence submits hundreds of skinned frames. Prefer the native
// Metal backend on a Mac and allow the software fallback on headless CI.
const args=process.platform==='darwin'?['--enable-gpu','--use-angle=metal']:['--enable-unsafe-swiftshader']
export const browser=await chromium.launch({args,channel:process.env.PET_CHROMIUM_CHANNEL || undefined})
browser.once('disconnected',()=>server.close())
export const page=await browser.newPage({baseURL,viewport:{width:828,height:570},deviceScaleFactor:1.5})
page.setDefaultTimeout(30000)
export const errors=[]
page.on('pageerror',e=>{ errors.push(String(e));console.error(e) })
page.on('console',e=>{
  if(e.type()==='error'){errors.push(e.text());console.error(e.text().slice(0,600))}
  if(e.type()==='warning') console.warn(e.text().slice(0,200))
})
export async function open() {
  await page.goto('/')
  await page.waitForSelector('[data-ready=true]')
}
export const snap=name=>page.screenshot({path:'/tmp/dora-pet-'+name+'.png'})
