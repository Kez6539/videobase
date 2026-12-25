import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {copyFile,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import raw from '../examples/defined-detail.json' with {type:'json'};
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import {saveConcept} from '../src/dialogue.ts';
import {audit,candidateCoverage,dialogueHash,footageFindings,isPlaceholder,projectSchema,timelineDuration,type Project} from '../src/project.ts';
import {loadProject,saveJson} from '../src/io.ts';
import {attachShot} from '../src/footage.ts';
import {placeholderCard} from '../src/render.ts';
import {planShots} from '../src/shots.ts';
import {addShotList,newDraft} from '../web/drafts.ts';
import {broker,clips,idea,rows} from './broker.ts';
import {canRender,vb} from './tiny.ts';

const lastLine=(p:Project)=>Math.max(...p.script.lines.map(l=>l.end));
const ids=(p:Project)=>p.timeline.map(s=>s.id);
const startOf=(p:Project,id:string)=>p.timeline.slice(0,ids(p).indexOf(id)).reduce((n,s)=>n+s.duration,0);
const text=(p:Project,kind:string)=>p.script.captions.filter(c=>c.kind===kind).map(c=>c.text).join(' ');
const fresh=()=>newDraft(projectSchema.parse(raw),'Signal Yard','Business mobiles',[]);

test('a new draft has four shots and its narrator inside the film',()=>{
 const p=fresh();projectSchema.parse(p);
 assert.deepEqual(ids(p),['scene','process','result','close']);assert.equal(p.timeline.filter(isPlaceholder).length,3);
 assert.ok(p.policy.voiceStart<timelineDuration(p)-1);
});
test('the shots follow the idea, and the narrator waits for the last line and its reaction',async()=>{
 const p=broker();
 assert.match(p.timeline[0]!.purpose,/desk drawer/);assert.match(p.timeline[1]!.purpose,/sorted and labelled/);assert.match(p.timeline[2]!.purpose,/One page/);
 assert.ok(p.timeline[0]!.duration>=lastLine(p)+p.policy.minReactionSeconds);
 assert.ok(p.policy.voiceStart>=lastLine(p)+p.policy.minReactionSeconds);
 assert.equal(text(p,'narration'),p.script.closingCopy);
 assert.deepEqual((await audit(p)).filter(f=>f.level==='block').map(f=>f.code),['voice-missing']);
 assert.ok(!(await audit(p)).some(f=>f.code==='narration-estimated'),'there is no recording to check against yet');
 assert.match((await audit(p)).find(f=>f.code==='footage-missing')!.message,/scene.*process.*result/);
 const again=structuredClone(p);planShots(again);assert.deepEqual(again,p,'saving again moved something');
});
test('a longer conversation moves the narrator, and a chosen narrator entry keeps its place',()=>{
 const p=broker(),before=p.policy.voiceStart;p.policy.voiceStart+=.7;
 const length=p.timeline[0]!.duration;
 saveConcept(p,'idea-1',idea,[...rows,{speaker:'Ann',text:'Then somebody had better answer it.'}]);planShots(p);
 assert.ok(p.timeline[0]!.duration>length);
 assert.ok(Math.abs(p.policy.voiceStart-(before+.7+p.timeline[0]!.duration-length))<.02);
 assert.ok(Math.abs(p.script.captions.find(c=>c.kind==='narration')!.start+.7-p.policy.voiceStart)<.03);
});
test('a long ending gets a closing card long enough for it',()=>{
 const p=broker();p.script.closingCopy='Signal Yard. '+'Every business mobile on one clear bill for the whole office '.repeat(3)+'. Ask for a quote.';planShots(p);
 assert.ok(p.policy.voiceStart+p.script.closingCopy.split(' ').length/p.policy.maxNarrationWpm*60<timelineDuration(p)-.6);
});
test('a closing hold someone chose is kept while the recording still fits it',()=>{
 const p=broker();p.voice.recordingAsset='read';p.voice.recordingDuration=8;planShots(p);
 const close=()=>p.timeline.at(-1)!,hold=Math.round((close().duration-.3)*100)/100;assert.ok(hold>p.policy.minEndcardSeconds);
 close().duration=hold;planShots(p);assert.equal(close().duration,hold);
});
test('a draft saved before shot lists gets one, and arranged or rejected adverts are left alone',()=>{
 const old=broker(),whole=structuredClone(old);
 old.timeline=[old.timeline.at(-1)!];old.policy.voiceStart=12.1;old.script.captions=old.script.captions.filter(c=>c.kind==='dialogue');old.preview.animaticNote='No timing study yet.';
 addShotList(old);assert.deepEqual(old,whole);
 for(const source of [taxi,raw]){const p=projectSchema.parse(structuredClone(source)),same=structuredClone(p);addShotList(p);planShots(p);assert.deepEqual(p,same);}
});
test('shots put in another order by hand, or taken out, stay that way',()=>{
 for(const order of [[0,2,1,3],[0,2,3]]){const p=broker();p.timeline=order.map(i=>p.timeline[i]!);const same=structuredClone(p);planShots(p);assert.deepEqual(p,same);}
});
test('placeholders never count as footage',async()=>{
 const p=broker();
 assert.deepEqual((await footageFindings(p,'block')).map(f=>f.code),['footage-missing']);
 assert.deepEqual(candidateCoverage(p).map(f=>f.code).filter(c=>/^candidate/.test(c)),['candidate-dialogue','candidate-process','candidate-result']);
});

describe('adding footage from the command line',{concurrency:3,skip:canRender?false:'needs FFmpeg and FFprobe'},()=>{
 let made:string;
 before(async()=>{made=await mkdtemp(path.join(tmpdir(),'videobase-footage-'));await clips(made);});
 after(()=>rm(made,{recursive:true,force:true}));
 const using=(p:Project,work:(o:{root:string;clip:(name:string)=>string;add:(...args:string[])=>ReturnType<typeof vb>;read:()=>Promise<Project>})=>Promise<void>)=>async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'videobase-shot-')),file=path.join(root,'project.json');
  try{await saveJson(file,p);await work({root,clip:name=>path.join(made,name),add:(...args)=>vb(root,'attach-shot',...args),read:()=>loadProject(file)});}finally{await rm(root,{recursive:true,force:true});}
 };
 test('a clip is measured, put on its shot and recorded against the lines',using(broker(),async({root,clip,add,read})=>{
  const r=await add('scene',clip('scene.mp4'));assert.equal(r.code,0,r.stderr);assert.match(r.stdout,/8\.00 seconds[\s\S]*Bob: That one is still ringing\.[\s\S]*Still placeholders: process .*result/);
  let p=await read();const scene=p.timeline[0]!,asset=p.assets.find(a=>a.id===scene.assetId)!;
  assert.deepEqual([scene.kind,scene.spoken,scene.duration,scene.audioUntil],['video',true,8,8]);assert.equal(asset.scriptHash,await dialogueHash(p));
  assert.deepEqual(await readFile(path.join(root,asset.path)),await readFile(clip('scene.mp4')));
  assert.ok(Math.abs(p.policy.voiceStart-startOf(p,'result'))<.01);
  assert.equal((await add('process',clip('process.mp4'))).code,0);assert.match((await add('result',clip('result.mp4'))).stdout,/Every shot has footage/);
  p=await read();assert.deepEqual(p.timeline.map(s=>s.duration).slice(0,3),[8,4,3]);assert.equal(p.assets.length,3);
  await add('result',clip('process.mp4'));p=await read();assert.equal(p.timeline[2]!.duration,4,'a longer clip did not get its planned length back');assert.equal(p.assets.length,3);
  p.timeline[0]!.sourceStart=.5;p.timeline[0]!.duration=7;await saveJson(path.join(root,'project.json'),p);
  await add('scene',clip('scene.mp4'));assert.deepEqual(await read(),p,'the same file again undid a trim');
 }));
 test('what is not footage is refused and nothing changes',using(broker(),async({root,clip,add,read})=>{
  const before=await read(),render=path.join(root,'.videobase','renders','shot-0.mp4');await saveJson(path.join(root,'.videobase','renders','x.json'),{});await copyFile(clip('scene.mp4'),render);
  await writeFile(path.join(root,'fake.mp4'),'not a film');
  for(const [shot,file,why] of [['scene',clip('silent.mp4'),/no sound/],['scene',clip('still.png'),/filmed clip/],['process',clip('read.wav'),/filmed clip/],['process',clip('copied-draft.mp4'),/rendered from an advert/],['process',path.join(root,'fake.mp4'),/filmed clip/],['scene',render,/rendered from an advert/],['close',clip('process.mp4'),/closing card/],['garden',clip('process.mp4'),/no shot called garden.*scene.*process.*result/],['process',path.join(root,'gone.mp4'),/no file/]] as const){
   const r=await add(shot,file);assert.equal(r.code,1,shot+' '+file);assert.match(r.stderr,why);
  }
  assert.deepEqual(await read(),before);
 }));
 test('a file that gives no length for its picture is measured by the picture, not the sound',using(broker(),async({root,clip,read})=>{
  const long=await attachShot(root,await read(),'process',clip('long-sound.mkv'));assert.match(long.said,/2\.00 seconds long and the film uses 2\.00/);
  const length=(await attachShot(root,long.project,'result',clip('no-length.webm'))).project.timeline[2]!.duration;assert.ok(length>2.9&&length<=3.05,String(length));
 }));
 test('a scene waits for its lines, and adding the same clip again restores a lost copy',using(broker(),async({root,clip,add,read})=>{
  const file=path.join(root,'project.json'),p=await read(),unwritten=structuredClone(p);saveConcept(unwritten,'idea-1',idea,[]);planShots(unwritten);await saveJson(file,unwritten);
  const early=await add('scene',clip('scene.mp4'));assert.equal(early.code,1,'a scene with no lines was accepted');assert.match(early.stderr,/Write the character lines/);
  await saveJson(file,p);await add('process',clip('process.mp4'));const stored=path.join(root,(await read()).assets[0]!.path);await rm(stored);
  assert.equal((await add('process',clip('process.mp4'))).code,0);assert.deepEqual(await readFile(stored),await readFile(clip('process.mp4')));
 }));
 test('a take of earlier lines is refused until a new take is added',using(broker(),async({root,clip,add,read})=>{
  for(const id of ['scene','process','result'])await add(id,clip(id+'.mp4'));
  const p=await read(),file=path.join(root,'project.json');saveConcept(p,'idea-1',idea,[rows[0]!,{speaker:'Bob',text:'That one still rings.'}]);planShots(p);await saveJson(file,p);
  const film=await vb(root,'render','reels','candidate');assert.equal(film.code,1);assert.match(film.stderr,/Not filmed for these exact character lines: The scene/);
  const again=await add('scene',clip('scene.mp4'));assert.equal(again.code,1);assert.match(again.stderr,/filmed for earlier lines/);
  const swapped=await vb(root,'import-asset','shot-scene',clip('new-scene.mp4'));assert.match(swapped.stdout,/different take/);assert.equal((await read()).assets.find(a=>a.id==='shot-scene')!.scriptHash,undefined);await saveJson(file,p);
  assert.equal((await add('scene',clip('scene.mp4'),'--same-words')).code,0);assert.deepEqual(await footageFindings(await read(),'block'),[]);
  await saveJson(file,p);assert.equal((await add('scene',clip('new-scene.mp4'))).code,0);assert.deepEqual(await footageFindings(await read(),'block'),[]);
 }));
 test('a take of earlier lines is still refused after a newer take has replaced it',using(broker(),async({root,clip,read})=>{
  const p=(await attachShot(root,await read(),'scene',clip('scene.mp4'))).project;saveConcept(p,'idea-1',idea,[rows[0]!,{speaker:'Bob',text:'That one still rings.'}]);planShots(p);
  const next=(await attachShot(root,p,'scene',clip('new-scene.mp4'))).project;
  await assert.rejects(attachShot(root,next,'scene',clip('scene.mp4')),/filmed for earlier lines/);
  await attachShot(root,next,'scene',clip('scene.mp4'),true);
 }));
 test('a take shorter than the estimate moves the estimated lines, never ones someone has set',using(broker(),async({root,clip,add,read})=>{
  assert.match((await add('scene',clip('short-scene.mp4'))).stdout,/moved to fit/);let p=await read();
  assert.ok(lastLine(p)<=4);assert.deepEqual(p.creative!.concepts[0]!.dialogue,p.script.lines);assert.equal(text(p,'dialogue'),rows.map(r=>r.text).join(' '));
  p=broker();delete p.script.lines[0]!.estimated;const lines=structuredClone(p.script.lines);await saveJson(path.join(root,'project.json'),p);
  await add('scene',clip('short-scene.mp4'));assert.deepEqual((await read()).script.lines,lines);
 }));
 test('an advert arranged by hand keeps its other shots, and its narrator and music move with it',using(projectSchema.parse(structuredClone(taxi)),async({clip,add,read})=>{
  const before=await read(),r=await add('setup',clip('scene.mp4'));assert.equal(r.code,0,r.stderr);assert.match(r.stdout,/old crops/);const p=await read();
  assert.deepEqual(p.timeline.slice(1),before.timeline.slice(1));assert.equal(p.policy.voiceStart,13.3);assert.ok(Math.abs(p.music!.start-(before.music!.start-.5))<.01);
  assert.ok(!p.assets.some(a=>a.id==='taxi-acted-scene'));assert.ok(p.assets.some(a=>a.id==='logo'));
 }));
});

test('a placeholder says what it is, and long words stay above the captions',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'videobase-card-'));
 try{for(const purpose of ['A desk & drawer <shut>','Two colleagues sort forty phones by hand. '.repeat(60),'x'.repeat(900)])for(const [profile,height,captions] of [['reels',1920,1000],['feed',1350,1000]] as const){
  const file=path.join(root,'card.png');await placeholderCard({...broker().timeline[0]!,purpose},profile,file);
  const below=await sharp(await sharp(file).extract({left:0,top:captions,width:1080,height:height-captions}).png().toBuffer()).stats();assert.ok(below.channels.slice(0,3).every(c=>c.stdev===0),profile+' words reach the captions');
  if(process.env['FILMS']&&purpose.length>2000)await copyFile(file,path.join(process.env['FILMS'],`long-${profile}.png`));
 }}finally{await rm(root,{recursive:true,force:true});}
});
