import { chromium } from 'playwright-core'
import { resolve,sep } from 'node:path'
import { readFileSync } from 'node:fs'
export const catalog=JSON.parse(readFileSync('dist/catalog.json'))
// A full sequence submits hundreds of skinned frames. Prefer the native
// Metal backend on a Mac and allow the software fallback on headless CI.
const args=process.platform==='darwin'?['--enable-gpu','--use-angle=metal']:['--enable-unsafe-swiftshader']
export const browser=await chromium.launch({args,channel:process.env.PET_CHROMIUM_CHANNEL || undefined})
export const page=await browser.newPage({viewport:{width:828,height:570},deviceScaleFactor:1.5})
page.setDefaultTimeout(30000)
export const errors=[]
page.on('pageerror',e=>{ errors.push(String(e));console.error(e) })
page.on('console',e=>{
  if(e.type()==='error'){errors.push(e.text());console.error(e.text().slice(0,600))}
  if(e.type()==='warning') console.warn(e.text().slice(0,200))
})
await page.route('http://pet.test/**',async route=>{
  const name=new URL(route.request().url()).pathname.slice(1)||'index.html'
  const path=resolve('dist',name)
  if(!path.startsWith(resolve('dist')+sep)) return route.abort()
  await route.fulfill({path})
})
export async function open() {
  await page.goto('http://pet.test/')
  await page.waitForSelector('[data-ready=true]')
}
export const snap=name=>page.screenshot({path:'/tmp/dora-pet-'+name+'.png'})
