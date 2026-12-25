import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import {projectSchema,reviewStatus,stageHash,type Project,type Review,type Stage} from '../src/project.ts';

const fresh=()=>projectSchema.parse(structuredClone(taxi));
const revised=()=>{const p=fresh();p.script.premise+=' Revised.';return p;};
const ago=(minutes:number)=>new Date(Date.now()-minutes*60_000).toISOString();
const decide=async(p:Project,stage:Stage,decision:Review['decision'],at:string,note='Test fixture only.'):Promise<Review>=>({stage,inputHash:await stageHash(p,stage),decision,reviewer:'Test reviewer',at,note,evidence:['Fixture']});
async function using(p:Project,work:(send:(reviews:Review[],projectId?:string)=>Promise<{code:number;stdout:string;stderr:string}>,saved:()=>Promise<Project>,text:()=>Promise<string>)=>Promise<void>):Promise<void>{
 const dir=await mkdtemp(path.join(tmpdir(),'videobase-receipt-'));
 try{
  const file=path.join(dir,'project.json'),receipt=path.join(dir,'reviews.json');await writeFile(file,JSON.stringify(p));
  await work(async(reviews,projectId=p.id)=>{
   await writeFile(receipt,JSON.stringify({projectId,reviews}));
   return promisify(execFile)(process.execPath,['--import','tsx','src/cli.ts','import-review',file,receipt]).then(r=>({code:0,...r}),(e:{code:number;stdout:string;stderr:string})=>e);
  },async()=>projectSchema.parse(JSON.parse(await readFile(file,'utf8'))),()=>readFile(file,'utf8'));
 }finally{await rm(dir,{recursive:true,force:true});}
}

describe('importing a review receipt',{concurrency:3},()=>{
 test('the current decision goes in and the older one is listed with its reason',async()=>{
  const old=await decide(fresh(),'script','changes',ago(20)),now=await decide(revised(),'script','approved',ago(10));
  await using(revised(),async(send,saved)=>{
   const {code,stdout,stderr}=await send([old,now]);assert.equal(code,0,stderr);
   assert.deepEqual((await saved()).reviews,[now]);assert.equal(await reviewStatus(await saved(),'script'),'approved');
   assert.match(stdout,/Imported 1 review decision\b/);assert.ok(stdout.includes(`script, approved, ${now.at}`));
   assert.match(stdout,/Skipped 1/);assert.ok(stdout.includes(`script, changes, ${old.at}: made on a different version of the advert`));
  });
 });
 test('the same receipt twice stores each decision once and leaves the file alone',async()=>{
  const old=await decide(fresh(),'script','changes',ago(20)),now=await decide(revised(),'script','approved',ago(10));
  await using(revised(),async(send,saved,text)=>{
   await send([old,now,now]);assert.deepEqual((await saved()).reviews,[now]);const before=await text();
   const {code,stdout}=await send([old,now]);assert.equal(code,0);assert.match(stdout,/Nothing new to import/);assert.equal(await text(),before);
  });
 });
 test('history the project already holds is not reported as skipped',async()=>{
  const old=await decide(fresh(),'script','changes',ago(20)),now=await decide(revised(),'script','approved',ago(10)),p=revised();p.reviews=[old];
  await using(p,async(send,saved)=>{
   const {code,stdout,stderr}=await send([old,now]);assert.equal(code,0,stderr);assert.doesNotMatch(stdout,/Skipped/);assert.deepEqual((await saved()).reviews,[old,now]);
  });
 });
 test('a second decision on the same version is imported with the first, and the later one counts',async()=>{
  const first=await decide(fresh(),'script','approved',ago(20)),second=await decide(fresh(),'script','changes',ago(10));
  await using(fresh(),async(send,saved)=>{
   assert.equal((await send([second,first])).code,0);assert.equal((await saved()).reviews.length,2);assert.equal(await reviewStatus(await saved(),'script'),'changes');
  });
 });
 test('undoing a revision does not bring its old approval back',async()=>{
  const old=await decide(fresh(),'script','approved',ago(20)),later=await decide(revised(),'script','changes',ago(10)),brief=await decide(fresh(),'brief','approved',ago(5));
  await using(fresh(),async(send,saved)=>{
   const {code,stdout,stderr}=await send([old,later,brief]);assert.equal(code,0,stderr);
   assert.deepEqual((await saved()).reviews,[brief]);assert.equal(await reviewStatus(await saved(),'script'),'pending');
   assert.ok(stdout.includes(`script, approved, ${old.at}: a later decision was made on a different version`));
  });
  const p=fresh();p.reviews=[later];
  await using(p,async(send,saved,text)=>{const before=await text();assert.equal((await send([old])).code,1);assert.equal(await text(),before);});
 });
 test('says when the newest feedback did not reach this file, even if another stage did',async()=>{
  const brief=await decide(fresh(),'brief','approved',ago(30)),old=await decide(fresh(),'script','approved',ago(20)),now=await decide(revised(),'script','changes',ago(10));
  for(const held of [[],[brief],[brief,old]]){
   const p=fresh();p.reviews=held;
   await using(p,async(send)=>{
    const {code,stdout,stderr}=await send([brief,old,now]);assert.equal(code,0,stderr);
    assert.match(stdout,/The newest decision on script is not in this project file\.[^]*use Export project there/);assert.doesNotMatch(stdout,/already has the current decisions/);
   });
  }
  const p=revised();p.reviews=[now];
  await using(p,async(send)=>assert.doesNotMatch((await send([old,now])).stdout,/newest decision/));
 });
 test('a refusal gives the reason even when the project already holds the old decision',async()=>{
  const old=await decide(fresh(),'script','approved',ago(20)),p=revised();p.reviews=[old];
  await using(p,async(send)=>{const {code,stderr}=await send([old]);assert.equal(code,1);assert.ok(stderr.includes(`script, approved, ${old.at}: made on a different version`));});
 });
 test('refuses another project, a future date and a receipt with nothing current, and changes nothing',async()=>{
  const now=await decide(revised(),'script','approved',ago(10)),old=await decide(fresh(),'script','approved',ago(20));
  const future=await decide(revised(),'brief','approved',ago(-60)),oldFuture=await decide(fresh(),'script','changes',ago(-60));
  await using(revised(),async(send,_,text)=>{
   const before=await text();
   for(const [reviews,id,why] of [[[now],'another-advert',/different project/],[[now,future],undefined,/in the future/],[[now,oldFuture],undefined,/in the future/],[[old],undefined,/Nothing in this receipt is current[^]*script, approved[^]*different version/],[[],undefined,/No review decisions/]] as const){
    const {code,stdout,stderr}=await send([...reviews],id);assert.equal(code,1);assert.equal(stdout,'');assert.match(stderr,why);assert.equal(await text(),before);
   }
  });
 });
});
