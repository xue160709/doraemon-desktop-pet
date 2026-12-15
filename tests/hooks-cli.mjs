import {strict as assert} from 'node:assert'
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'

const home=mkdtempSync(join(tmpdir(),'pet-hook-check-'))
const bin=resolve(process.argv[2]??'src-tauri/target/release/dora-pet')
try {
  for(const [source,fixture,expected] of [
    ['codex',{session_id:'private',hook_event_name:'PermissionRequest',tool_name:'Bash',tool_input:'secret'},'approval'],
    ['claude',{session_id:'private',hook_event_name:'PreToolUse',tool_name:'AskUserQuestion',tool_use_id:'a',tool_input:'secret'},'question'],
    ['antigravity',{conversationId:'private',hookEventName:'PreToolUse',toolCall:{name:'ask_question',args:'secret'}},'question']
  ]){
    const dir=join(home,'.dora-pet',source)
    mkdirSync(dir,{recursive:true})
    const send=body=>{
      const result=spawnSync(bin,['--dora-pet-hook',source],{input:body,encoding:'utf8',env:{...process.env,HOME:home,USERPROFILE:home},timeout:2200})
      assert.equal(result.status,0,result.stderr)
      if(source==='antigravity'){
        const pre=body===JSON.stringify(fixture)
        assert.deepEqual(JSON.parse(result.stdout),pre?{decision:'allow'}:{})
      } else assert.equal(result.stdout,'')
    }
    send(JSON.stringify(fixture))
    assert.deepEqual(readdirSync(dir),[])
    writeFileSync(join(dir,'active'),'1')
    send('not JSON')
    send(JSON.stringify(fixture))
    const files=readdirSync(dir).filter(f=>f.endsWith('.event'))
    assert.equal(files.length,1)
    const contents=readFileSync(join(dir,files[0]),'utf8')
    assert.doesNotMatch(contents,/secret|private/)
    const event=JSON.parse(contents)
    assert.equal(event.kind,expected)
    assert.equal(event.source,source)
    if(source==='antigravity'){
      send(JSON.stringify({...fixture,hookEventName:'PostToolUse',result:'secret'}))
      const after=readdirSync(dir).filter(f=>f.endsWith('.event') && !files.includes(f))
      assert.equal(after.length,1)
      const result=JSON.parse(readFileSync(join(dir,after[0]),'utf8'))
      assert.equal(result.kind,'resultReady')
      assert.equal(result.request,event.request)
      assert.ok(!JSON.stringify(result).includes('secret'))
    }
    console.log(source,expected,'OK')
  }
} finally {rmSync(home,{recursive:true,force:true})}
