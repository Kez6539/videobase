import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {Page} from 'playwright-core';
import {stageHash,type Project,type Review} from '../../src/project.ts';
import {fileDigest,loadProject,saveJson} from '../../src/io.ts';
import {canRender,tinyAdvert,vb} from '../tiny.ts';
import {at,fits,go,open,picture} from './setup.ts';

const address='https://media.example/old.mp4',study='.study-player video',film=(profile:string)=>`video[data-evidence="Final candidate: ${profile}"]`;
describe('the film approved is the film that was rendered',{skip:canRender?false:'needs FFmpeg and FFprobe'},()=>{
 let root:string,file:string,project:Project,old:string,draft:string,reels:string,feed:string,changed:string;
 before(async()=>{
  root=await mkdtemp(path.join(tmpdir(),'videobase-films-'));file=path.join(root,'project.json');
  await tinyAdvert(root);
  const render=async(...args:string[])=>{const r=await vb(root,'render',...args);assert.equal(r.code,0,r.stderr);return (JSON.parse(r.stdout) as {file:string}).file;};
  old=await render('reels','draft');
  const p=await loadProject(file);
  p.preview.animaticUrl=address;p.preview.animaticInputHash=await stageHash(p,'animatic');
  p.preview.candidates=[{profile:'reels',url:address,sha256:fileDigest(await readFile(old))},{profile:'feed',url:address,sha256:'c'.repeat(64)}];
  p.brand.headline='A different close';await saveJson(file,p);
  draft=await render('reels','draft');reels=await render('reels','candidate');feed=await render('feed','candidate');
  project=await loadProject(file);
  const bytes=await readFile(reels);bytes[bytes.length-1]!^=1;changed=path.join(root,'changed.mp4');await writeFile(changed,bytes);
 });
 after(()=>rm(root,{recursive:true,force:true}));

 async function start(width:number,opened=project):Promise<{page:Page;sent:string[]}>{
  const page=await open(width),sent:string[]=[],clip=await readFile(old);
  page.on('request',r=>{if(r.method()!=='GET'||r.postData())sent.push(r.method()+' '+r.url());});
  await page.context().route(address,r=>r.fulfill({contentType:'video/mp4',body:clip}));
  const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
  await (await chooser).setFiles({name:'advert.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(opened))});
  await at(page,project.id,'creative');return {page,sent};
 }
 const finals=async(page:Page)=>{await go(page,project.id,'review');await page.selectOption('#reviewStage','final');await page.waitForSelector('#covers[data-stage=final]');};
 const choose=async(page:Page,id:string,source:string)=>{const chooser=page.waitForEvent('filechooser');await page.click(`[data-choose=${id}]`);await (await chooser).setFiles(source);};
 const refused=async(page:Page,id:string,source:string,why:RegExp)=>{await page.evaluate(i=>{document.querySelector('#filmReason-'+i)!.textContent='';},id);await choose(page,id,source);await page.waitForFunction(([i,s])=>new RegExp(s!).test(document.querySelector('#filmReason-'+i+':not([hidden])')?.textContent??''),[id,why.source] as const);};
 const accepted=async(page:Page,id:string,source:string)=>{await choose(page,id,source);await page.waitForSelector(`#film-${id}.checked`);};
 const note=(page:Page,id:string)=>page.innerText('#film-'+id);
 const watch=(page:Page,video:string)=>page.evaluate(async s=>{const m=document.querySelector(s) as HTMLVideoElement;m.currentTime=0;await m.play();await new Promise(r=>{m.onended=r;});},video);
 const playing=async(page:Page,video:string)=>fileDigest(Buffer.from(await page.evaluate(async s=>[...new Uint8Array(await (await fetch((document.querySelector(s) as HTMLVideoElement).src)).arrayBuffer())],video)));
 async function approve(page:Page,stage:string):Promise<string>{
  await go(page,project.id,'review');await page.selectOption('#reviewStage',stage);await page.selectOption('#reviewDecision','approved');
  await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote','Test fixture only.');await page.click('#reviewForm .primary');
  await page.waitForSelector('#reviewReason:not([hidden])');return page.innerText('#reviewReason');
 }
 async function receipt(page:Page):Promise<{reviews:Review[]}>{const file=page.waitForEvent('download');await page.click('#downloadReviews');return JSON.parse(await readFile(await (await file).path(),'utf8'));}

 for(const width of [1440,390])test(`an old link is never approved as the new edit, and the checked draft is (${width})`,async()=>{
  const {page,sent}=await start(width);await go(page,project.id,'edit');
  assert.match(await note(page,'pacing'),/linked film is an older one.*Choose the Reels draft/);
  await fits(page);await picture(page,'films-old-link',width);
  assert.equal(await page.getAttribute(study,'src'),address);await watch(page,study);
  assert.match(await approve(page,'animatic'),/Choose the Reels draft/);
  await go(page,project.id,'edit');await refused(page,'pacing',old,/not the Reels draft on record/);
  assert.equal(await page.getAttribute(study,'src'),address);
  await accepted(page,'pacing',draft);assert.match(await note(page,'pacing'),/^Checked/);assert.equal(await page.locator('[data-choose]').count(),0);
  assert.equal(await playing(page,study),fileDigest(await readFile(draft)));await picture(page,'films-checked-draft',width);
  assert.match(await approve(page,'animatic'),/watched 0 of/);
  await go(page,project.id,'edit');await watch(page,study);assert.match(await approve(page,'animatic'),/Decision saved/);
  const [review]=(await receipt(page)).reviews;
  assert.equal(review!.inputHash,await stageHash(project,'animatic'));assert.match(review!.evidence[1]!,new RegExp(`^Pacing study: [\\d.]+ seconds played, file fingerprint ${fileDigest(await readFile(draft))}$`));
  await page.reload();await go(page,project.id,'edit');assert.match(await note(page,'pacing'),/older one/);
  await accepted(page,'pacing',draft);
  await page.click('.brief-editor summary');await page.fill('#closeDuration','5');await page.click('#saveStory');await page.waitForSelector('#storyReason.saved');
  assert.match(await note(page,'pacing'),/from an earlier edit/);assert.match(await approve(page,'animatic'),/earlier edit/);
  assert.deepEqual(sent,[]);await page.context().close();
 });

 for(const width of [1440,390])test(`a swapped or changed film is refused, and the right pair is approved and released (${width})`,async()=>{
  const {page,sent}=await start(width);await finals(page);
  for(const id of ['reels','feed'])assert.match(await note(page,id),/linked film is not the (Reels|Feed) film last rendered/);
  await page.fill('#reviewNote','Words not saved yet');
  await refused(page,'reels',feed,/That is the Feed film. Choose the Reels film here/);await refused(page,'feed',reels,/That is the Reels film/);await refused(page,'reels',changed,/not the Reels film on record/);
  await picture(page,'films-choose-pair',width);await fits(page);
  assert.match(await approve(page,'final'),/Choose the Reels film and the Feed film above/);
  await page.fill('#reviewNote','Words not saved yet');await accepted(page,'reels',reels);assert.equal(await page.inputValue('#reviewNote'),'Words not saved yet');
  assert.match(await approve(page,'final'),/Choose the Feed film above/);
  await accepted(page,'feed',feed);await picture(page,'films-checked-pair',width);
  for(const [id,source] of [['reels',reels],['feed',feed]] as const)assert.equal(await playing(page,film(id)),fileDigest(await readFile(source)));
  await watch(page,film('reels'));assert.match(await approve(page,'final'),/feed 0 of/);
  await watch(page,film('feed'));assert.match(await approve(page,'final'),/Decision saved/);
  const saved=await receipt(page),review=saved.reviews[0]!;
  assert.equal(review.inputHash,await stageHash(project,'final'));
  assert.deepEqual(review.evidence.slice(1).map(x=>x.split(' ').at(-1)),[fileDigest(await readFile(reels)),fileDigest(await readFile(feed))]);
  await saveJson(file,project);await saveJson(path.join(root,'receipt.json'),saved);
  const added=await vb(root,'import-review','receipt.json');assert.equal(added.code,0,added.stderr);
  const released=await vb(root,'release');assert.equal(released.code,0,released.stderr);const dir=released.stdout.trim();
  assert.deepEqual((await readdir(dir)).sort(),['release.json','tiny-feed.mp4','tiny-reels.mp4']);
  assert.deepEqual(await readFile(path.join(dir,'tiny-reels.mp4')),await readFile(reels));assert.deepEqual(await readFile(path.join(dir,'tiny-feed.mp4')),await readFile(feed));
  assert.deepEqual(sent,[]);await page.context().close();
 });

 test('a project made by an earlier version keeps its link, and says it cannot be confirmed',async()=>{
  const earlier=structuredClone(project);delete earlier.preview.animaticFile;earlier.preview.animaticInputHash=await stageHash(earlier,'animatic');
  for(const a of earlier.delivery!.artifacts)delete a.inputHash;for(const c of earlier.preview.candidates!)c.sha256=earlier.delivery!.artifacts.find(a=>a.profile===c.profile)!.sha256;
  const {page}=await start(390,earlier);await go(page,project.id,'edit');
  assert.match(await note(page,'pacing'),/cannot be confirmed as the current edit. Render it again/);await watch(page,study);
  assert.match(await approve(page,'animatic'),/cannot be confirmed/);await finals(page);
  for(const id of ['reels','feed'])assert.match(await note(page,id),/cannot be confirmed/);
  assert.equal(await page.locator('[data-choose]').count(),0);await page.context().close();
 });

 test('a film still gets its answer when another tab saves while it is being read',async()=>{
  const {page}=await start(1440);await go(page,project.id,'edit');const other=await page.context().newPage();await other.goto(page.url());
  for(const [source,result] of [[old,'#filmReason-pacing:not([hidden])'],[draft,'#film-pacing.checked']] as const){
   await page.evaluate(()=>{const read=Blob.prototype.arrayBuffer;File.prototype.arrayBuffer=async function(){await new Promise(r=>addEventListener('read-now',r,{once:true}));return read.call(this);};});
   await choose(page,'pacing',source);
   await other.evaluate(([id,note])=>{const key='videobase.projects.v2',all=JSON.parse(localStorage.getItem(key)!);all.find((p:{id:string})=>p.id===id).preview.animaticNote=note;localStorage.setItem(key,JSON.stringify(all));},[project.id,'Saved elsewhere '+result] as const);
   await page.waitForFunction(n=>document.querySelector('main')!.textContent!.includes(n),'Saved elsewhere '+result);
   await page.evaluate(()=>dispatchEvent(new Event('read-now')));await page.waitForSelector(result,{timeout:15000});
  }
  await page.context().close();
 });

 test('a rejected film with no link says why there is nothing to play',async()=>{
  const rejected=structuredClone(project);rejected.status='rejected';delete rejected.preview.candidates;for(const a of rejected.delivery!.artifacts)delete a.inputHash;
  const {page}=await start(390,rejected);await go(page,project.id,'review');assert.equal(await page.inputValue('#reviewStage'),'final');
  for(const id of ['reels','feed'])assert.match(await note(page,id),/has no record of its edit/);
  await page.context().close();
 });

 test('a first render with no link can be chosen and watched',async()=>{
  const fresh=structuredClone(project);fresh.preview.animaticUrl='';delete fresh.preview.animaticInputHash;delete fresh.preview.candidates;
  const {page}=await start(390,fresh);await go(page,project.id,'edit');
  assert.equal(await page.locator(study).count(),0);await accepted(page,'pacing',draft);await watch(page,study);
  await finals(page);await accepted(page,'feed',feed);await watch(page,film('feed'));await page.context().close();
 });
});
