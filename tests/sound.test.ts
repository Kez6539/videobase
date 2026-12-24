import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import sharp from 'sharp';
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import property from '../examples/defined-detail.json' with {type:'json'};
import colour from '../examples/defined-detail-colour.json' with {type:'json'};
import {audit,candidateCoverage,digest,dialogueHash,generationBlockers,projectSchema,type Project} from '../src/project.ts';
import {fileDigest} from '../src/io.ts';
import {render} from '../src/render.ts';
import {sourceSoundFindings} from '../src/sound.ts';

const fresh=(from:unknown=taxi):Project=>projectSchema.parse(structuredClone(from));
const [ready,getTaxi,yourCar,cleaned]=taxi.script.lines.map(l=>l.text) as [string,string,string,string];
const planned=(p:Project)=>candidateCoverage(p).find(f=>f.code==='line-silent');
const names=(message:string)=>taxi.script.lines.map(l=>l.text).filter(t=>message.includes(t));
// Cuts the scene in two, both spoken, with the second starting where the first stops in the file.
function split(p:Project,at:number):Project{
 const scene=p.timeline[0]!;
 p.timeline.splice(0,1,{...scene,duration:at,audioUntil:at},{...scene,id:'setup-two',sourceStart:scene.sourceStart+at,duration:scene.duration-at,audioUntil:scene.duration-at});
 return p;
}

