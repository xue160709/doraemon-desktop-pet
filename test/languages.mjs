import assert from 'node:assert/strict'
import {browser,page,errors,open} from './view.mjs'
try {
  await open()
  await page.click('#options')
  for(const [code,title] of Object.entries({ja:'ドラえもん',ko:'도라에몽',zh:'哆啦 A 梦',en:'Doraemon'})){
    await Promise.all([page.waitForEvent('load'),page.selectOption('#language',code)])
    await page.waitForSelector('[data-ready=true]')
    assert.equal(await page.title(),title)
    assert.equal(await page.inputValue('#language'),code)
    const free={zh:'完全免费',ja:'完全無料',en:'100% free',ko:'완전 무료'}[code]
    assert.equal(await page.innerText('.notice strong'),free)
    await page.click('#disclaimer')
    assert.equal(await page.innerText('#terms strong'),free)
    assert.match(await page.innerText('#terms'),/MIT/)
    await page.click('#acknowledge')
    await page.click('[data-width="640"]')
    assert.ok(await page.isVisible('#disclaimer'))
    assert.ok(await page.evaluate(()=>document.querySelector('#home').getBoundingClientRect().bottom<=document.querySelector('.sheet').getBoundingClientRect().bottom))
    await page.click('[data-width="256"]')
    await page.click('#options')
    for(const tab of ['moves','faces']){
      await page.click('#'+tab)
      for(let i=0;i<4;i++){
        await page.locator('#groups button').nth(i).click()
        const overflow=await page.locator('#cards button').evaluateAll(bs=>bs.filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.innerText))
        assert.deepEqual(overflow,[])
      }
    }
    await page.click('#options')
    console.log(code,title,'OK')
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
