import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {open,pick,taxi} from './setup.ts';

describe('two tabs on one advert',()=>{
  for(const width of [1440,390])it(`${width} wide: a tab shows the other tab's save, and keeps words being typed`,async()=>{
    const one=await open(width,`#${taxi}/voice`),two=await one.context().newPage();
    await two.goto(one.url());await two.waitForSelector('#closingDelivery');
    const save=async(page:typeof one,words:string)=>{await page.fill('#closingDelivery',words);await page.click('#saveVoice');await page.waitForSelector('#voiceReason.saved');};
    const shows=(page:typeof one,words:string)=>page.waitForFunction(w=>(document.querySelector('#closingDelivery') as HTMLTextAreaElement|null)?.value===w,words);
    const adverts=(page:typeof one)=>page.$$eval('#projectSelect option',all=>all.length);
    const before=await adverts(one);
    await save(one,'First tab');await shows(two,'First tab');
    await save(two,'Second tab');await shows(one,'Second tab');
    await save(one,'First tab again');await shows(two,'First tab again');
    assert.equal(await adverts(two),before);
    await two.fill('#closingDelivery','Half typed');await save(one,'Saved meanwhile');
    await two.waitForTimeout(500);assert.equal(await two.inputValue('#closingDelivery'),'Half typed');
    await two.click('#saveVoice');await two.waitForSelector('#voiceReason.saved');
    assert.match((await two.textContent('#voiceReason'))!,/kept as/);assert.equal(await adverts(two),before+1);
    await pick(two,taxi,'voice');await one.context().close();
  });
});
