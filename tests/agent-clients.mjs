// Optional macOS integration check. Use actual CLIs with disposable homes,
// synthetic questions and a loopback-only Responses/Messages fixture. Probe
// their files with the compiled production parser before and after the reply.
import {createServer} from 'node:http'
import {spawn,spawnSync,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync,mkdirSync,readdirSync,readFileSync,rmSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'

const pet=resolve(process.argv[2]??'src-tauri/target/release/dora-pet')
assert.ok(existsSync(pet),'Build the pet or supply its executable path first')
const artifacts=execFileSync('cargo',['test','--release','--locked','--offline','--manifest-path','src-tauri/Cargo.toml',
  '--no-run','--message-format=json'],{encoding:'utf8'}).trim().split('\n').map(line=>JSON.parse(line))
const harness=artifacts.find(e=>e.executable && e.profile?.test && e.target.name==='dora-pet').executable
const question={header:'Color',question:'Choose a color',options:['Blue','Green'].map(label=>({label,description:label}))}

function fixture(client){
  let calls=0
  return createServer(async(req,res)=>{
    if(req.url==='/models') {
      res.end(JSON.stringify({object:'list',data:[{id:'deepseek-flash',object:'model'}]}))
      return
    }
    if(!req.url.startsWith('/v1/messages') && !req.url.endsWith('/responses')) {
      res.writeHead(404);res.end();return
    }
    let data=''
    for await(const b of req) data+=b
    const body=JSON.parse(data)
    res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'})
    const emit=(type,extra)=>res.write('event: '+type+'\ndata: '+JSON.stringify({type,...extra})+'\n\n')
    if(client==='codex'){
      const ask=++calls===1
      const response={id:'resp_'+calls,object:'response',status:'in_progress',model:body.model}
      const item=ask?{type:'function_call',id:'fc_question',call_id:'call_demo',name:'request_user_input',
        arguments:JSON.stringify({questions:[{...question,id:'color'}]})}:
        {type:'message',id:'msg_demo',role:'assistant',status:'completed',content:[{type:'output_text',text:'Done'}]}
      emit('response.created',{response})
      emit('response.output_item.added',{output_index:0,item})
      emit('response.output_item.done',{output_index:0,item})
      emit('response.completed',{response:{...response,status:'completed',output:[item],usage:{input_tokens:10,output_tokens:5,total_tokens:15}}})
    } else {
      const name=client==='dsh'?'ask_user_question':'AskUserQuestion'
      const ask=body.tools?.some(t=>t.name===name) && ++calls===1
      const usage={input_tokens:10,output_tokens:1,cache_creation_input_tokens:0,cache_read_input_tokens:0}
      emit('message_start',{message:{type:'message',id:'msg_demo'+calls,model:body.model,role:'assistant',content:[],stop_reason:null,stop_sequence:null,usage}})
      const input=client==='dsh'?{timeout:5,questions:[{...question,id:'color',multi_select:false}]}:{questions:[{...question,multiSelect:false}]}
      emit('content_block_start',{index:0,content_block:ask?{type:'tool_use',name,id:'toolu_1',input:{}}:{type:'text',text:''}})
      emit('content_block_delta',{index:0,delta:ask?{type:'input_json_delta',partial_json:JSON.stringify(input)}:{type:'text_delta',text:'Done'}})
      emit('content_block_stop',{index:0})
      emit('message_delta',{delta:{stop_reason:ask?'tool_use':'end_turn',stop_sequence:null},usage:{output_tokens:8}})
      emit('message_stop',{})
    }
    res.end()
  })
}

async function run(client) {
  const home=mkdtempSync(join(tmpdir(),'pet-agent-')),root=join(home,'.'+client)
  mkdirSync(root)
  const env={PATH:process.env.PATH,HOME:home,TMPDIR:tmpdir(),NO_PROXY:'127.0.0.1'}
  const server=fixture(client)
  let child
  const ask='Local fixture: ask for a color.'
  const launch=(args,extra)=>{
    child=spawn(client,args,{cwd:home,env:{...env,...extra},timeout:40000})
    child.stderr.on('data',()=>{})
  }
  function replay() {
    const rel=readdirSync(root,{recursive:true}).find(f=>f.startsWith(client==='claude'?'projects/':'sessions/') && /\.jsonl(\.zstd)?$/.test(f))
    if(!rel)return ''
    const key='DORA_REPLAY_'+client.toUpperCase()
    const check=spawnSync(harness,['replay_formats','--ignored','--nocapture'],{encoding:'utf8',
      env:{...env,DORA_EXPECT_DEMO_QUESTION:'1',[key]:join(root,rel)},timeout:3000})
    return check.status===0?check.stderr:''
  }
  async function checkQuestion(){
    for(let i=0;i<25;i++){
      const events=replay()
      if(events.includes('"Question": 1')) {
        assert.doesNotMatch(events,/"(ResultReady|Resolved|Continued|Finished)"/)
        return
      }
      await delay(120)
    }
    assert.fail(client+' did not expose a pending question')
  }
  try {
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const url='http://127.0.0.1:'+server.address().port
    const send=msg=>child.stdin.write(JSON.stringify(msg)+'\n')
    const rpc=(id,method,params)=>send({id,method,params})
    let answered=false,done=false
    if(client==='codex'){
      writeFileSync(join(root,'config.toml'),`model = "gpt-5.4"
model_provider = "test"
[model_providers.test]
name = "Local fixture"
base_url = "${url}/v1"
wire_api = "responses"
requires_openai_auth = false
[analytics]
enabled = false
`)
      launch(['app-server','--stdio'],{CODEX_HOME:root})
      rpc(1,'initialize',{clientInfo:{name:'pet_test',title:'Local event check',version:'1.0'},capabilities:{experimentalApi:true}})
      for await(const line of createInterface({input:child.stdout})){
        const msg=JSON.parse(line)
        assert.ok(!msg.error,'Codex RPC failure')
        if(msg.id===1 && msg.result){
          send({method:'initialized',params:{}})
          rpc(2,'thread/start',{modelProvider:'test',model:'gpt-5.4',cwd:home,sandbox:'read-only',ephemeral:false})
        }
        if(msg.id===2 && msg.result) rpc(3,'turn/start',{threadId:msg.result.thread.id,
          input:[{type:'text',text:ask,text_elements:[]}],collaborationMode:{mode:'plan',settings:{model:'gpt-5.4',reasoning_effort:null,developer_instructions:null}}})
        if(msg.method==='item/tool/requestUserInput'){
          await checkQuestion()
          send({id:msg.id,result:{answers:{color:{answers:['Blue']}}}})
          answered=true
        }
        if(msg.method==='turn/completed'){done=msg.params.turn.status==='completed';break}
      }
    } else if(client==='claude'){
      const queue=join(home,'.dora-pet/claude')
      mkdirSync(queue,{recursive:true})
      writeFileSync(join(queue,'active'),'1')
      const command='"'+pet+'" --dora-pet-hook claude'
      const hooks=Object.fromEntries(['UserPromptSubmit','PreToolUse','PostToolUse','Stop'].map(k=>
        [k,[{...(k==='PreToolUse'?{matcher:'^AskUserQuestion$'}:{}),hooks:[{type:'command',command,timeout:2}]}]]))
      writeFileSync(join(root,'settings.json'),JSON.stringify({hooks}))
      const list=()=>readdirSync(queue).filter(f=>f.endsWith('.event')).map(f=>JSON.parse(readFileSync(join(queue,f),'utf8')).kind)
      launch(['-p','--input-format','stream-json','--output-format','stream-json','--permission-prompt-tool','stdio','--tools',
        'AskUserQuestion','--verbose','--model','claude-sonnet-4-5'],{CLAUDE_CONFIG_DIR:root,ANTHROPIC_API_KEY:'local-fixture',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',DISABLE_AUTOUPDATER:'1',ANTHROPIC_BASE_URL:url})
      send({type:'user',message:{role:'user',content:ask},session_id:'',parent_tool_use_id:null})
      for await(const line of createInterface({input:child.stdout})){
        const msg=JSON.parse(line)
        if(msg.type==='control_request'){
          assert.equal(msg.request.tool_name,'AskUserQuestion')
          await checkQuestion()
          assert.ok(list().includes('question'))
          send({type:'control_response',response:{subtype:'success',request_id:msg.request_id,response:{
            behavior:'allow',updatedInput:{...msg.request.input,answers:{[question.question]:'Blue'}}}}})
          answered=true
        }
        if(msg.type==='result'){done=!msg.is_error;break}
      }
      assert.ok(list().includes('resultReady') && list().includes('finished'))
    } else {
      const patch=join(home,'local.yml')
      writeFileSync(patch,`- id: session-log-deepseek
  config:
    enabled: false
- id: llm-deepseek
  config:
    baseURL: "${url}"
- insert:
    - id: tool-ask-user
      name: '@deepseek-ai/dsh-tool-ask-user'
      config:
        mode: timed
        timeout: 5
`)
      launch(['--profile','headless','--patch',patch,ask],{DSH_HOME:root,DEEPSEEK_API_KEY:'local-fixture',DSH_TELEMETRY_MODE:'DISABLED',DEEPSEEK_BASE_URL:url})
      const end=once(child,'exit')
      for(let i=0;i<100 && !existsSync(join(root,'sessions'));i++) await delay(150)
      await checkQuestion()
      assert.equal((await end)[0],0)
      done=true
    }
    assert.ok(done && (answered || client==='dsh'),client+' did not finish the test turn')
    await delay(900)
    const final=replay()
    assert.match(final,/"Question": 1/)
    assert.match(final,/"Finished": 1/)
    assert.match(final,client==='dsh'?/"Continued": 1/:/"Resolved": 1/)
    console.log(client,'PASS',client==='dsh'?'question + excerpt → pending across turn end':'question + excerpt → answer → turn end')
  } finally {
    if(child && child.exitCode==null && !child.signalCode) {
      const exit=once(child,'exit')
      child.kill()
      await Promise.race([exit,delay(1500)])
    }
    server.close()
    server.closeAllConnections()
    rmSync(home,{recursive:true,force:true,maxRetries:2})
  }
}
for(const client of ['codex','claude','dsh']) await run(client)
