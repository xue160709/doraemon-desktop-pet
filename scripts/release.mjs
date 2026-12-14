import {createHash, createPublicKey, verify} from 'node:crypto'
import {readFileSync,statSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root=dirname(dirname(fileURLToPath(import.meta.url)))
const read=path=>readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n')
const json=path=>JSON.parse(read(path))
const {version}=json('package.json'), config=json('src-tauri/tauri.conf.json')
const {updater}=config.plugins, info=json('scripts/release-info.json')
const cargo=read('src-tauri/Cargo.toml')
const repo=cargo.match(/^repository = "https:\/\/github.com\/([\w.-]+\/[\w.-]+)"$/m)[1]
const base='https://github.com/'+repo+'/releases'
const prefix='Doraemon-'+version+'-'
export const packagesByTarget={
  'darwin-aarch64':prefix+'macos-apple-silicon.app.tar.gz',
  'darwin-x86_64':prefix+'macos-intel.app.tar.gz',
  'windows-x86_64':prefix+'windows-x64-setup.exe'
}
const packages=Object.values(packagesByTarget)
const installers=['macos-apple-silicon','macos-intel'].flatMap(chip=>['pkg','dmg'].map(ext=>prefix+chip+'.'+ext))
const assets=[...installers,...packages,...packages.map(file=>file+'.sig'),'latest.json']

export function checkVersion() {
  assert.match(version,/^\d+\.\d+\.\d+$/)
  const npm=json('package-lock.json')
  for(const v of [npm.version,npm.packages[''].version,config.version,info.version,
    cargo.match(/^version = "([^"]+)"/m)[1],
    read('src-tauri/Cargo.lock').match(/name = "dora-pet"\nversion = "([^"]+)"/)[1]])
    assert.equal(v,version,'Release versions must match')
  for(const lang of ['zh','en','ja','ko']) assert.ok(info.notes[lang].trim())
  assert.deepEqual(updater.endpoints,[base+'/latest/download/latest.json'])
  assert.equal(updater.requireSignedVersion,true)
  assert.ok(!updater.allowDowngrades && !updater.dangerousInsecureTransportProtocol)
  return version
}

// Check both Minisign signatures. The first covers the BLAKE2b digest and the
// second binds the signed file name and version to that signature.
export function verifyArtifact(bytes,signature,pubkey,file,releaseVersion) {
  const lines=encoded=>Buffer.from(encoded,'base64').toString('utf8').trimEnd().split(/\r?\n/)
  const [,key]=lines(pubkey), [,sig,comment,global]=lines(signature)
  const pub=Buffer.from(key,'base64'), packet=Buffer.from(sig,'base64')
  assert.equal(pub.length,42)
  assert.equal(packet.length,74)
  assert.equal(packet.toString('ascii',0,2),'ED')
  assert.ok(pub.subarray(2,10).equals(packet.subarray(2,10)),'Wrong updater signing key')
  const publicKey=createPublicKey({key:Buffer.concat([
    Buffer.from('302a300506032b6570032100','hex'),pub.subarray(10)
  ]),format:'der',type:'spki'})
  const detached=packet.subarray(10)
  assert.ok(verify(null,createHash('blake2b512').update(bytes).digest(),publicKey,detached),'Invalid package signature')
  assert.ok(comment.startsWith('trusted comment: '))
  const trusted=comment.slice('trusted comment: '.length)
  assert.ok(verify(null,Buffer.concat([detached,Buffer.from(trusted)]),publicKey,Buffer.from(global,'base64')),'Invalid trusted comment')
  const fields=trusted.split('\t')
  assert.deepEqual(fields.filter(f=>f.startsWith('version:')),['version:'+releaseVersion])
  assert.deepEqual(fields.filter(f=>f.startsWith('file:')),['file:'+file])
}

export function manifest(dir,pubkey=updater.pubkey) {
  const platforms={}
  for(const [target,file] of Object.entries(packagesByTarget)) {
    const signature=readFileSync(join(dir,file+'.sig'),'utf8').trim()
    verifyArtifact(readFileSync(join(dir,file)),signature,pubkey,file,version)
    platforms[target]={url:base+'/download/v'+version+'/'+file,signature}
  }
  return {version,notes:info.notes.en,notes_i18n:info.notes,pub_date:new Date().toISOString(),platforms}
}

export function sign(dir,file) {
  assert.ok(packages.includes(file))
  const cli=join(root,'node_modules/@tauri-apps/cli/tauri.js')
  execFileSync(process.execPath,[cli,'signer','sign','--app-version',version,file],{
    cwd:dir,stdio:['ignore','ignore','inherit'],env:{TAURI_SIGNING_PRIVATE_KEY_PASSWORD:'',...process.env}
  })
}

export function prepare(dir,pubkey=updater.pubkey) {
  checkVersion()
  for(const file of [...installers,...packages]) {
    const stat=statSync(join(dir,file))
    assert.ok(stat.isFile() && stat.size>0,'Empty or invalid file: '+file)
  }
  for(const file of packages) sign(dir,file)
  const release=manifest(dir,pubkey)
  writeFileSync(join(dir,'latest.json'),JSON.stringify(release,null,2)+'\n')
  const sums=assets.map(file=>createHash('sha256').update(readFileSync(join(dir,file))).digest('hex')+'  '+file)
  writeFileSync(join(dir,'SHA256SUMS.txt'),sums.join('\n')+'\n')
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [, ,cmd,path]=process.argv
  if(cmd==='version') console.log(checkVersion())
  else if(cmd==='prepare' && path) {
    if(process.env.GITHUB_REPOSITORY) assert.equal(process.env.GITHUB_REPOSITORY,repo)
    if(!process.env.TAURI_SIGNING_PRIVATE_KEY && !process.env.TAURI_SIGNING_PRIVATE_KEY_PATH)
      throw Error('Missing updater signing key')
    prepare(resolve(path))
    console.log('Signed and verified all three updates for v'+version)
  } else if(cmd==='files') console.log([...assets,'SHA256SUMS.txt'].join('\n'))
  else throw Error('Usage: node scripts/release.mjs version | prepare DIR | files')
}
