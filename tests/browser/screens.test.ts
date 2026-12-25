import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import type {Page} from 'playwright-core';
import {at,example,fits,go,open,pick,picture,taxi} from './setup.ts';

const original=example('defined-detail').id as string;
const onScreen=(page:Page,selector:string)=>page.waitForFunction(s=>{const r=document.querySelector(s)!.getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=innerHeight;},selector);
const start=async(page:Page)=>{await page.click('#newProject');await page.fill('#newName','Harbour Bakery');await page.fill('#newProduct','Wedding cakes');await page.click('#newForm .primary');await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Harbour Bakery');return page.inputValue('#projectSelect');};

for(const width of [1440,390])describe(`one place for each job, ${width} wide`,{concurrency:2},()=>{
  test('the closing words are changed on the ideas page, and saving the voice direction leaves the export open',async()=>{
    const page=await open(width,`#${taxi}/voice`);await at(page,taxi,'voice');
    assert.equal(await page.locator('#closingCopy').count(),0);
    await page.fill('#closingDelivery','Warm and slow');assert.ok(await page.isVisible('.not-saved'));
    await page.click('#saveVoice');await page.waitForSelector('#voiceReason.saved');await onScreen(page,'#voiceReason');await fits(page);await picture(page,'voice-saved',width);
    await page.click('#editClose');await at(page,taxi,'creative');await page.waitForSelector('#close[open] #closeAction');await onScreen(page,'#closeAction');
    assert.ok(await page.isEnabled('#exportPromptPack'));
    await page.fill('#closeAction','Call us to book');await page.click('#saveCreativeClose');await page.waitForSelector('#closeAnswer.saved');
    assert.ok(await page.isEnabled('#exportPromptPack'));
    await go(page,taxi,'voice');assert.match(await page.innerText('.closing-words'),/Call us to book\./);
    await page.context().close();
  });

  test('a chosen voice says so on its own card, with no button that does nothing',async()=>{
    const page=await open(width);const id=await start(page);await go(page,id,'voice');
    assert.equal(await page.locator('.pronunciation').count(),0);assert.match(await page.innerText('.closing-words'),/Harbour Bakery|Not written yet/);
    await page.click('[data-voice=adam]');await page.waitForSelector('.voice-card.selected #voiceChosen.saved');await onScreen(page,'#voiceChosen');
    assert.equal(await page.locator('.voice-card.selected button').count(),0);
    await page.context().close();
  });

  test('pressing a shot shows the film, and a shot with no film is not a button',async()=>{
    const page=await open(width,`#${taxi}/edit`);await at(page,taxi,'edit');
    await page.locator('[data-seek]').last().click();await onScreen(page,'.study-player video');
    assert.equal(await page.locator('[id^=scriptPremise]').count(),0);
    await page.click('.brief-editor summary');await page.fill('#closeDuration','6.5');await page.click('#saveStory');await page.waitForSelector('#storyReason.saved');
    await page.reload();await at(page,taxi,'edit');assert.equal(await page.inputValue('#closeDuration'),'6.5');
    // An advert from before the ideas page still has its story here.
    await pick(page,original,'edit');await page.click('.brief-editor summary');await page.fill('#scriptPremise','A new story');await page.click('#saveStory');await page.waitForSelector('#storyReason.saved');
    await page.reload();await at(page,original,'edit');assert.equal(await page.inputValue('#scriptPremise'),'A new story');
    const id=await start(page);await go(page,id,'edit');
    assert.equal(await page.locator('.beat').count(),1);assert.equal(await page.locator('button.beat').count(),0);
    assert.doesNotMatch(await page.innerText('main'),/already paid for|Silence in the closing read/);await fits(page);
    await page.context().close();
  });

  test('the review page lists each thing once, in plain names',async()=>{
    const page=await open(width);const id=await start(page);
    assert.equal(await page.locator('.need',{hasText:/strongest/}).count(),1);assert.equal(await page.locator('.need',{hasText:/stronger than/}).count(),0);
    await go(page,id,'review');
    assert.deepEqual(await page.locator('#reviewStage option').allInnerTexts(),['Brief','Script','Voice recording','Pacing study','Spend','Finished films']);
    assert.equal(await page.locator('.gate .state',{hasText:'Not reviewed'}).count(),6);
    await page.click('#left>summary');const items=await page.locator('#left li').allInnerTexts();
    assert.equal(new Set(items).size,items.length);assert.ok(items.some(i=>/business brief/.test(i)));assert.ok(!items.some(i=>/: pending$/.test(i)));
    assert.equal(await page.locator('#left .tag').innerText(),String(items.length));
    await page.click('#reviewForm .primary');await page.waitForSelector('#reviewReason:not([hidden])');assert.match(await page.innerText('#reviewReason'),/Add your name/);
    await page.selectOption('#reviewStage','brief');await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote','Name the audience.');await page.click('#reviewForm .primary');
    await page.waitForSelector('#reviewReason.saved');assert.match(await page.innerText('.history article'),/Brief · Needs changes/);assert.equal(await page.locator('.gate .state.changes').innerText(),'Needs changes');
    await pick(page,taxi,'review');await page.click('#notes>summary');assert.match(await page.innerText('#notes'),/Your car's ready/);await fits(page);
    await page.context().close();
  });
});
