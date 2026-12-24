import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import type {Page} from 'playwright-core';
import {projectSchema,reviewStatus} from '../../src/project.ts';
import {at,go,open,picture,taxi} from './setup.ts';

const download=async(page:Page,button:string,to:string)=>{const file=page.waitForEvent('download');await page.click(button);await (await file).saveAs(to);};
const decide=async(page:Page,decision:string,note:string,count:number)=>{
  await page.selectOption('#reviewStage','script');await page.selectOption('#reviewDecision',decision);
  await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote',note);await page.click('#reviewForm .primary');
  await page.waitForFunction(n=>document.querySelectorAll('.history article').length===n,count);
};

for(const width of [1440,390])test(`a corrected decision reaches the project once, however often its receipt is imported (${width})`,async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'videobase-round-trip-')),page=await open(width);
  try{
    const file=path.join(dir,'project.json'),receipt=path.join(dir,'reviews.json');
    const read=async()=>projectSchema.parse(JSON.parse(await readFile(file,'utf8')));
    const send=()=>promisify(execFile)(process.execPath,['--import','tsx','src/cli.ts','import-review',file,receipt]);
    await at(page,taxi,'creative');await go(page,taxi,'review');
    await decide(page,'changes','The ending is too long.',1);
    await go(page,taxi,'voice');await page.fill('#closingCopy','A shorter ending for the test.');await page.click('#saveVoice');
    await page.waitForFunction(()=>document.body.innerText.includes('Direction saved.'));
    await go(page,taxi,'review');
    await download(page,'#downloadProject',file);
    await decide(page,'approved','The shorter ending works.',2);await picture(page,'receipt-history',width);
    await download(page,'#downloadReviews',receipt);

    const revised=await read();assert.equal(revised.reviews.length,1);
    await send();const {stdout}=await send();assert.match(stdout,/Nothing new to import/);
    const after=await read();assert.deepEqual(after.reviews.map(r=>r.decision),['changes','approved']);assert.equal(await reviewStatus(after,'script'),'approved');

    // The same revision made in the repository, where the first decision never arrived.
    await writeFile(file,JSON.stringify({...revised,reviews:[]}));
    assert.match((await send()).stdout,/Imported 1 review decision\b[^]*Skipped 1[^]*script, changes/);await send();
    assert.deepEqual((await read()).reviews.map(r=>r.note),['The shorter ending works.']);
  }finally{await page.context().close();await rm(dir,{recursive:true,force:true});}
});
