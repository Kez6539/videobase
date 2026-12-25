import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile,spawnSync} from 'node:child_process';
import {copyFile,cp,mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import raw from '../examples/defined-detail.json' with {type:'json'};
import {digest,projectSchema,reviewStatus,stageHash,type Project} from '../src/project.ts';
import {fileDigest,loadProject,saveJson} from '../src/io.ts';

const cli=fileURLToPath(new URL('../src/cli.ts',import.meta.url)),tsx=import.meta.resolve('tsx');
const ffmpeg=process.env['FFMPEG_PATH']??'ffmpeg',ffprobe=process.env['FFPROBE_PATH']??'ffprobe';
const has=(program:string)=>spawnSync(program,['-version']).status===0;

describe('releasing both films of an advert',{concurrency:3,skip:has(ffmpeg)&&has(ffprobe)?false:'needs FFmpeg and FFprobe'},()=>{
 let made:string;
 before(async()=>{
  made=await mkdtemp(path.join(tmpdir(),'videobase-release-'));
  const ff=(...args:string[])=>promisify(execFile)(ffmpeg,['-v','error','-y',...args]);
  await ff('-f','lavfi','-i','color=c=blue:s=108x192:r=30:d=1',path.join(made,'shot.mp4'));
  await ff('-f','lavfi','-i','sine=f=220:d=0.8',path.join(made,'voice.wav'));
  const p=projectSchema.parse(structuredClone(raw));
  const asset=async(id:string,file:string,kind:'video'|'audio')=>({id,path:file,kind,sha256:fileDigest(await readFile(path.join(made,file)))});
  p.id='tiny';p.assets=[await asset('shot','shot.mp4','video'),await asset('voice','voice.wav','audio')];
  delete p.brand.logo;delete p.brand.sceneLogo;delete p.brand.fontAsset;
  const shot={...p.timeline[0]!,id:'shot',kind:'video' as const,assetId:'shot',sourceStart:0,duration:1,audioUntil:0,spoken:false};delete shot.framing;
  p.timeline=[shot,{...shot,id:'close',kind:'card',duration:1}];
  p.script={...p.script,format:'caption-led',lines:[],displayCopy:[{text:'Hello',start:0,end:.5}],captions:[{kind:'display',text:'Hello',start:0,end:.5},{kind:'narration',text:p.script.closingCopy,start:.5,end:1.3}]};
  Object.assign(p.policy,{minEndcardSeconds:1,maxNarrationWpm:9999,minReactionSeconds:0,voiceStart:.5});
  Object.assign(p.voice,{recordingAsset:'voice',recordingDuration:.8,recordingScriptHash:await digest(p.script.closingCopy)});
  p.authorization={mode:'agent-directed-development',instruction:'Test fixture only.',at:'2026-01-01T00:00:00.000Z',grantedBy:'user'};
  await saveJson(path.join(made,'project.json'),projectSchema.parse(p));
  for(const profile of ['reels','feed']){const r=await vb(made,'render',profile,'candidate');assert.equal(r.code,0,r.stderr);}
 });
 after(()=>rm(made,{recursive:true,force:true}));

 const vb=(root:string,command:string,...args:string[]):Promise<{code:number;stdout:string;stderr:string}>=>promisify(execFile)(process.execPath,['--import',tsx,cli,command,'project.json',...args],{cwd:root}).then(r=>({code:0,...r}),(e:{code:number;stdout:string;stderr:string})=>e);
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
