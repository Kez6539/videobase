import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import type {Page} from 'playwright-core';
import {projectSchema,stageHash,type Project,type Review} from '../../src/project.ts';
import {fileDigest} from '../../src/io.ts';
import {at,example,go,open,pick,picture,taxi} from './setup.ts';

const length=21,player='.study-player video',recording='audio[data-evidence="Business-specific voice recording"]';
let dir:string,clip:Buffer,first:Project,second:Project;

async function advert(name:string):Promise<Project>{
  const raw=example(taxi);
  Object.assign(raw,{id:`${name}-x1`,name:`Advert for ${name}`});raw.voice.requireExactSelectedVoice=false;
  raw.assets.push({id:'read',path:'read.mp4',sha256:(name==='bakery'?'a':'b').repeat(64),kind:'audio'});
  Object.assign(raw.voice,{recordingAsset:'read',recordingUrl:`https://media.example/${name}-read.webm`,recordingDuration:length});
  raw.preview.animaticUrl=`https://media.example/${name}-study.webm`;
  raw.preview.candidates=['reels','feed'].map(profile=>({profile,url:`https://media.example/${name}-${profile}.webm`,sha256:'c'.repeat(64)}));
  const p=projectSchema.parse(raw);p.preview.animaticInputHash=await stageHash(p,'animatic');
  p.preview.animaticFile={profile:'reels',sha256:fileDigest(clip),inputHash:p.preview.animaticInputHash};
  return p;
}
before(async()=>{
  dir=await mkdtemp(path.join(tmpdir(),'videobase-watching-'));const file=path.join(dir,'clip.webm');
  await promisify(execFile)('ffmpeg',['-v','error','-f','lavfi','-i',`testsrc=s=180x320:r=25:d=${length}`,'-f','lavfi','-i',`sine=300:d=${length}`,'-c:v','libvpx','-deadline','realtime','-cpu-used','8','-g','5','-c:a','libopus',file]);
  clip=await readFile(file);first=await advert('bakery');second=await advert('florist');
});
after(()=>rm(dir,{recursive:true,force:true}));

