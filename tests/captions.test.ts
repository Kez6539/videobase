import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import property from '../examples/defined-detail.json' with {type:'json'};
import colour from '../examples/defined-detail-colour.json' with {type:'json'};
import visual from '../examples/defined-detail-colour-visual.json' with {type:'json'};
import {audit,candidateCoverage,digest,generationBlockers,projectSchema,type Project} from '../src/project.ts';
import {loadProject,saveJson} from '../src/io.ts';
import {canRender,ffmpeg,vb} from './tiny.ts';

// The example with a made-up read of its closing words.
async function read(seconds=5.6,from:unknown=taxi):Promise<Project>{
 const p=projectSchema.parse(structuredClone(from));
 p.assets=[...p.assets.filter(a=>a.id!=='brand-voice'),{id:'brand-voice',path:'voice.wav',kind:'audio',sha256:'a'.repeat(64)}];
 Object.assign(p.voice,{recordingAsset:'brand-voice',recordingDuration:seconds,recordingScriptHash:await digest(p.script.closingCopy)});
 return p;
}
const codes=['caption-words','caption-timing','narration-timing'];
const faults=(p:Project)=>candidateCoverage(p).filter(f=>codes.includes(f.code));
const cues=(p:Project,kind='dialogue')=>p.script.captions.filter(c=>c.kind===kind);
// Refused as a finished film, but only a note in the audit and no new bar on a paid request.
async function refused(p:Project,code:string,why:RegExp){
 const found=faults(p);assert.deepEqual(found.map(f=>[f.code,f.level]),[[code,'block']]);assert.match(found[0]!.message,why);
 assert.deepEqual((await audit(p)).filter(f=>codes.includes(f.code)),found.map(f=>({...f,level:'note'})));
 assert.ok(!(await generationBlockers(p)).includes(found[0]!.message));
}

