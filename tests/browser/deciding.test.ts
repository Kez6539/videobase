import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {Page} from 'playwright-core';
import type {Project,Review} from '../../src/project.ts';
import {loadProject,saveJson} from '../../src/io.ts';
import {canRender,tinyAdvert,vb} from '../tiny.ts';
import {at,fits,go,open,picture} from './setup.ts';

const readUrl='https://media.example/read.wav',covers='#covers';
describe('each stage is watched and decided on the review page',{skip:canRender?false:'needs FFmpeg and FFprobe'},()=>{
 let root:string,project:Project,draft:string,reels:string,feed:string;
 before(async()=>{
  root=await mkdtemp(path.join(tmpdir(),'videobase-deciding-'));const file=path.join(root,'project.json');await tinyAdvert(root);
  const p=await loadProject(file);p.voice.recordingUrl=readUrl;p.voice.requireExactSelectedVoice=false;p.preview.animaticUrl='';delete p.preview.animaticInputHash;p.reviews=[];await saveJson(file,p);
  const render=async(...args:string[])=>{const r=await vb(root,'render',...args);assert.equal(r.code,0,r.stderr);return (JSON.parse(r.stdout) as {file:string}).file;};
  draft=await render('reels','draft');reels=await render('reels','candidate');feed=await render('feed','candidate');project=await loadProject(file);
 });
 after(()=>rm(root,{recursive:true,force:true}));

 async function start(width:number,opened=project):Promise<Page>{
  const page=await open(width,'',{hasTouch:width<800}),read=await readFile(path.join(root,'voice.wav'));
  await page.context().route(readUrl,r=>r.fulfill({contentType:'audio/wav',body:read}));
  const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
  await (await chooser).setFiles({name:'advert.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(opened))});
  await at(page,opened.id,'creative');return page;
 }
 const stage=(page:Page)=>page.inputValue('#reviewStage');
 const pickStage=async(page:Page,to:string)=>{await page.selectOption('#reviewStage',to);await page.waitForSelector(`${covers}[data-stage=${to}]`);};
 const players=(page:Page)=>page.$$eval('main video,main audio',all=>all.map(m=>m.getAttribute('data-evidence')));
 const choose=async(page:Page,id:string,source:string)=>{const chooser=page.waitForEvent('filechooser');await page.click(`[data-choose=${id}]`);await (await chooser).setFiles(source);await page.waitForSelector(`#film-${id}.checked`);};
 const play=(page:Page,media:string)=>page.evaluate(async s=>{const m=document.querySelector(s) as HTMLMediaElement;m.currentTime=0;await m.play();await new Promise(r=>{m.onended=r;});},media);
 async function approve(page:Page):Promise<string>{
  await page.selectOption('#reviewDecision','approved');await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote','Test fixture only.');
  await page.click('#reviewForm .primary');await page.waitForSelector('#reviewReason:not([hidden])');return page.innerText('#reviewReason');
 }
 const above=(page:Page)=>page.$$eval('#reviewStage,#covers,#reviewForm',all=>{const [picker,shown,form]=all.map(x=>x.getBoundingClientRect());return picker!.bottom<=shown!.top&&shown!.bottom<=form!.top;});

 for(const width of [1440,390])test(`every stage, without leaving the page (${width})`,async()=>{
  const page=await start(width);await go(page,project.id,'review');
  let left=0;page.on('framenavigated',()=>{if(!page.url().includes('/review'))left++;});
  const expect=async(words:RegExp,shown:string[])=>{assert.match(await page.innerText(covers),words);assert.deepEqual(await players(page),shown);assert.ok(await above(page),'what is decided is not directly above the form');await fits(page);};

  assert.equal(await stage(page),'brief');await expect(new RegExp(project.brief.audience.slice(0,20)),[]);await picture(page,'deciding-brief',width);
  assert.match(await approve(page),/Decision saved/);assert.equal(await stage(page),'brief');
  await pickStage(page,'script');await expect(new RegExp(project.script.closingCopy.slice(0,20)),[]);assert.match(await approve(page),/Decision saved/);

  await pickStage(page,'voice');await expect(/TEL-fuhd[^]*This is not a listening approval/,['Business-specific voice recording']);
  assert.match(await approve(page),/Listen to the business recording above first.*heard 0 of/);await picture(page,'deciding-voice',width);
  // Under a second long, so a stutter on a busy machine is enough to be refused. Play it again, as a person would.
  for(let i=0;i<5&&(!i||await page.isVisible('#reviewNeeds'));i++){await play(page,covers+' audio');await page.waitForTimeout(300);}
  assert.ok(await page.isHidden('#reviewNeeds'),'listening was not counted');assert.match(await approve(page),/Decision saved/);

  await pickStage(page,'animatic');await expect(/Choose the Reels draft/,[]);assert.match(await approve(page),/Choose the Reels draft above first/);
  await choose(page,'pacing',draft);assert.equal(await stage(page),'animatic');assert.equal(await page.inputValue('#reviewNote'),'Test fixture only.');
  await expect(/^Checked/,['Pacing study']);assert.match(await approve(page),/Watch the film above first.*watched 0 of/);await page.evaluate(()=>document.querySelector('#covers')!.scrollIntoView());await picture(page,'deciding-draft',width);
  await play(page,covers+' video');assert.match(await approve(page),/Decision saved/);

  await pickStage(page,'spend');await expect(/no priced generation request/,[]);assert.match(await approve(page),/no priced generation request/);
  await pickStage(page,'final');await expect(/Choose the Reels film[^]*Choose the Feed film/,[]);assert.match(await approve(page),/Choose the Reels film and the Feed film above first/);
  await choose(page,'reels',reels);await choose(page,'feed',feed);await expect(/Reels film[^]*Feed film/,['Final candidate: reels','Final candidate: feed']);
  await play(page,`${covers} video[data-evidence$=reels]`);assert.match(await approve(page),/Watch the finished film above first.*feed 0 of/);await page.evaluate(()=>document.querySelector('#covers')!.scrollIntoView());await picture(page,'deciding-films',width);
  await play(page,`${covers} video[data-evidence$=feed]`);assert.match(await approve(page),/Decision saved/);
  assert.equal(left,0,'a stage needed another page');
  const file=page.waitForEvent('download');await page.click('#downloadReviews');
  const {reviews}=JSON.parse(await readFile(await (await file).path(),'utf8')) as {reviews:Review[]};
  assert.deepEqual(reviews.map(r=>[r.stage,r.decision,r.evidence.length]),[['brief','approved',1],['script','approved',1],['voice','approved',2],['animatic','approved',2],['final','approved',3]]);
  await page.context().close();
 });

 for(const width of [1440,390])test(`the stage on show survives Back, refresh and a copied link, and a visit starts on the next one to decide (${width})`,async()=>{
  const page=await start(width);await go(page,project.id,'review');
  await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote','Name the audience.');await page.click('#reviewForm .primary');await page.waitForSelector('#reviewReason.saved');
  await go(page,project.id,'edit');await go(page,project.id,'review');assert.equal(await stage(page),'script','a stage already decided was offered first');

  await pickStage(page,'voice');assert.ok(await page.isHidden('.not-saved'),'looking at a stage is not unsaved work');
  await page.reload();await at(page,project.id,'review');assert.equal(await stage(page),'voice');assert.deepEqual(await players(page),['Business-specific voice recording']);
  const copied=await page.context().newPage();await copied.goto(page.url());await at(copied,project.id,'review');assert.equal(await stage(copied),'voice');await copied.close();
  await page.goBack();await at(page,project.id,'edit');await page.goForward();await at(page,project.id,'review');assert.equal(await stage(page),'voice');

  // Words written about one stage never turn up under another.
  await page.fill('#reviewNote','The read is too fast');await go(page,project.id,'edit');await go(page,project.id,'review');
  assert.equal(await stage(page),'voice');assert.equal(await page.inputValue('#reviewNote'),'The read is too fast');
  await go(page,project.id,'review');assert.equal(await stage(page),'voice','pressing the step already open moved to another stage');
  // Leave, come back and choose before the page has finished drawing.
  await page.evaluate(()=>{const s=document.querySelector('#reviewStage') as HTMLSelectElement;(document.querySelector('[data-tab=review]') as HTMLElement).click();s.value='animatic';s.dispatchEvent(new Event('change'));});
  await page.waitForSelector('#covers[data-stage=animatic]');await page.waitForTimeout(500);
  assert.deepEqual([await stage(page),await page.getAttribute(covers,'data-stage'),page.url().split('/').at(-1)],['animatic','animatic','animatic']);await pickStage(page,'voice');
  page.once('dialog',d=>void d.accept());await page.click('.not-saved button');await go(page,project.id,'edit');await go(page,project.id,'review');assert.equal(await stage(page),'script');

  await page.evaluate(()=>{location.hash=location.hash.replace(/review.*/,'review/nonsense');});await page.waitForFunction(()=>location.hash.endsWith('/review/script'));
  await page.goBack();await at(page,project.id,'review');await page.context().close();
 });

 for(const width of [1440,390])test(`the answer about one stage is never left on another (${width})`,async()=>{
  const page=await start(width);await go(page,project.id,'review');assert.match(await approve(page),/Decision saved/);
  await pickStage(page,'final');assert.ok(await page.isHidden('#reviewReason'),'the last stage\'s saved answer is still on show');
  await page.click('#reviewForm .primary');await page.waitForSelector('#reviewReason:not([hidden]):not(.saved)');assert.match(await page.innerText('#reviewReason'),/Add your name/);
  assert.match(await approve(page),/Choose the Reels film and the Feed film/);await page.selectOption('#reviewDecision','changes');
  assert.ok(await page.isHidden('#reviewReason'),'a refused approval is still on show for a different decision');await page.context().close();
 });

 test('Back and a link to another stage keep unsaved words with the stage they were written about',async()=>{
  const page=await start(390);await go(page,project.id,'review');assert.equal(await stage(page),'brief');
  await go(page,project.id,'edit');await go(page,project.id,'review');await pickStage(page,'voice');
  await page.selectOption('#reviewDecision','approved');await page.fill('#reviewNote','The read is right');
  const together=async()=>{await at(page,project.id,'review');await page.waitForTimeout(500);assert.deepEqual([await stage(page),await page.getAttribute(covers,'data-stage'),page.url().split('/').at(-1),await page.inputValue('#reviewNote')],['voice','voice','voice','The read is right']);};
  await page.goBack();await at(page,project.id,'edit');await page.goBack();await together();
  await page.evaluate(()=>{location.hash=location.hash.replace(/review.*/,'review/script');});await together();
  await page.context().close();
 });

 test('a recording that finished playing before it was chosen again still counts, and leaving a stage stops its player',async()=>{
  const page=await start(390);await go(page,project.id,'review');await pickStage(page,'voice');for(let i=0;i<3;i++)await play(page,covers+' audio');
  await pickStage(page,'brief');await pickStage(page,'voice');assert.match(await approve(page),/Decision saved/);
  const playing=await page.evaluateHandle(async()=>{const m=document.querySelector('#covers audio') as HTMLAudioElement;m.loop=true;m.currentTime=0;await m.play();return m;});
  await pickStage(page,'brief');assert.equal(await playing.evaluate(m=>m.paused),true);await page.context().close();
 });

 test('an updated file brought in opens on the next stage to decide, not the one last on show',async()=>{
  const page=await start(390);await go(page,project.id,'review');await pickStage(page,'animatic');
  const updated=structuredClone(project);updated.brief.audience='People with a different car';
  const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
  await (await chooser).setFiles({name:'advert.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(updated))});
  await page.click('#importReplace');await page.waitForSelector('#covers[data-stage=brief]');assert.match(await page.innerText(covers),/People with a different car/);
  await page.context().close();
 });

 test('a rejected advert opens on its rejected films, and nothing else changes',async()=>{
  const rejected=structuredClone(project);rejected.status='rejected';
  const page=await start(390,rejected);await go(page,project.id,'review');assert.equal(await stage(page),'final');
  assert.match(await page.innerText(covers),/Rejected cut, reels[^]*Rejected cut, feed/);assert.equal(await page.inputValue('#reviewDecision'),'changes');
  assert.match(await approve(page),/Choose the Reels film and the Feed film above first/);await page.context().close();
 });
});