describe('the planned sound of a spoken scene',()=>{
 test('Taxi as supplied passes, with its caption held to 7.60 after the last word at 6.98',()=>{
  assert.equal(planned(fresh()),undefined);
  const p=fresh();p.timeline[0]!.audioUntil=6.98;assert.equal(planned(p),undefined);
  assert.equal(planned(fresh(property)),undefined);
 });
 test('sound stopping after 1 second blocks the candidate and names the three silent lines',async()=>{
  const p=fresh();p.timeline[0]!.audioUntil=1;const found=planned(p)!;
  assert.equal(found.level,'block');assert.deepEqual(names(found.message),[getTaxi,yourCar,cleaned]);assert.match(found.message,/4\.02 seconds/);
  // The editor is told on the review step too, without a new bar on paid requests.
  assert.equal((await audit(p)).find(f=>f.code==='line-silent')?.level,'note');
  assert.deepEqual(await generationBlockers(p),await generationBlockers(fresh()));
 });
 test('a reply cut off part way is named with the moment it goes silent',()=>{
  const p=fresh();p.timeline[0]!.audioUntil=6.2;
  assert.deepEqual(names(planned(p)!.message),[cleaned]);assert.match(planned(p)!.message,/6\.20 seconds/);
 });
 test('a line across two spoken shots passes only while both have sound',()=>{
  const p=split(fresh(),4.6);assert.equal(planned(p),undefined);
  p.timeline[0]!.audioUntil=4.3;assert.deepEqual(names(planned(p)!.message),[yourCar]);
  p.timeline[0]!.audioUntil=4.6;p.timeline[1]!.spoken=false;assert.deepEqual(names(planned(p)!.message),[yourCar,cleaned]);
 });
 test('sound in a shot not marked spoken, or on a still, does not carry a line',()=>{
  const p=fresh();p.script.lines[3]!.start=9;p.script.lines[3]!.end=10;assert.deepEqual(names(planned(p)!.message),[cleaned]);
  const q=fresh();q.timeline[0]!.kind='still';assert.equal(names(planned(q)!.message).length,4);
 });
 test('a project without a creative record is checked, and a planned still adds nothing to its audit',async()=>{
  const p=fresh(property);p.timeline[1]!.audioUntil=1;assert.match(planned(p)!.message,/Mate\. It's my car\./);
  assert.ok(!(await audit(fresh(colour))).some(f=>f.code==='line-silent'));
 });
});

const has=(program:string)=>spawnSync(program,['-version']).status===0;
const ffmpeg=process.env['FFMPEG_PATH']??'ffmpeg',ffprobe=process.env['FFPROBE_PATH']??'ffprobe';
describe('the real sound in the source file',{skip:has(ffmpeg)&&has(ffprobe)?false:'needs FFmpeg and FFprobe'},()=>{
 let root:string;
 const at=(name:string)=>path.join(root,name);
 const ff=(...args:string[])=>promisify(execFile)(ffmpeg,['-v','error','-y',...args]);
 // A tone while each line is spoken and faint room noise between them.
 const said=taxi.script.lines.map(l=>`between(t,${l.start},${l.end})`).join('+');
 const picture=(seconds:number)=>['-f','lavfi','-i',`color=c=blue:s=108x192:r=30:d=${seconds}`];
 const speech=(seconds:number)=>['-f','lavfi','-i',`aevalsrc='0.3*sin(2*PI*330*t)*(${said})+0.002*(random(0)-0.5)':s=48000:d=${seconds}`];
 before(async()=>{
  root=await mkdtemp(path.join(tmpdir(),'videobase-sound-'));
  await Promise.all([
   ff(...picture(9),...speech(9),at('whole.mp4')),
   ff(...picture(9),at('no-audio.mp4')),
   ff(...picture(9),'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','9',at('silent-track.mp4')),
   ff(...picture(9),...speech(6.2),at('short.mp4')),
   ff(...picture(9),'-f','lavfi','-i','sine=d=9',at('steady.mp4')),
   ff(...picture(9),...speech(9),'-af',"volume=0:enable='between(t,3.5,5.5)'",at('dropout.mp4')),
   // The sound track runs the full 9 seconds in both, but the speech in it stops early or starts late.
   ff(...picture(9),...speech(9),'-af',"volume=0:enable='gte(t,6)'",at('cut-reply.mp4')),
   ff(...picture(9),...speech(9),'-af',"volume=0:enable='between(t,3.9,4.7)'",at('late-start.mp4')),
   ff(...picture(9),...speech(9),'-af',"volume=0:enable='between(t,4.6,5.5)'",at('half-line.mp4')),
   ff('-f','lavfi','-i','sine=f=220:d=5.4',at('voice.wav')),
   sharp({create:{width:200,height:100,channels:4,background:'#224466'}}).png().toFile(at('logo.png'))
  ]);
 });
 after(()=>rm(root,{recursive:true,force:true}));
 async function project(scene:string):Promise<Project>{
  const p=fresh();delete p.brand.fontAsset;delete p.music;p.voice.requireExactSelectedVoice=false;p.brand.logo='logo.png';
  const asset=async(id:string,file:string,kind:'video'|'audio'|'image')=>({id,path:file,kind,sha256:fileDigest(await readFile(at(file)))});
  p.assets=[{...await asset('taxi-acted-scene',scene,'video'),scriptHash:await dialogueHash(p)},await asset('taxi-wash','whole.mp4','video'),await asset('taxi-result','whole.mp4','video'),await asset('voice','voice.wav','audio'),await asset('logo','logo.png','image')];
  Object.assign(p.voice,{recordingAsset:'voice',recordingDuration:5.4,recordingScriptHash:await digest(p.script.closingCopy)});
  return projectSchema.parse(p);
 }
 const refusal=async(p:Project,profile:'reels'|'feed'='reels')=>{
  let message='';await assert.rejects(render(root,p,profile,'candidate'),(e:Error)=>{message=e.message;return true;});return message;
 };
 const check=(p:Project)=>sourceSoundFindings(p,Object.fromEntries(p.assets.map(a=>[a.id,at(a.path)])));
 test('Taxi timings pass both checks with every line in the file',async()=>{
  const p=await project('whole.mp4');assert.deepEqual(candidateCoverage(p),[]);assert.deepEqual(await check(p),[]);
 });
 test('sound planned to stop after 1 second is refused in both formats',async()=>{
  const p=await project('whole.mp4');p.timeline[0]!.audioUntil=1;
  for(const profile of ['reels','feed'] as const)assert.deepEqual(names(await refusal(p,profile)),[getTaxi,yourCar,cleaned]);
 });
 for(const file of ['no-audio.mp4','silent-track.mp4'])test(`${file} is refused and names every line`,async()=>{
  const message=await refusal(await project(file));assert.deepEqual(names(message),[ready,getTaxi,yourCar,cleaned]);assert.match(message,/taxi-acted-scene has no sound/);
 });
 test('a file whose sound ends during the last reply names that reply',async()=>{
  const message=await refusal(await project('short.mp4'));assert.deepEqual(names(message),[cleaned]);assert.match(message,/6\.2\d seconds/);
 });
 test('a line lost inside a file that has sound elsewhere is named',async()=>{
  assert.deepEqual(names(await refusal(await project('dropout.mp4'))),[yourCar]);
 });
 test('a line that stops early or starts late is named, though the sound track runs on',async()=>{
  const cut=await refusal(await project('cut-reply.mp4'));assert.deepEqual(names(cut),[cleaned]);assert.match(cut,/6\.[01]\d seconds/);
  assert.deepEqual(names(await refusal(await project('late-start.mp4'))),[yourCar]);
 });
 test('a line across two shots is named when the second file is silent for its half',async()=>{
  const p=split(await project('whole.mp4'),4.6);
  p.assets.push({...(await project('half-line.mp4')).assets[0]!,id:'second-take'});p.timeline[1]!.assetId='second-take';
  assert.deepEqual(names(await refusal(p)),[yourCar]);
 });
 test('a pause inside a line, or line times up to 0.2 seconds loose, is accepted',async()=>{
  const p=await project('whole.mp4');Object.assign(p.script.lines[3]!,{start:5.5,end:7.18});assert.deepEqual(await check(p),[]);
  Object.assign(p.script.lines[2]!,{start:1.86,end:5.22});assert.deepEqual(await check(p),[]);
 });
 test('the start trim counts against the length of the file',async()=>{
  const p=await project('steady.mp4');p.timeline[0]!.sourceStart=2;assert.deepEqual(await check(p),[]);
  p.timeline[0]!.sourceStart=3;assert.deepEqual(names(await refusal(p)),[cleaned]);
 });
 test('a line across two shots passes when both files have sound and is refused when the second has none',async()=>{
  const p=split(await project('whole.mp4'),4.6);assert.deepEqual(await check(p),[]);
  const quiet=(await project('no-audio.mp4')).assets[0]!;p.assets.push({...quiet,id:'second-take'});p.timeline[1]!.assetId='second-take';
  const message=await refusal(p);assert.deepEqual(names(message),[yourCar,cleaned]);assert.match(message,/second-take has no sound/);
 });
});
