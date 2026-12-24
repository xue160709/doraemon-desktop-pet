import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolveLanguage, catalogs, translate} from '../src/i18n.js'
import {feelings} from '../src/feelings.js'
test('language preferences override the system and fall back to English',()=>{
  assert.equal(resolveLanguage('auto','zh-TW'),'zh')
  assert.equal(resolveLanguage(null,'ja-JP'),'ja')
  assert.equal(resolveLanguage('ko','en-US'),'ko')
  assert.equal(resolveLanguage(null,'fr-FR'),'en')
})
test('all translated catalogs match the bundled model and UI',()=>{
  const {moves,faces,motionGroups,expressionGroups}=JSON.parse(readFileSync('dist/catalog.json'))
  for(const [lang,groups] of Object.entries(catalogs)){
    for(const {label} of feelings) assert.ok(translate(lang,label))
    groups.forEach((group,i)=>{
      const entries=group.split('|')
      assert.equal(entries.length,[moves,faces,motionGroups,expressionGroups][i].length)
      assert.ok(entries.every(Boolean))
    })
    for(const file of ['src/panel.js','src/update-panel.js','src/main.js','src/system-panel.js','src/clock-panel.js','src/story-panel.js','src/bond-panel.js']){
      for(const [,key] of readFileSync(file,'utf8').matchAll(/\b(?:t|tr)\('([^']+)'\)/g))
        assert.ok(translate(lang,key))
    }
  }
})