describe('captions for the conversation',()=>{
 test('the supplied adverts pass, including split captions and Taxi’s caption held to 7.60',async()=>{
  for(const p of [await read(),await read(5.6,property),await read(5.36,colour),await read(5.36,visual)]){
   assert.deepEqual(faults(p),[]);assert.ok(!(await audit(p)).some(f=>codes.includes(f.code)));
  }
  assert.equal(cues(await read()).at(-1)!.end,7.6);
 });
 test('wrong words are refused from the first line that differs',async()=>{
  const p=await read();for(const c of cues(p))c.text='Wrong words';await refused(p,'caption-words',/Your car's ready\./);
  const q=await read();cues(q)[2]!.text='What about your van?';await refused(q,'caption-words',/What about your car\?.*4\.02/);
 });
 test('missing captions are refused, whether one or all',async()=>{
  const p=await read();p.script.captions=cues(p,'narration');await refused(p,'caption-words',/no captions/);
  const q=await read();q.script.captions=q.script.captions.filter(c=>c.text!=="I'll get a taxi.");await refused(q,'caption-words',/I'll get a taxi\./);
 });
 test('a caption nobody says is refused',async()=>{
  const p=await read();p.script.captions.push({kind:'dialogue',text:'Lovely.',start:8,end:8.4});await refused(p,'caption-words',/Lovely\./);
  const q=await read(5.36,visual);q.script.captions.push({kind:'dialogue',text:'Hello.',start:4,end:5});await refused(q,'caption-words',/Hello\./);
 });
 test('a caption away from its line is refused and names the line',async()=>{
  for(const [i,start,end] of [[3,9,10],[3,5,7],[3,6.5,7.6],[3,5.7,6.2],[0,0,3],[3,5.7,19]] as const){
   const p=await read();Object.assign(cues(p)[i]!,{start,end});await refused(p,'caption-timing',new RegExp(taxi.script.lines[i]!.text));
  }
  const p=await read();[cues(p)[0]!,cues(p)[1]!].forEach((c,i)=>Object.assign(c,i?{start:0,end:1.5}:{start:1.86,end:3.3}));await refused(p,'caption-words',/Your car's ready\./);
 });
 test('every split caption must sit in its line',async()=>{
  const p=await read(5.6,property);Object.assign(cues(p)[4]!,{start:7,end:8});await refused(p,'caption-timing',/It's my car\./);
  const q=await read(5.6,property);cues(q).slice(0,3).forEach((c,i)=>Object.assign(c,{start:i*.3,end:i*.3+.3}));await refused(q,'caption-timing',/Lived-in\./);
 });
 test('a caption too brief to read is refused, whole or split',async()=>{
  const p=await read();Object.assign(cues(p)[0]!,{start:.45,end:.47});await refused(p,'caption-timing',/Your car's ready\./);
  const q=await read(),last=cues(q)[3]!;q.script.captions.push({kind:'dialogue',text:'had it cleaned.',start:6.9,end:6.98});Object.assign(last,{text:"I've just",end:5.75});
  await refused(q,'caption-timing',/I've just had it cleaned\./);
 });
 test('a wrong currency or a lost percent sign is a wrong word',async()=>{
  for(const [line,caption] of [['It cost £20.','It cost $20.'],['It cost £20.','It cost 20.'],['Save 50% today.','Save 50 today.']] as const){
   const p=await read();p.script.lines[3]!.text=line;cues(p)[3]!.text=line.toUpperCase();assert.deepEqual(faults(p),[]);
   cues(p)[3]!.text=caption;await refused(p,'caption-words',/5\.70/);
  }
 });
 test('case, punctuation, curly apostrophes and one caption over two lines are accepted',async()=>{
  const p=await read();cues(p)[0]!.text='YOUR CAR’S\nREADY';assert.deepEqual(faults(p),[]);
  const [a,b]=cues(p);a!.text+=' '+b!.text;a!.end=b!.end;p.script.captions=p.script.captions.filter(c=>c!==b);assert.deepEqual(faults(p),[]);
 });
});

describe('captions for the narrator',()=>{
 test('captions over the jokes, or after a shorter read has ended, are refused',async()=>{
  const p=await read();cues(p,'narration').forEach((c,i)=>Object.assign(c,{start:i*.3,end:i*.3+.3}));await refused(p,'narration-timing',/13\.80 to 19\.40.*Defined Detail\./);
  const q=await read(4);await refused(q,'narration-timing',/13\.80 to 17\.80 seconds: “Message us to book\.”/);
 });
 test('captions in the wrong order are refused',async()=>{
  const p=await read();const [a,b]=cues(p,'narration');[a!.start,a!.end,b!.start,b!.end]=[b!.start,b!.end,a!.start,a!.end];
  await refused(p,'narration-timing',/Car cleaning/);
 });
 test('captions that flash past at the start of the recording are refused',async()=>{
  const p=await read();cues(p,'narration').forEach((c,i)=>Object.assign(c,{start:13.8+i*.1,end:13.9+i*.1}));await refused(p,'narration-timing',/Message us to book\./);
 });
 test('planned captions are left alone until there is a recording',()=>{
  const p=projectSchema.parse(structuredClone(taxi));for(const c of cues(p,'narration'))c.end+=20;assert.deepEqual(faults(p),[]);
 });
});

describe('attaching a read of a different length',{skip:canRender?false:'needs FFmpeg and FFprobe'},()=>{
 let root:string;const file=()=>path.join(root,'project.json'),url='https://example.com/read.wav';
 const attach=async(name:string)=>{const r=await vb(root,'attach-voice',path.join(root,name),url);assert.equal(r.code,0,r.stderr);return {said:r.stdout,p:await loadProject(file())};};
 before(async()=>{
  root=await mkdtemp(path.join(tmpdir(),'videobase-captions-'));
  await Promise.all([4,7].map(d=>promisify(execFile)(ffmpeg,['-v','error','-y','-f','lavfi','-i','sine=d='+d,path.join(root,d+'.wav')])));
 });
 after(()=>rm(root,{recursive:true,force:true}));
 test('moves the narrator captions, marks them estimated, and keeps times later set by ear',async()=>{
  await saveJson(file(),taxi);const {p,said}=await attach('4.wav');
  assert.deepEqual(cues(p,'narration').map(({text,start,end,estimated})=>[text,start,end,estimated]),[
   ['Defined Detail.',13.8,14.69,true],['Car cleaning and detailing in Telford.',14.84,16.69,true],['Message us to book.',16.91,17.8,true]]);
  assert.deepEqual(cues(p),taxi.script.captions.filter(c=>c.kind==='dialogue'));assert.deepEqual(faults(p),[]);
  assert.match(said,/3 narrator captions/);assert.match((await audit(p)).find(f=>f.code==='narration-estimated')!.message,/Message us to book\./);
  for(const c of cues(p,'narration'))delete c.estimated;cues(p,'narration')[0]!.end=14.5;await saveJson(file(),p);
  const again=await attach('4.wav');assert.deepEqual(again.p.script,p.script);assert.doesNotMatch(again.said,/narrator caption/);
  const longer=await attach('7.wav');assert.equal(cues(longer.p,'narration').at(-1)!.end,20.8);assert.ok(cues(longer.p,'narration').every(c=>c.estimated));
 });
 test('attaching the same file again repairs captions that fall outside it',async()=>{
  await saveJson(file(),taxi);const {p}=await attach('7.wav');cues(p,'narration').forEach((c,i)=>Object.assign(c,{start:i*.3,end:i*.3+.3}));await saveJson(file(),p);
  const fixed=(await attach('7.wav')).p;assert.deepEqual(faults(fixed),[]);assert.equal(cues(fixed,'narration')[0]!.start,13.8);
 });
 test('attaching again repairs captions in the wrong order or with a mistyped time, and the project still opens',async()=>{
  for(const spoil of [(c:ReturnType<typeof cues>)=>{[c[0]!.start,c[0]!.end,c[1]!.start,c[1]!.end]=[15.2,17.7,13.8,15];},(c:ReturnType<typeof cues>)=>{c[2]!.end=1920;}]){
   await saveJson(file(),taxi);const {p}=await attach('7.wav');spoil(cues(p,'narration'));assert.equal(faults(p).length,1);await saveJson(file(),p);
   const fixed=cues((await attach('7.wav')).p,'narration');assert.deepEqual(faults(await loadProject(file())),[]);
   assert.ok(fixed.every(c=>c.end-c.start>1));assert.equal(fixed[0]!.start,13.8);assert.equal(fixed.at(-1)!.end,20.8);
  }
 });
 test('a render is refused with the caption fault in plain words',async()=>{
  const p=(await read());for(const c of cues(p))c.text='Wrong words';await saveJson(file(),p);
  const r=await vb(root,'render','reels','candidate');assert.equal(r.code,1);assert.match(r.stderr,/captions do not match the script/);
 });
});
