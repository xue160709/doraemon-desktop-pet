// A dry run must never use the production key or upload its test manifest.
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {prepare} from './release.mjs'

const dir=mkdtempSync(join(tmpdir(),'pet-rehearsal-'))
try {
  const key=join(dir,'test.key')
  execFileSync(process.execPath,['node_modules/@tauri-apps/cli/tauri.js','signer','generate','--ci','-p','','-w',key],{stdio:'ignore'})
  delete process.env.TAURI_SIGNING_PRIVATE_KEY_PATH
  process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD=''
  process.env.TAURI_SIGNING_PRIVATE_KEY=readFileSync(key,'utf8').trim()
  prepare(resolve(process.argv[2]),readFileSync(key+'.pub','utf8').trim())
  console.log('Rehearsal only. Do not publish these test signatures.')
} finally { rmSync(dir,{recursive:true,force:true}) }
