import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import colour from '../examples/defined-detail-colour.json' with {type:'json'};
import {exactVoiceIdentityFindings,projectSchema,recordingIdentity,reviewStatus,stageHash,type Project} from '../src/project.ts';
import {fileDigest} from '../src/io.ts';
import {approvalRefusal} from '../web/refusals.ts';

const cli=fileURLToPath(new URL('../src/cli.ts',import.meta.url)),tsx=import.meta.resolve('tsx');
const adam=taxi.voice.voiceId,url='https://example.com/read.wav',record='https://example.com/read-record.json';
const evidence=(method='library',voice=adam)=>['--method',method,'--voice-id',voice,'--record',record];
// Dummy recordings: only their bytes differ. The length comes from a stand-in, so ffprobe is not needed here.
async function using(p:unknown,work:(t:{run:(...args:string[])=>Promise<{code:number;stdout:string;stderr:string}>;attach:(file:string,...flags:string[])=>Promise<Project>;saved:()=>Promise<Project>;text:()=>Promise<string>})=>Promise<void>):Promise<void>{
 const dir=await mkdtemp(path.join(tmpdir(),'videobase-voice-'));
 try{
  const file=path.join(dir,'project.json'),probe=path.join(dir,'probe');
  await writeFile(file,JSON.stringify(p));await writeFile(probe,'#!/bin/sh\necho 6.5\n',{mode:0o755});
  for(const name of ['one','two'])await writeFile(path.join(dir,name+'.wav'),'dummy audio '+name);
  const run=(command:string,...args:string[])=>promisify(execFile)(process.execPath,['--import',tsx,cli,command,'project.json',...args],{cwd:dir,env:{...process.env,FFPROBE_PATH:probe}}).then(r=>({code:0,...r}),(e:{code:number;stdout:string;stderr:string})=>e);
  const saved=async()=>projectSchema.parse(JSON.parse(await readFile(file,'utf8')));
  await work({run:run as never,saved,text:()=>readFile(file,'utf8'),attach:async(name,...flags)=>{const r=await run('attach-voice',name+'.wav',url,...flags);assert.equal(r.code,0,r.stderr);return saved();}});
 }finally{await rm(dir,{recursive:true,force:true});}
}
const passes=(p:Project)=>!exactVoiceIdentityFindings(p).length;

describe('evidence of who made the narrator recording',{concurrency:4},()=>{
 test('Taxi can take its recording with evidence tied to that file, and it is not an approval',()=>using(taxi,async({attach})=>{
  const p=await attach('one',...evidence());
  assert.deepEqual(p.voice.recordingProvenance,{method:'library',referenceVoiceId:adam,reportUrl:record,recordingSHA256:fileDigest(Buffer.from('dummy audio one'))});
  assert.ok(passes(p));assert.equal(recordingIdentity(p).state,'matching');
  assert.deepEqual(p.reviews,[]);assert.equal(await reviewStatus(p,'voice'),'pending');
  assert.match((await approvalRefusal(p,'voice',()=>0,()=>false))!,/Listen to the business recording/);
 }));
 test('a different file loses the old evidence, and the same file keeps it',()=>using(taxi,async({attach})=>{
  const first=await attach('one',...evidence('existing-recording'));assert.ok(passes(first));
  assert.deepEqual((await attach('one')).voice.recordingProvenance,first.voice.recordingProvenance);
  const next=await attach('two');
  assert.equal(next.voice.recordingProvenance,undefined);assert.ok(!passes(next));assert.equal(recordingIdentity(next).state,'missing');
 }));
 test('import-asset clears what described the old recording, unless the file is the same',()=>using(taxi,async({attach,run,saved})=>{
  const first=await attach('one',...evidence());
  assert.equal((await run('import-asset','brand-voice','one.wav')).code,0);assert.deepEqual(await saved(),first);
  const r=await run('import-asset','brand-voice','two.wav');assert.equal(r.code,0,r.stderr);assert.match(r.stdout,/attach-voice/);
  const {voice}=await saved();assert.ok(!passes(await saved()));
  assert.deepEqual([voice.recordingProvenance,voice.recordingUrl,voice.recordingDuration,voice.recordingScriptHash],[undefined,undefined,undefined,undefined]);
 }));
 test('new evidence makes an earlier listening approval out of date',()=>using(taxi,async({attach})=>{
  const p=await attach('one');
  p.reviews.push({stage:'voice',inputHash:await stageHash(p,'voice'),decision:'approved',reviewer:'Test reviewer',at:new Date().toISOString(),note:'Test fixture only.',evidence:['Fixture']});
  assert.equal(await reviewStatus(p,'voice'),'approved');
  p.voice.recordingProvenance={method:'library',referenceVoiceId:adam,reportUrl:record,recordingSHA256:'a'.repeat(64)};
  assert.equal(await reviewStatus(p,'voice'),'stale');
 }));
 for(const [name,flags,state] of [['no evidence',[],'missing'],['a recreation',evidence('reference-recreation'),'recreated'],['another library voice',evidence('library','another-voice'),'different'],['a person',['--method','human-recording','--record',record],'different']] as const)
  test(`${name} attaches but does not pass`,()=>using(taxi,async({attach})=>{const p=await attach('one',...flags);assert.equal(recordingIdentity(p).state,state);assert.ok(!passes(p));}));
 test('incomplete or unusable evidence is refused in plain words and changes nothing',()=>using(taxi,async({run,text})=>{
  const before=await text();
  for(const [flags,why] of [
   [['--voice-id',adam],/--method/],[['--method','library','--record',record],/--voice-id/],[['--method','library','--voice-id',' ','--record',record],/--voice-id/],
   [['--method','library','--voice-id',adam],/--record/],[['--method','official','--voice-id',adam,'--record',record],/library, existing-recording, reference-recreation or human-recording/],
   [['--method','library','--voice-id',adam,'--record','http://example.com/a'],/https:\/\//],[['--methd','library'],/--methd/],
   [['library',adam,record],/--method, --voice-id and --record/]
  ] as const){const r=await run('attach-voice','one.wav',url,...flags);assert.equal(r.code,1,flags.join(' '));assert.match(r.stderr,why);assert.equal(await text(),before);}
 }));
 test('evidence that does not name this exact file, or has no record, does not pass',()=>using(taxi,async({attach})=>{
  const p=await attach('one',...evidence()),e=p.voice.recordingProvenance!;
  for(const change of [{recordingSHA256:undefined},{recordingSHA256:'b'.repeat(64)},{reportUrl:undefined}]){p.voice.recordingProvenance={...e,...change};assert.ok(!passes(p));assert.equal(recordingIdentity(p).state,'missing');}
 }));
 test('the supplied recreation is still called one, and naming its file keeps its reference hash and model',()=>{
  const p=projectSchema.parse(structuredClone(colour)),before=p.voice.recordingProvenance!;assert.equal(recordingIdentity(p).state,'recreated');
  const sha=fileDigest(Buffer.from('dummy audio one'));p.assets.find(a=>a.id==='brand-voice')!.sha256=sha;
  return using(p,async({attach})=>{
   assert.deepEqual((await attach('one',...evidence('reference-recreation'))).voice.recordingProvenance,{...before,reportUrl:record,recordingSHA256:sha});
   // Another voice's reference hash and model do not describe this one.
   assert.deepEqual((await attach('one',...evidence('reference-recreation','another-voice'))).voice.recordingProvenance,{method:'reference-recreation',referenceVoiceId:'another-voice',reportUrl:record,recordingSHA256:sha});
   assert.equal((await attach('two')).voice.recordingProvenance,undefined);
  });
 });
});
