import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
const tray = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
  <path d="M2.24 9.333a10 10 0 0 1 19.52 0Z"/>
  <path d="M2.08 13.333h19.84A10 10 0 0 1 13 21.95v-2.4a2.5 2.5 0 1 0-2 0v2.4a10 10 0 0 1-8.92-8.617Z"/>
  <rect x=".667" y="10.667" width="22.666" height="1.333" rx=".667"/>
</svg>`
const dir = 'src-tauri/icons'
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  async function raster(svg,width,file) {
    await page.setViewportSize({width,height:width})
    await page.setContent('<style>body{margin:0}svg{width:100%}</style>'+svg)
    const bytes = await page.screenshot({omitBackground:true})
    await writeFile(file,bytes)
  }
  await raster(tray,36,dir+'/tray.png')
} finally { await browser.close() }
