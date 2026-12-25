import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {copyFile,cp,mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import {reviewStatus,stageHash,type Project} from '../src/project.ts';
import {fileDigest,loadProject,saveJson} from '../src/io.ts';
import {canRender,ffmpeg,tinyAdvert,vb} from './tiny.ts';

describe('releasing both films of an advert',{concurrency:3,skip:canRender?false:'needs FFmpeg and FFprobe'},()=>{
 let made:string;
 before(async()=>{
  made=await mkdtemp(path.join(tmpdir(),'videobase-release-'));
  await tinyAdvert(made);
  for(const profile of ['reels','feed']){const r=await vb(made,'render',profile,'candidate');assert.equal(r.code,0,r.stderr);}
 });
 after(()=>rm(made,{recursive:true,force:true}));

 // A copy of the advert with both films rendered from the same edit.
 const advert=async(work:(root:string)=>Promise<void>)=>{const root=await mkdtemp(path.join(tmpdir(),'videobase-advert-'));try{await cp(made,root,{recursive:true});await work(root);}finally{await rm(root,{recursive:true,force:true});}};
 const change=async(root:string,edit:(p:Project)=>void)=>{const file=path.join(root,'project.json'),p=await loadProject(file);edit(p);await saveJson(file,p);};
 const approve=async(root:string)=>{const inputHash=await stageHash(await loadProject(path.join(root,'project.json')),'final');await change(root,p=>p.reviews.push({stage:'final',inputHash,decision:'approved',reviewer:'Test reviewer',at:new Date().toISOString(),note:'Test fixture only.',evidence:['Fixture']}));};
 const film=(p:Project,profile:string)=>p.delivery!.artifacts.find(a=>a.profile===profile)!;
 const releases=(root:string)=>path.join(root,'.videobase','releases','tiny');
 const files=async(dir:string)=>Object.fromEntries(await Promise.all((await readdir(dir).catch(()=>[])).sort().map(async f=>[f,fileDigest(await readFile(path.join(dir,f)))])));
 const refused=async(root:string,why:RegExp)=>{
  const before=await readdir(releases(root)).catch(()=>[]);
  const r=await vb(root,'release');assert.equal(r.code,1,r.stdout);assert.match(r.stderr,why);
  assert.deepEqual(await readdir(releases(root)).catch(()=>[]),before);return r.stderr;
 };

 test('a good pair is released byte for byte, and repeating it changes nothing',()=>advert(async root=>{
  await approve(root);const first=await vb(root,'release');assert.equal(first.code,0,first.stderr);
  const dir=first.stdout.trim(),p=await loadProject(path.join(root,'project.json'));
  assert.deepEqual(await readdir(releases(root)),[path.basename(dir)]);
  assert.deepEqual(await readdir(dir),['release.json','tiny-feed.mp4','tiny-reels.mp4']);
  for(const profile of ['reels','feed'])assert.deepEqual(await readFile(path.join(dir,`tiny-${profile}.mp4`)),await readFile(path.join(root,film(p,profile).path)));
  const edit=await stageHash(p,'animatic');
  assert.deepEqual((JSON.parse(await readFile(path.join(dir,'release.json'),'utf8')) as {artifacts:Array<{inputHash:string}>}).artifacts.map(a=>a.inputHash),[edit,edit]);
  const held=await files(dir),times=await Promise.all(Object.keys(held).map(async f=>(await stat(path.join(dir,f))).mtimeMs));
  await approve(root);const again=await vb(root,'release');assert.equal(again.code,0,again.stderr);assert.equal(again.stdout.trim(),dir);
  assert.deepEqual(await files(dir),held);assert.deepEqual(await Promise.all(Object.keys(held).map(async f=>(await stat(path.join(dir,f))).mtimeMs)),times);
  assert.deepEqual(await readdir(releases(root)),[path.basename(dir)]);
 }));
 test('after a new close, rendering only Reels names the old Feed film until Feed is rendered too',()=>advert(async root=>{
  await change(root,p=>{p.brand.headline='A new close';});
  const r=await vb(root,'render','reels','candidate');assert.equal(r.code,0,r.stderr);assert.match(r.stderr,/Feed film is from an earlier edit/);assert.ok(JSON.parse(r.stdout));
  await approve(root);const why=await refused(root,/Feed film is from an earlier edit/);assert.doesNotMatch(why,/Reels/);
  const f=await vb(root,'render','feed','candidate');assert.equal(f.code,0,f.stderr);assert.equal(f.stderr,'');
  await approve(root);assert.equal((await vb(root,'release')).code,0);
 }));
 test('a damaged or lost second film leaves no release folder',()=>advert(async root=>{
  await approve(root);const p=await loadProject(path.join(root,'project.json')),feed=path.join(root,film(p,'feed').path),good=await readFile(feed);
  await writeFile(feed,good.subarray(0,good.length-1));await refused(root,/Feed film has changed/);
  await rm(feed);await refused(root,/Feed film cannot be found/);
  await writeFile(feed,good);assert.equal((await vb(root,'release')).code,0);
 }));
 test('a missing or repeated film is named',()=>advert(async root=>{
  const {artifacts}=(await loadProject(path.join(root,'project.json'))).delivery!;
  await change(root,p=>{p.delivery!.artifacts=artifacts.filter(a=>a.profile==='reels');});await approve(root);await refused(root,/no Feed film/);
  await change(root,p=>{p.delivery!.artifacts=[...artifacts,artifacts[0]!];});await approve(root);await refused(root,/Reels film is listed 2 times/);
 }));
 test('an older project still opens with its approval, and its films are named as having no edit recorded',()=>advert(async root=>{
  await change(root,p=>{for(const a of p.delivery!.artifacts)delete a.inputHash;});await approve(root);
  assert.equal(await reviewStatus(await loadProject(path.join(root,'project.json')),'final'),'approved');
  assert.equal((await vb(root,'audit')).code,0);
  await refused(root,/Reels film has no record of its edit[^]*Feed film has no record of its edit/);
 }));
 test('an existing release that differs is refused and left alone',()=>advert(async root=>{
  await approve(root);const dir=(await vb(root,'release')).stdout.trim();
  await copyFile(path.join(root,'shot.mp4'),path.join(dir,'tiny-feed.mp4'));const held=await files(dir);
  await refused(root,/already exists.*tiny-feed\.mp4/);assert.deepEqual(await files(dir),held);
  await rm(path.join(dir,'tiny-feed.mp4'));await refused(root,/already exists.*tiny-feed\.mp4/);assert.deepEqual(await readdir(dir),['release.json','tiny-reels.mp4']);
 }));
 test('a logo with no recorded hash is refused, because swapping it would not count as a new edit',()=>advert(async root=>{
  const logo=(colour:string)=>promisify(execFile)(ffmpeg,['-v','error','-y','-f','lavfi','-i',`color=c=${colour}:s=64x32`,'-frames:v','1',path.join(root,'logo.png')]);
  await logo('red');await change(root,p=>{p.brand.logo='logo.png';});
  const r=await vb(root,'render','reels','candidate');assert.equal(r.code,1,r.stdout);assert.match(r.stderr,/logo.*assets/);
  const sha256=fileDigest(await readFile(path.join(root,'logo.png')));
  await change(root,p=>{p.assets.push({id:'logo',path:'logo.png',sha256,kind:'image'});});
  await logo('green');const swapped=await vb(root,'render','reels','candidate');assert.equal(swapped.code,1);assert.match(swapped.stderr,/Asset hash changed: logo/);
 }));
 test('a draft keeps the fingerprint and edit of its file, and leaves the linked film and its edit alone',()=>advert(async root=>{
  const linked='a'.repeat(64);await change(root,p=>{p.preview.animaticUrl='https://example.com/old.mp4';p.preview.animaticInputHash=linked;});
  const r=await vb(root,'render','feed','draft');assert.equal(r.code,0,r.stderr);
  const p=await loadProject(path.join(root,'project.json')),record=p.preview.animaticFile!;
  assert.equal(record.profile,'feed');assert.equal(record.inputHash,await stageHash(p,'animatic'));
  assert.equal(record.sha256,fileDigest(await readFile(path.join(root,record.path!))));
  assert.equal(p.preview.animaticUrl,'https://example.com/old.mp4');assert.equal(p.preview.animaticInputHash,linked);
 }));
 test('an edit saved while a film renders is kept, and that film counts as from the earlier edit',()=>advert(async root=>{
  await change(root,p=>{p.brand.headline='First close';});
  const edit=await stageHash(await loadProject(path.join(root,'project.json')),'animatic');
  const rendering=vb(root,'render','reels','candidate');
  const started=path.join(root,'.videobase','renders','tiny',edit.slice(0,16),'reels','candidate');
  let ended=false;void rendering.then(()=>{ended=true;});
  while(!ended&&!await stat(started).catch(()=>undefined))await new Promise(r=>setTimeout(r,20));
  await change(root,p=>{p.brand.headline='Second close';});
  const r=await rendering;assert.equal(r.code,0,r.stderr);
  const p=await loadProject(path.join(root,'project.json'));
  assert.equal(p.brand.headline,'Second close');assert.equal(film(p,'reels').inputHash,edit);
  assert.match(r.stderr,/Reels film is from an earlier edit/);
 }));
});
