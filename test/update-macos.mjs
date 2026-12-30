// Run after a native app build. No production key or installation is touched.
import {execFileSync,spawn} from 'node:child_process'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createServer} from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {checkVersion,packagesByTarget,verifyArtifact} from '../scripts/release.mjs'

assert.equal(process.platform,'darwin')
const version=checkVersion(), previous='1.0.99'
const home=mkdtempSync('/private/tmp/dora-upgrade-')
const target=resolve('src-tauri/target'), app='哆啦 A 梦.app'
const arch=process.arch==='arm64'?'darwin-aarch64':'darwin-x86_64'
const filename=packagesByTarget[arch]
const key=join(home,'test.key'), cli=resolve('node_modules/@tauri-apps/cli/tauri.js')
const file=path=>join(home,path)
const read=path=>readFileSync(file(path),'utf8')
const write=(path,data)=>writeFileSync(file(path),data)
const run=(cmd,args,options={})=>execFileSync(cmd,args,{cwd:home,stdio:'inherit',...options})
const signEnv={...process.env,TAURI_SIGNING_PRIVATE_KEY_PATH:key,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:''}
delete signEnv.TAURI_SIGNING_PRIVATE_KEY
let payload,manifest,downloads=0,checks=0
const server=createServer((req,res)=>{
  if(req.url==='/latest.json') {
    if(++checks===1) return res.writeHead(503).end()
    return res.end(JSON.stringify(manifest))
  }
  if(req.url==='/releases/download/v'+version+'/'+filename) {
    downloads++
    if(downloads===1) return res.writeHead(503).end()
    return res.end([2,4].includes(downloads)?Buffer.from('corrupt data'):payload)
  }
  res.writeHead(404).end()
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
try {
  console.log('Isolated test:',home)
  run(process.execPath,[cli,'signer','generate','--ci','-p','','-w',key],{stdio:'ignore',env:signEnv})
  const pubkey=read('test.key.pub').trim()
  for(const path of ['dist','assets/sounds','rust-toolchain.toml','src-tauri'])
    cpSync(path,file(path),{recursive:true,filter:f=>!['src-tauri/target','src-tauri/gen'].includes(f)})
  mkdirSync(file('test'))
  cpSync('test/update-smoke.rs',file('test/native.rs'))
  // Only this temporary copy talks to a loopback server. All package and
  // signed-version checks are identical to those in the shipped binary.
  const rs='src-tauri/src/updates.rs',toml='src-tauri/Cargo.toml'
  // Keep the normal startup delay but compress the daily interval for the test.
  const rust=read(rs).replace('.configure_client(|client| client.https_only(true))','')
    .replace('Duration::from_secs(24 * 60 * 60)','Duration::from_secs(2)')
  assert.ok(!rust.includes('https_only(true)') && rust.includes('CHECK_EVERY: Duration = Duration::from_secs(2)'))
  write(rs,rust)
  write(toml,read(toml).replace(/^repository = .+$/m,'repository = "'+origin+'"')+
    '\n[[bin]]\nname = "dora-update-smoke"\npath = "src/main.rs"\n')
  const config=JSON.parse(read('src-tauri/tauri.conf.json'))
  config.identifier='com.chinesedora.desktoppet.'+server.address().port+'.update.check'
  Object.assign(config.plugins.updater,{pubkey,endpoints:[origin+'/latest.json'],dangerousInsecureTransportProtocol:true})
  const bundle=v=>{
    const dir=file(v), dest=join(dir,app), info=join(dest,'Contents/Info.plist')
    mkdirSync(dir)
    cpSync(join(target,'release/bundle/macos',app),dest,{recursive:true})
    const set=(k,val)=>run('plutil',['-replace',k,'-string',val,info])
    set('CFBundleIdentifier',config.identifier)
    set('CFBundleVersion',v)
    set('CFBundleShortVersionString',v)
    config.version=v
    write('src-tauri/tauri.conf.json',JSON.stringify(config))
    run('cargo',['build','--locked','--release','--features','native-check','--manifest-path','src-tauri/Cargo.toml'],{
      env:{...process.env,CARGO_TARGET_DIR:target}
    })
    cpSync(join(target,'release/dora-update-smoke'),join(dest,'Contents/MacOS/dora-pet'))
    run('codesign',['--force','--deep','--sign','-','--options','runtime',dest])
    run('codesign',['--verify','--strict','--deep',dest])
    return dest
  }
  const old=bundle(previous), next=bundle(version), direct=file('direct/'+app)
  cpSync(old,direct,{recursive:true})
  run('tar',['--format','ustar','--no-xattrs','--no-acls','--no-fflags','-czf',filename,'-C',version,app],{
    env:{...process.env,COPYFILE_DISABLE:'1'}
  })
  run(process.execPath,[cli,'signer','sign','--app-version',version,filename],{env:signEnv,stdio:'ignore'})
  const signature=read(filename+'.sig').trim()
  payload=readFileSync(file(filename))
  verifyArtifact(payload,signature,pubkey,filename,version)
  manifest={version,notes:'Test',platforms:{[arch]:{signature,url:origin+'/releases/download/v'+version+'/'+filename}}}
  const bin='Contents/MacOS/dora-pet'
  async function exercise(appDir,logfile,overrides={}) {
    const child=spawn(join(appDir,bin),[],{
      cwd:home,env:{...process.env,PET_UPDATE_RECEIPT:file(logfile),...overrides},stdio:'inherit'
    })
    let log=''
    for(let n=0;n<800;n++) {
      await delay(100)
      if(existsSync(file(logfile))) log=read(logfile)
      if(/PASS|FAIL/.test(log)) break
    }
    console.log(log)
    if(!log.includes('PASS') && child.exitCode===null) child.kill()
    assert.ok(log.includes(version+' "PASS'))
    run('codesign',['--verify','--deep','--strict',appDir])
    run('cmp',[join(appDir,bin),join(next,bin)])
    await delay(500)
    return log
  }
  const log=await exercise(old,'receipt')
  assert.ok(log.includes('pet prompt ') && log.includes('v'+version))
  assert.match(log,/background failures silent/)
  assert.ok(log.includes(previous+' "TAMPER'),'defer must not replace the app')
  assert.match(log,/rejected cached data/)
  assert.match(log,/rejected manual download/)
  assert.match(log,/confirmed manual restart/)
  assert.equal(downloads,5)
  assert.ok(checks>=7)
  const shortcut=await exercise(direct,'direct-receipt',{PET_UPDATE_AUTO_FROM:previous})
  assert.match(shortcut,/confirmed pet restart/)
  assert.equal(downloads,6)
  console.log({checks,downloads})
} finally {
  server.close()
  rmSync(home,{recursive:true,force:true})
}
