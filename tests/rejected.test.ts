import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import visual from '../examples/defined-detail-colour-visual.json' with {type:'json'};
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import {promptPack} from '../src/creative.ts';
import {audit,projectSchema,stageHash,type Project} from '../src/project.ts';
import {projectStatus} from '../web/status.ts';

const rejected=()=>projectSchema.parse(structuredClone(visual));
const captionLed=()=>{const p=rejected();p.id='caption-led-x1';p.status='development';p.brief.format='caption-led';return p;};
const acted=()=>projectSchema.parse(structuredClone(taxi));
const run=(...args:string[])=>promisify(execFile)(process.execPath,['--import','tsx','src/cli.ts',...args]).then(r=>({code:0,...r}),(e:{code:number;stdout:string;stderr:string})=>e);

describe('filming directions',{concurrency:3},()=>{
 test('the command refuses the rejected cut and says why',async()=>{
  const {code,stdout,stderr}=await run('prompt-pack','examples/defined-detail-colour-visual.json');
  assert.equal(code,1);assert.equal(stdout,'');
  assert.match(stderr,/Rejected by Keiron: no talking and no comedy/);assert.match(stderr,/requires an acted comedy exchange/);
 });
 test('the command still compiles the taxi',async()=>{
  const {code,stdout}=await run('prompt-pack','examples/defined-detail-taxi.json');
  assert.equal(code,0);assert.match(JSON.parse(stdout).scene,/One continuous medium shot/);
 });
 test('the command still compiles a caption-led project that was asked for',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'videobase-directions-'));
  try{
   const file=path.join(dir,'project.json');await writeFile(file,JSON.stringify(captionLed()));
   const {code,stdout}=await run('prompt-pack',file);
   assert.equal(code,0);assert.match(JSON.parse(stdout).scene,/Caption-led opening still/);
  }finally{await rm(dir,{recursive:true,force:true});}
 });
 test('rejection and the wrong format each refuse on their own',()=>{
  const turnedDown=acted();turnedDown.status='rejected';assert.throws(()=>promptPack(turnedDown),/no reason is marked in its file/);
  turnedDown.preview.animaticNote='Rejected by Keiron: the voice is too fast';assert.throws(()=>promptPack(turnedDown),/the voice is too fast\. Keep it to compare/);
  const swapped=captionLed();swapped.brief.format='acted-comedy';assert.throws(()=>promptPack(swapped),/requires an acted comedy exchange/);
  const noIdeas=rejected();delete noIdeas.creative;assert.throws(()=>promptPack(noIdeas),/Rejected by Keiron/);
 });
 test('an acted brief with one speaker asks for a second, not for fewer captions',()=>{
  const p=acted();p.script.lines=p.script.lines.map(l=>({...l,speaker:'Ann'}));p.creative!.concepts[0]!.dialogue=structuredClone(p.script.lines);
  assert.throws(()=>promptPack(p),/^Error: This brief requires an acted comedy exchange\. Write lines for at least two characters\.$/);
 });
 test('the full check names each fault once',async()=>{
  const codes=(await audit(rejected())).map(f=>f.code);
  for(const code of ['project-rejected','brief-format'])assert.equal(codes.filter(c=>c===code).length,1,code);
 });
});

const approveFinal=async(p:Project)=>{p.reviews.push({stage:'final',inputHash:await stageHash(p,'final'),decision:'approved',reviewer:'Test reviewer',at:new Date().toISOString(),note:'Test fixture only.',evidence:['Fixture']});};
test('each status has its own words, and only a current final approval reads as approved',async()=>{
 const p=acted(),label=async()=>(await projectStatus(p)).label;
 assert.equal(await label(),'In review');
 p.status='development';assert.equal(await label(),'In development');
 p.status='approved';assert.equal(await label(),'Approval not current');assert.match((await projectStatus(p)).reason!,/no current final approval/);
 await approveFinal(p);assert.deepEqual(await projectStatus(p),{label:'Approved'});
 p.brand.headline+=' Changed';assert.equal(await label(),'Approval not current');
 p.status='rejected';await approveFinal(p);assert.equal(await label(),'Rejected');assert.match((await projectStatus(p)).reason!,/no reason is marked/);
 assert.deepEqual(await projectStatus(rejected()),{label:'Rejected',reason:visual.preview.animaticNote});
});
