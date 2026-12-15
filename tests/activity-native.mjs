import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
const root=mkdtempSync(join(tmpdir(),'pet-check-'))
writeFileSync(join(root,'test-home'),'')
try {
  const env={...process.env,DORA_ACTIVITY_FIXTURE:root,CODEX_HOME:join(root,'.codex'),
    CLAUDE_CONFIG_DIR:join(root,'.claude'),DSH_HOME:join(root,'.dsh'),
    TAURI_CONFIG:JSON.stringify({identifier:'com.chinesedora.desktoppet.activity.check'})}
  const res=spawnSync('cargo',['run','--release','--locked','--manifest-path','src-tauri/Cargo.toml','--features','activity-check'],{env,stdio:'inherit',timeout:600000})
  if(res.error || res.signal) console.error(res.error??res.signal)
  process.exitCode=res.status??1
} finally {rmSync(root,{recursive:true,force:true})}
