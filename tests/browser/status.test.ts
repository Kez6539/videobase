import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {Page} from 'playwright-core';
import {at,example,fits,go,open,other,pick,picture,steps,taxi} from './setup.ts';

const rejected='defined-detail-colour-visual',why=/Rejected by Keiron: no talking and no comedy/;
const load=async(page:Page,project:Record<string,unknown>)=>{
  const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
  await (await chooser).setFiles({name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  await at(page,project['id'] as string,'creative');
};
const directions=async(page:Page)=>{const file=page.waitForEvent('download');await page.click('#exportPromptPack');return JSON.parse(readFileSync(await (await file).path(),'utf8'));};

describe('status and filming directions',{concurrency:2},()=>{for(const width of [1440,390])test(`${width} wide`,async()=>{
  const page=await open(width,'',{hasTouch:width<800});await at(page,taxi,'creative');
  const status=()=>page.locator('header .pill');
  assert.equal(await status().innerText(),'In review');assert.ok(await status().isVisible());assert.equal(await page.locator('.status-reason').count(),0);
  assert.match((await directions(page)).scene,/One continuous medium shot/);

  await pick(page,rejected,'creative');
  assert.equal(await status().innerText(),'Rejected');assert.match(await page.innerText('.status-reason'),why);
  assert.ok(await page.isDisabled('#exportPromptPack'));assert.equal(await page.locator('#directions').count(),0);
  assert.match(await page.innerText('.export'),/rejected films are on Review & credits/);assert.doesNotMatch(await page.innerText('.export'),/to finish/);
  assert.match(await page.innerText('.concept-card.chosen .need'),/acted comedy exchange/);
  assert.equal((await page.innerText('body')).match(/Rejected by Keiron/g)!.length,1,'the reason is repeated');
  await page.evaluate(()=>scrollTo(0,0));await picture(page,'rejected',width);await page.locator('.export').scrollIntoViewIfNeeded();await picture(page,'rejected-export',width);
  await page.reload();await at(page,rejected,'creative');assert.equal(await status().innerText(),'Rejected');
  for(const step of steps.slice(1)){await go(page,rejected,step);assert.equal(await status().innerText(),'Rejected');assert.match(await page.innerText('.status-reason'),why);await fits(page);if(step==='edit')await picture(page,'rejected-edit',width);}
  assert.equal((await page.innerText('.findings')).includes('Rejected by Keiron'),false,'the reason is repeated');
  const films=page.locator('main .film-card');assert.equal(await films.count(),2);
  for(const film of await films.all()){assert.match(await film.innerText(),/rejected cut/i);const v=film.locator('video');await v.scrollIntoViewIfNeeded();assert.ok(await v.isVisible());assert.match((await v.getAttribute('src'))!,/colour-visual-(reels|feed)\.mp4$/);}
  await picture(page,'rejected-films',width);
  await page.goBack();await at(page,rejected,'edit');

  await pick(page,other,'edit');assert.equal(await status().innerText(),'In development');assert.equal(await page.locator('.status-reason').count(),0);
  await go(page,other,'creative');
  const caption=example(rejected);caption.id='caption-led-x1';caption.name='Caption led';caption.status='development';caption.brief.format='caption-led';
  await load(page,caption);assert.equal(await status().innerText(),'In development');assert.match((await directions(page)).scene,/Caption-led opening still/);
  const approved=example(taxi);approved.id='approved-x1';approved.name='Approved in the file';approved.status='approved';
  await load(page,approved);assert.equal(await status().innerText(),'Approval not current');assert.match(await page.innerText('.status-reason'),/no current final approval/);await picture(page,'approval',width);
  const unmarked=example(taxi);unmarked.id='unmarked-x1';unmarked.name='Turned down in other words';unmarked.status='rejected';unmarked.preview.animaticNote='Keiron turned this down: the voice is too fast';
  await load(page,unmarked);assert.match(await page.innerText('.status-reason'),/no reason is marked in its file/);
  await go(page,unmarked.id,'edit');assert.match(await page.innerText('main .section-heading'),/the voice is too fast/);await picture(page,'unmarked-edit',width);
  // The file of the rejected cut from before it was turned down, brought back in.
  const earlier=example(rejected);earlier.status='development';delete earlier.brief.format;earlier.preview.animaticNote='Caption-led visual alternative.';
  for(const choice of ['#importBoth','#importReplace']){
    const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
    await (await chooser).setFiles({name:'earlier.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(earlier))});
    await page.click(choice);await page.waitForFunction(()=>document.querySelector('h1')?.textContent?.includes('rejected silent'));
    await page.click('[data-tab=creative]');await page.waitForSelector('#exportPromptPack');
    assert.equal(await status().innerText(),'Rejected',choice);assert.match(await page.innerText('.status-reason'),why);assert.ok(await page.isDisabled('#exportPromptPack'));
  }
  await page.click('#newProject');await page.fill('#newName','Signal Yard');await page.fill('#newProduct','Business mobiles');await page.click('#newForm .primary');
  await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='Signal Yard');assert.equal(await status().innerText(),'In development');
  await page.context().close();
});});
