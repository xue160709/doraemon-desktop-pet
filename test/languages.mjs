import assert from 'node:assert/strict'
import {browser,page,errors,open} from './view.mjs'
try {
  const repo='https://github.com/xue160709/doraemon-desktop-pet'
  await page.context().route(repo,route=>route.fulfill({contentType:'text/html',body:'<title>Repository</title>'}))
  await open()
  await page.click('#options')
  for(const [code,title] of Object.entries({ja:'ドラえもん',ko:'도라에몽',zh:'哆啦 A 梦',en:'Doraemon'})){
    await Promise.all([page.waitForEvent('load'),page.selectOption('#language',code)])
    await page.waitForSelector('[data-ready=true]')
    assert.equal(await page.title(),title)
    assert.equal(await page.inputValue('#language'),code)
    assert.ok(await page.isVisible('#language'))
    assert.ok(await page.isHidden('#repository'))
    const gaze=page.locator('[data-setting="gaze"]')
    const initial=await gaze.getAttribute('aria-checked')
    await page.locator('.toggle-card:has([data-setting="gaze"]) strong').click()
    assert.notEqual(await gaze.getAttribute('aria-checked'),initial)
    await gaze.press('Space')
    assert.equal(await gaze.getAttribute('aria-checked'),initial)
    await page.click('#about')
    const free={zh:'完全免费',ja:'完全無料',en:'100% free',ko:'완전 무료'}[code]
    assert.equal(await page.innerText('.notice strong'),free)
    const link=page.locator('#repository')
    assert.equal(await link.getAttribute('href'),repo)
    assert.equal(await link.innerText(),{zh:'GitHub 源码',ja:'GitHub ソース',ko:'GitHub 소스',en:'GitHub source'}[code])
    assert.ok(await link.evaluate(a=>{
      const r=a.getBoundingClientRect()
      return r.left>=a.previousElementSibling.getBoundingClientRect().right &&
        r.right<=a.nextElementSibling.getBoundingClientRect().left && a.scrollWidth<=a.clientWidth
    }))
    const [popup]=await Promise.all([page.waitForEvent('popup'), link.click()])
    assert.equal(popup.url(),repo)
    await popup.close()
    assert.ok(await page.isVisible('#settings'))
    await page.click('#disclaimer')
    assert.equal(await page.innerText('#terms strong'),free)
    assert.match(await page.innerText('#terms'),/MIT/)
    await page.click('#acknowledge')
    await page.keyboard.press('Escape')
    assert.ok(await page.isHidden('#about-dialog'))
    assert.ok(await page.isVisible('#language'),'Escape closes only the current dialog')
    for(const size of ['640','256']) {
      await page.click('[data-width="'+size+'"]')
      assert.ok(await page.locator('#settings').evaluate(el=>el.scrollHeight<=el.clientHeight && el.scrollWidth<=el.clientWidth),code+' '+size)
      assert.ok(await page.evaluate(()=>document.querySelector('#home').getBoundingClientRect().bottom<=document.querySelector('.sheet').getBoundingClientRect().bottom))
      const toggles=page.locator('#settings [role=switch]')
      assert.equal(await toggles.count(),4)
      for(const b of await toggles.all()) {
        const help=page.locator('#'+await b.getAttribute('aria-describedby'))
        assert.ok(await help.isHidden() && (await help.textContent()).trim())
        assert.equal(await b.evaluate(el=>el.closest('label').title),await help.textContent())
      }
      await page.click('#about')
      assert.ok(await page.isVisible('#disclaimer') && await link.isVisible())
      assert.ok(await page.isVisible('#check-update'))
      await page.click('#about-close')
    }
    await page.evaluate(()=>{
      const $=s=>document.querySelector(s)
      const fit=selector=>{
        const bottom=$('.sheet').getBoundingClientRect().bottom-4
        for(const item of $(selector).querySelectorAll('button, p, label, strong')) {
          const r=item.getBoundingClientRect()
          if(r.width && (r.bottom>bottom || item.scrollWidth>item.clientWidth+2))
            throw Error('Overflow in '+selector+' '+item.textContent)
        }
      }
      fit('#settings')
      $('#story-link').click()
      fit('#story-page')
      $('#snack-tab').click()
      fit('#story-page')
      $('#desk-tab').click()
      fit('#story-page')
      $('#options').click()
      $('#system-link').click()
      fit('#system-page')
      $('#options').click()
      $('#options').click()
      $('#clock').click()
      fit('#clock-page')
      $('#pomodoro').click()
      fit('#clock-page')
      $('#options').click()
    })
    for(const tab of ['moves','faces']){
      await page.click('#'+tab)
      for(let i=0;i<await page.locator('#groups button').count();i++){
        await page.locator('#groups button').nth(i).click()
        const overflow=await page.locator('#cards button').evaluateAll(bs=>bs.filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.innerText))
        assert.deepEqual(overflow,[])
      }
    }
    await page.click('#playback')
    await page.click('#sequence')
    await page.click('#pause')
    assert.ok(await page.isVisible('#stop'))
    assert.ok(await page.locator('footer').evaluate(footer=>{
      const sheet=footer.closest('.sheet').getBoundingClientRect()
      return footer.getBoundingClientRect().bottom<=sheet.bottom &&
        [...footer.querySelectorAll('button,.transport,.now')].every(el=>el.scrollWidth<=el.clientWidth+1)
    }),code+' playback')
    await page.click('#stop')
    await page.click('#playback')
    await page.click('#options')
    console.log(code,title,'OK')
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