async function start(width=1440):Promise<Page>{
  const page=await open(width);
  await page.context().route('https://media.example/**',r=>{
    const range=/bytes=(\d+)-(\d*)/.exec(r.request().headers()['range']??'bytes=0-')!,from=Number(range[1]),to=range[2]?Number(range[2]):clip.length-1;
    return r.fulfill({status:206,contentType:'video/webm',headers:{'accept-ranges':'bytes','content-range':`bytes ${from}-${to}/${clip.length}`},body:clip.subarray(from,to+1)});
  });
  for(const p of [first,second]){await load(page,p);await at(page,p.id,'creative');}
  await pick(page,first.id,'creative');await go(page,first.id,'edit');await ready(page,player);
  return page;
}
async function load(page:Page,project:Project):Promise<void>{
  const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
  await (await chooser).setFiles({name:'advert.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
}
const choose=async(page:Page)=>{await page.setInputFiles('#file-pacing',{name:'draft.webm',mimeType:'video/webm',buffer:clip});await page.waitForSelector('#film-pacing.checked');await ready(page,player);};
const ready=(page:Page,media:string)=>page.waitForFunction(s=>(document.querySelector(s) as HTMLMediaElement|null)?.readyState===4,media);
// Runs in the page, so the waits are the player's own time and not the test's.
const press=(page:Page,media:string,script:string)=>page.evaluate<number>(`(async()=>{let real=0;const m=document.querySelector(${JSON.stringify(media)}),wait=ms=>new Promise(r=>setTimeout(r,ms)),listen=async ms=>{const from=m.currentTime;await wait(ms);real+=m.currentTime-from;},union=()=>{m.pause();let sum=0;for(let i=0;i<m.played.length;i++)sum+=m.played.end(i)-m.played.start(i);return sum;};${script};m.pause();await wait(100);return real;})()`);
async function decide(page:Page,project:Project,stage:string,decision='changes'):Promise<Review>{
  await go(page,project.id,'review');await page.selectOption('#reviewStage',stage);await page.selectOption('#reviewDecision',decision);
  await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote','Test fixture only.');await page.click('#reviewForm .primary');
  await page.waitForSelector('#reviewReason:not([hidden])');assert.match(await page.innerText('#reviewReason'),/Decision saved/);
  return (await receipt(page)).reviews.at(-1)!;
}
async function receipt(page:Page):Promise<{projectId:string;reviews:Review[]}>{
  const file=page.waitForEvent('download');await page.click('#downloadReviews');return JSON.parse(await readFile(await (await file).path(),'utf8'));
}
const seconds=(review:Review)=>Number(/([\d.]+) seconds played/.exec(review.evidence.join('\n'))?.[1]??0);

// What is done to the player, and how many times that breaks the measuring. A break may lose the moment before it.
// The page notes what was really played at normal speed with the sound on, so a slow machine is judged fairly.
const cases:[string,string,number][]=[
  ['fifteen small jumps','await m.play();for(let i=0;i<14;i++){await wait(150);m.currentTime+=1.4;}await wait(300);real=union()',15],
  ['large jumps','await m.play();for(const t of [5,10,15,2]){await wait(1000);m.currentTime=t;}await wait(1000);real=union()',5],
  ['a loop over the join','m.loop=true;m.currentTime=19.5;await m.play();await wait(4000);real=union()',2],
  ['the same two seconds again and again','for(let i=0;i<4;i++){m.currentTime=3;await m.play();await wait(1500);}real=union()',2],
  ['the sound turned down to nothing','m.volume=0;await m.play();await wait(3000)',0],
  ['muted in the middle','await m.play();await listen(2000);m.muted=true;await wait(2000);m.muted=false;await listen(2000)',2],
  ['double speed in the middle','await m.play();await listen(2000);m.playbackRate=2;await wait(2000);m.playbackRate=1;await listen(2000)',2],
  ['bursts of speed between measurements','await m.play();for(let i=0;i<20;i++){m.playbackRate=4;await wait(120);m.playbackRate=1;await listen(30);}',20],
  // A browser under test never reports a hidden page, so the page is told it is hidden.
  ['hidden in the middle',`const show=v=>{Object.defineProperty(document,'visibilityState',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'));};await m.play();await listen(2000);show('hidden');await wait(2000);show('visible');await listen(2000)`,2],
  ['a busy page that measures late',`await m.play();const from=m.currentTime;await wait(500);const until=performance.now()+2500;while(performance.now()<until);await wait(500);real=m.currentTime-from`,1]
];
describe('only time really played counts as watching',{concurrency:3},()=>{for(const [name,script,breaks] of cases)test(name,async()=>{
  const page=await start();
  const real=await press(page,player,script),counted=seconds(await decide(page,first,'animatic'));
  assert.ok(counted<=real+.25&&counted>=real-.4*breaks-.1,`${counted} seconds counted, ${real.toFixed(1)} really played`);
  await page.context().close();
});});

for(const width of [1440,390])test(`a film watched through is approved, and a receipt names only its own advert and stage (${width})`,async()=>{
  const page=await start(width);await choose(page);
  await press(page,player,'await m.play();await new Promise(r=>m.onended=r)');
  await go(page,first.id,'voice');await ready(page,recording);const listened=await press(page,recording,'await m.play();await listen(2000)');
  const study=await decide(page,first,'animatic','approved');
  assert.ok(seconds(study)>=length-.5&&seconds(study)<=length+.1,`${seconds(study)} seconds counted`);assert.deepEqual(study.evidence.slice(1).map(x=>x.split(':')[0]),['Pacing study']);
  const read=await decide(page,first,'voice');
  assert.ok(Math.abs(seconds(read)-listened)<.4,`${seconds(read)} seconds counted, ${listened} played`);assert.deepEqual(read.evidence.slice(1).map(x=>x.split(':')[0]),['Business-specific voice recording']);
  assert.equal((await decide(page,first,'script')).evidence.length,1);
  const reels='video[data-evidence="Final candidate: reels"]';await page.selectOption('#reviewStage','final');await ready(page,reels);await press(page,reels,'await m.play();await wait(2000)');
  const final=await decide(page,first,'final');assert.ok(seconds(final)>0);assert.deepEqual(final.evidence.slice(1).map(x=>x.split(':').slice(0,2).join(':')),['Final candidate: reels']);

  await pick(page,second.id,'review');await go(page,second.id,'edit');await ready(page,player);const watched=await press(page,player,'await m.play();await listen(2000)');
  await decide(page,second,'animatic');await decide(page,second,'voice');await picture(page,'watching-receipt',width);
  const saved=await receipt(page),text=JSON.stringify(saved);
  assert.equal(saved.projectId,second.id);assert.equal(saved.reviews.length,2);assert.ok(Math.abs(seconds(saved.reviews[0]!)-watched)<.4);
  for(const secret of [first.id,first.name,'bakery','https://',first.preview.animaticInputHash!,'a'.repeat(64)])assert.ok(!text.includes(secret),`the receipt names ${secret}`);
  assert.equal(seconds(saved.reviews[1]!),0);
  await page.context().close();
});

test('watching an earlier edit is not credited to the current one',async()=>{
  const page=await start();await choose(page);await press(page,player,'await m.play();await wait(2000)');
  assert.doesNotMatch((await decide(page,first,'animatic')).evidence[1]!,/not confirmed/);
  await go(page,first.id,'edit');await page.click('.brief-editor summary');await page.fill('#closeDuration','9.9');await page.click('#saveStory');await page.waitForSelector('#storyReason.saved');
  assert.match((await decide(page,first,'animatic')).evidence[1]!,/^Pacing study: [\d.]+ seconds played, file fingerprint [a-f0-9]{64}, not confirmed as the current edit$/);
  const reels='video[data-evidence="Final candidate: reels"]';await page.selectOption('#reviewStage','final');await ready(page,reels);await press(page,reels,'await m.play();await wait(1000)');
  assert.match((await decide(page,first,'final')).evidence[1]!,/not confirmed as the current edit$/);
  await page.context().close();
});

test('watching one study is not credited to another file put in its place',async()=>{
  const page=await start();await press(page,player,'await m.play();await wait(2000)');
  const replaced=structuredClone(first);replaced.preview.animaticUrl='https://media.example/replacement.webm';
  await load(page,replaced);await page.click('#importReplace');await page.waitForSelector(`${player}[src*=replacement]`);
  assert.equal((await decide(page,first,'animatic')).evidence.length,1);
  await page.context().close();
});

test('players from screens already left are cleared from memory',async()=>{
  const page=await start(),cdp=await page.context().newCDPSession(page);
  for(let i=0;i<8;i++){await go(page,first.id,'review');await page.selectOption('#reviewStage','final');await ready(page,'#covers video');await go(page,first.id,'edit');}
  await cdp.send('HeapProfiler.collectGarbage');
  const {result}=await cdp.send('Runtime.evaluate',{expression:'HTMLMediaElement.prototype'}),{objects}=await cdp.send('Runtime.queryObjects',{prototypeObjectId:result.objectId!});
  const held=await cdp.send('Runtime.callFunctionOn',{objectId:objects.objectId!,functionDeclaration:'function(){return this.length}',returnByValue:true});
  assert.ok(held.result.value<10,`${held.result.value} players are still held`);
  await page.context().close();
});
