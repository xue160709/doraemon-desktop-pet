import assert from 'node:assert/strict'
import test from 'node:test'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {checkVersion,packagesByTarget,manifest,verifyArtifact} from '../scripts/release.mjs'

test('release notes match the built action and expression catalog',()=>{
  const {moves,faces}=JSON.parse(readFileSync('dist/catalog.json'))
  const notes=execFileSync(process.execPath,['scripts/release-notes.mjs',checkVersion(),'xue160709/doraemon-desktop-pet'],{encoding:'utf8'})
  assert.ok(notes.includes(`${moves.length} 段动作、${faces.length} 种表情`))
})

test('release rehearsal uses real, version-bound signatures for every target',()=>{
  const dir=mkdtempSync(join(tmpdir(),'pet-release-test-'))
  const version=checkVersion()
  const file=name=>join(dir,name)
  const read=name=>readFileSync(file(name))
  try {
    const list=execFileSync(process.execPath,['scripts/release.mjs','files'],{encoding:'utf8'}).trim().split(/\r?\n/)
    assert.equal(new Set(list).size,12)
    const source=list.filter(f=>/\.(dmg|pkg|exe|tar\.gz)$/.test(f))
    assert.equal(source.length,7)
    for(const name of source) writeFileSync(file(name),'fixture for '+name)
    execFileSync(process.execPath,['scripts/rehearse-release.mjs',dir])
    const latest=JSON.parse(read('latest.json'))
    assert.equal(latest.version,version)
    assert.ok(Number.isFinite(Date.parse(latest.pub_date)))
    assert.deepEqual(Object.keys(latest.platforms).sort(),['darwin-aarch64','darwin-x86_64','windows-x86_64'])
    for(const [target,name] of Object.entries(packagesByTarget)) {
      const {url,signature}=latest.platforms[target]
      assert.equal(url,'https://github.com/xue160709/doraemon-desktop-pet/releases/download/v'+version+'/'+name)
      assert.equal(signature,read(name+'.sig').toString().trim())
    }
    const sums=read('SHA256SUMS.txt').toString().trim().split('\n')
    assert.deepEqual(sums,list.slice(0,-1).map(name=>createHash('sha256').update(read(name)).digest('hex')+'  '+name))
    assert.throws(()=>manifest(dir),/Wrong updater signing key/)
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

test('tampering with a package, filename, version or trusted comment fails closed',()=>{
  const dir=mkdtempSync(join(tmpdir(),'pet-sign-test-'))
  const cli=join(process.cwd(),'node_modules/@tauri-apps/cli/tauri.js')
  const key=join(dir,'fixture.key'), file='fixture.app.tar.gz', version=checkVersion()
  const env={...process.env,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:''}
  delete env.TAURI_SIGNING_PRIVATE_KEY
  delete env.TAURI_SIGNING_PRIVATE_KEY_PATH
  const signer=(...args)=>execFileSync(process.execPath,[cli,'signer',...args],{cwd:dir,stdio:'ignore',env})
  try {
    signer('generate','--ci','-p','','-w',key)
    const pubkey=readFileSync(key+'.pub','utf8').trim(), data=Buffer.from('fixture')
    writeFileSync(join(dir,file),data)
    signer('sign','-f',key,'--app-version',version,file)
    const signature=readFileSync(join(dir,file+'.sig'),'utf8').trim()
    verifyArtifact(data,signature,pubkey,file,version)
    assert.throws(()=>verifyArtifact(Buffer.from('altered'),signature,pubkey,file,version),/Invalid package signature/)
    assert.throws(()=>verifyArtifact(data,signature,pubkey,file,'99.0.0'))
    assert.throws(()=>verifyArtifact(data,signature,pubkey,'other.app.tar.gz',version))
    const bad=Buffer.from(Buffer.from(signature,'base64').toString().replace('version:'+version,'version:99.0.0')).toString('base64')
    assert.throws(()=>verifyArtifact(data,bad,pubkey,file,'99.0.0'),/Invalid trusted comment/)
  } finally {rmSync(dir,{recursive:true,force:true})}
})
