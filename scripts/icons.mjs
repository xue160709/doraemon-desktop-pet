import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {copyFile,mkdtemp} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'

const dir=await mkdtemp(join(tmpdir(),'pet-icons-'))
const {outputFiles}=await build({entryPoints:['scripts/portrait.js'],bundle:true,write:false})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:1024,height:1024}})
  await page.route('http://portrait.test/**',route=>route.request().url().endsWith('/pet.glb')
    ? route.fulfill({path:resolve('assets/Doraemon-Actions.glb')})
    : route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}))
  await page.goto('http://portrait.test/')
  await page.addScriptTag({content:outputFiles[0].text})
  await page.evaluate(()=>window.portrait())
  const png=join(dir,'portrait.png')
  await page.locator('canvas').screenshot({path:png,omitBackground:true})
  execFileSync('node_modules/.bin/tauri',['icon',png,'-o',dir],{windowsHide:true})
  for(const name of ['icon.png','icon.icns','icon.ico']) await copyFile(join(dir,name),'src-tauri/icons/'+name)
  await copyFile(join(dir,'128x128.png'),'src/portrait.png')
} finally {await browser.close()}
