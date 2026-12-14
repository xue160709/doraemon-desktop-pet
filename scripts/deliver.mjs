import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

const {productName} = JSON.parse(readFileSync('src-tauri/tauri.conf.json'))
const source = resolve('src-tauri/target/release/bundle/macos',productName+'.app')
const app = resolve(productName+'.app')
const verify = path=>execFileSync('codesign',['--verify','--deep','--strict',path],{stdio:'inherit'})
verify(source)
execFileSync('ditto',[source,app])
verify(app)
console.log('应用已就绪',app)
