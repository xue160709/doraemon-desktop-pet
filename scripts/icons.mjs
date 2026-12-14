import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {copyFile,mkdtemp,rm} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'

const portrait=process.argv.includes('--portrait')
const {outputFiles}=await build({entryPoints:['scripts/portrait.js'],bundle:true,write:false})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const dir=await mkdtemp(join(tmpdir(),'pet-icons-'))
try {
  const page=await browser.newPage({viewport:{width:1024,height:1024}})
  await page.route('http://portrait.test/**',route=>route.request().url().endsWith('/pet.glb')
    ? route.fulfill({path:resolve('assets/Doraemon-Actions.glb')})
    : route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}))
  await page.goto('http://portrait.test/')
  await page.addScriptTag({content:outputFiles[0].text})
  await page.evaluate(icon=>window.portrait(icon),!portrait)
  const png=join(dir,'portrait.png')
  const generate=(...args)=>execFileSync('node_modules/.bin/tauri',['icon',png,'-o',dir,...args],{windowsHide:true})
  await page.locator('canvas').screenshot({path:png,omitBackground:true})
  if(portrait){
    generate('-p','128')
    await copyFile(join(dir,'128x128.png'),'src/portrait.png')
  } else {
    generate()
    for(const name of ['icon.png','icon.ico']) await copyFile(join(dir,name),'src-tauri/icons/'+name)
    // Match the system's light tile at native size so macOS doesn't inset the portrait again.
    await page.evaluate(()=>{
      document.querySelector('canvas').style.cssText=`
        position:absolute;inset:100px;width:824px;height:824px;
        border-radius:50%;corner-shape:superellipse(2.32);
        background:linear-gradient(#f5f5f6,#d3d4d6);box-shadow:0 10px 15px #0003`
    })
    await page.screenshot({path:png,omitBackground:true})
    generate()
    await copyFile(join(dir,'icon.icns'),'src-tauri/icons/icon.icns')
  }
} finally {
  await browser.close()
  await rm(dir,{recursive:true,force:true})
}
