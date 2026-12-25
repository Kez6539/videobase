import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {copyFile,mkdir,mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {Page} from 'playwright-core';
import {broker,clips,idea,rows} from '../broker.ts';
import {canRender,vb} from '../tiny.ts';
import {loadProject,saveJson} from '../../src/io.ts';
import {at,fits,go,open,picture} from './setup.ts';

const readUrl='https://media.example/read.wav';
// Only the workbench and the command line are used here. Nothing edits the project file.
describe('a new business reaches both finished films',{skip:canRender?false:'needs FFmpeg and FFprobe'},()=>{
 let root:string,file:string;
 before(async()=>{root=await mkdtemp(path.join(tmpdir(),'videobase-broker-'));file=path.join(root,'project.json');await clips(root);});
 after(()=>rm(root,{recursive:true,force:true}));
 const ok=async(command:string,...args:string[])=>{const r=await vb(root,command,...args);assert.equal(r.code,0,command+' '+args.join(' ')+'\n'+r.stderr);return r.stdout;};
 const refused=async(why:RegExp,command:string,...args:string[])=>{const r=await vb(root,command,...args);assert.equal(r.code,1,r.stdout);assert.match(r.stderr,why);};
 const film=async(...args:string[])=>(JSON.parse(await ok('render',...args)) as {file:string}).file;
 const write=async(page:Page,words:Record<string,string>)=>{for(const [id,text] of Object.entries(words))await page.fill('#'+id,text);};
 const save=async(page:Page,button:string,answer:string)=>{await page.click(button);await page.waitForSelector(answer+'.saved');};
 const exported=async(page:Page)=>{const d=page.waitForEvent('download');await page.click('#exportTop');await copyFile(await (await d).path(),file);};
 const load=async(page:Page)=>{
  const chooser=page.waitForEvent('filechooser');await page.click('#importProject');await (await chooser).setFiles(file);
  await page.click('#importReplace');await page.waitForFunction(()=>/replaced with the file/.test(document.querySelector('#messages')!.textContent!));
 };
 const choose=async(page:Page,id:string,source:string)=>{const chooser=page.waitForEvent('filechooser');await page.click(`[data-choose=${id}]`);await (await chooser).setFiles(source);await page.waitForSelector(`#film-${id}.checked`);};
 const play=(page:Page,media:string)=>page.evaluate(async s=>{const m=document.querySelector(s) as HTMLMediaElement;await m.play();await new Promise(r=>{m.onended=r;});},media);
 const approve=async(page:Page,stage:string)=>{
  await page.selectOption('#reviewStage',stage);await page.selectOption('#reviewDecision','approved');await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote','Made-up test only.');
  await page.click('#reviewForm .primary');await page.waitForSelector('#reviewReason:not([hidden])');assert.match(await page.innerText('#reviewReason'),/Decision saved/,stage);
 };
 const receipt=async(page:Page)=>{const d=page.waitForEvent('download');await page.click('#downloadReviews');await copyFile(await (await d).path(),path.join(root,'receipt.json'));await ok('import-review','receipt.json');};

 test('from New business to a released Reels and Feed pair',async()=>{
  const page=await open(1440);await page.context().route(readUrl,async r=>r.fulfill({contentType:'audio/wav',body:await readFile(path.join(root,'read.wav'))}));
  await page.click('#newProject');await write(page,{newName:'Signal Yard',newProduct:'Business mobiles'});await page.click('#newForm .primary');await page.waitForSelector('#idea-idea-5',{state:'attached'});
  const id=await page.inputValue('#projectSelect');
  await go(page,id,'edit');assert.equal(await page.locator('.beat').count(),4);await go(page,id,'creative');
  await write(page,{briefAudience:'Office managers with ten phones',briefProblem:'Nobody knows who has which phone',audienceRecognition:'A drawer of old phones nobody will own up to',briefPromise:'One bill for every business phone',briefAction:'Ask for a quote',brandHeadline:'One bill. Every phone.',brandCta:'Ask for a quote',brandDestination:'signalyard.example','briefClaim-0':'Signal Yard puts every phone on one bill.','briefSource-0':'https://signalyard.example/billing'});
  await save(page,'#saveBrief','#briefReason');await save(page,'[data-develop=idea-1]','#ideaAnswer');
  if(!await page.isVisible('#title-idea-1'))await page.click('#writing-idea-1>summary');
  await write(page,{...Object.fromEntries(Object.entries(idea).map(([k,v])=>[k+'-idea-1',v])),'dialogue-idea-1':rows.map(r=>r.speaker+': '+r.text).join('\n')});await save(page,'[data-save-concept=idea-1]','#saved-idea-1');
  await page.fill('#selectionReason-idea-1','Every office has the drawer');await page.click('#saveSelectionReason');await page.waitForFunction(()=>document.querySelector('#ideaAnswer')?.textContent?.includes('reason saved'));
  await page.click('#film>summary');await write(page,{creativeContinuity:'The same grey desk','coverage-process':'Phones sorted and labelled','coverage-result':'One page on a clear desk'});await save(page,'#saveCoverage','#filmAnswer');
  await page.click('#close>summary');await page.fill('#closeAction','Ask for a quote');await save(page,'#saveCreativeClose','#closeAnswer');
  await go(page,id,'edit');
  assert.deepEqual(await page.locator('.beat strong').allTextContents(),['The scene','Service in progress','Finished result','Closing card']);assert.equal(await page.getByText('No footage yet.',{exact:true}).count(),3);
  for(const width of [1440,390]){await page.setViewportSize({width,height:900});await fits(page);await page.locator('.timeline').scrollIntoViewIfNeeded();await picture(page,'shot-list',width);}
  await page.setViewportSize({width:1440,height:900});await exported(page);

  await Promise.all(['reels','feed'].map(async profile=>{
   const desk=path.join(root,profile);await mkdir(desk);await copyFile(file,path.join(desk,'project.json'));
   const drawn=await vb(desk,'render',profile,'draft');assert.equal(drawn.code,0,drawn.stderr);
   if(process.env['FILMS'])await copyFile((JSON.parse(drawn.stdout) as {file:string}).file,path.join(process.env['FILMS'],`draft-${profile}.mp4`));
  }));
  await refused(/No footage yet for: The scene.*Service in progress.*Finished result/,'render','reels','candidate');
  for(const shot of ['scene','process'])await ok('attach-shot',shot,shot+'.mp4');
  await refused(/No footage yet for: Finished result \(result\)/,'render','reels','candidate');
  assert.match(await ok('attach-shot','result','result.mp4'),/Every shot has footage/);await ok('attach-voice','read.wav',readUrl);
  await refused(/requires current brief approval/,'render','reels','candidate');
  const draft=await film('feed','draft');

  await load(page);await go(page,id,'voice');await play(page,'audio[data-evidence="Business-specific voice recording"]');
  await go(page,id,'edit');assert.equal(await page.getByText('No footage yet.',{exact:true}).count(),0);await choose(page,'pacing',draft);await play(page,'.study-player video');
  await go(page,id,'review');for(const stage of ['brief','script','voice','animatic'])await approve(page,stage);await receipt(page);

  const reels=await film('reels','candidate'),feed=await film('feed','candidate');
  if(process.env['FILMS'])for(const [name,f] of [['reels',reels],['feed',feed]] as const)await copyFile(f,path.join(process.env['FILMS'],`finished-${name}.mp4`));
  await load(page);await go(page,id,'review');await choose(page,'reels',reels);await choose(page,'feed',feed);
  for(const name of ['reels','feed'])await play(page,`video[data-evidence="Final candidate: ${name}"]`);
  await approve(page,'final');await receipt(page);
  const released=(await ok('release')).trim();assert.deepEqual((await readdir(released)).sort(),[`${id}-feed.mp4`,`${id}-reels.mp4`,'release.json'].sort());

  assert.equal((await loadProject(file)).policy.maxCredits,0);await page.context().close();
 });

 for(const width of [1440,390])test(`a line changed after filming stops the finished film (${width})`,async()=>{
  const desk=await mkdtemp(path.join(root,'changed-')),own=path.join(desk,'project.json'),p=broker();await saveJson(own,p);
  for(const shot of ['scene','process','result']){const r=await vb(desk,'attach-shot',shot,path.join(root,shot+'.mp4'));assert.equal(r.code,0,r.stderr);}
  const page=await open(width),chooser=page.waitForEvent('filechooser');await page.click('#importProject');await (await chooser).setFiles(own);await at(page,p.id,'creative');
  await page.click('#writing-idea-1>summary');await page.fill('#dialogue-idea-1','Ann: Whose are these?\nBob: That one still rings.');await save(page,'[data-save-concept=idea-1]','#saved-idea-1');
  await go(page,p.id,'review');await page.click('#notes>summary');assert.match(await page.innerText('#notes'),/Not filmed for these exact character lines: The scene/);await fits(page);await page.locator('#notes').scrollIntoViewIfNeeded();await picture(page,'changed-line',width);
  const d=page.waitForEvent('download');await page.click('#exportTop');await copyFile(await (await d).path(),own);
  for(const [why,...args] of [[/Not filmed for these exact character lines/,'render','reels','candidate'],[/filmed for earlier lines/,'attach-shot','scene',path.join(root,'scene.mp4')]] as const){const [command,...rest]=args,r=await vb(desk,command,...rest);assert.equal(r.code,1);assert.match(r.stderr,why);}
  await page.context().close();
 });
});
