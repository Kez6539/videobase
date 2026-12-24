import test from 'node:test';
import assert from 'node:assert/strict';
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import {creativeAudit,emptyCreative,promptPack} from '../src/creative.ts';
import {audit,projectSchema,type Project} from '../src/project.ts';
import {briefFields,editBrief} from '../web/brief.ts';
import {briefRefusal} from '../web/refusals.ts';

const make=():Project=>projectSchema.parse(structuredClone(taxi));
const second={claim:'Open six days a week.',source:'https://example.com/hours'};
const two=():Project=>{const p=make();p.brief.proof.push({...second});return p;};
// The form as it is drawn, with some boxes typed over.
const typed=(p:Project,changes:Record<string,string>={})=>(id:string)=>changes[id]??briefFields(p)[id]!;

test('editing the tone keeps every claim with its source',()=>{
 const p=two(),before=structuredClone(p.brief.proof);
 const next=editBrief(p,typed(p,{briefTone:'Warmer'}));
 assert.equal(next.brief.tone,'Warmer');assert.deepEqual(next.brief.proof,before);assert.equal(briefRefusal(next),undefined);
 assert.deepEqual({...next,brief:{...next.brief,tone:p.brief.tone}},p);
});
test('claims can be corrected, added and cleared one at a time',()=>{
 const p=two();
 const added=editBrief(p,typed(p,{'briefClaim-2':'Insured.','briefSource-2':'https://example.com/insured','briefClaim-0':'Corrected.'}));
 assert.deepEqual(added.brief.proof,[{claim:'Corrected.',source:p.brief.proof[0]!.source},second,{claim:'Insured.',source:'https://example.com/insured'}]);
 assert.deepEqual(editBrief(p,typed(p,{'briefClaim-0':'','briefSource-0':' '})).brief.proof,[second]);
});
test('half a claim is refused by name instead of dropped',()=>{
 const p=two();
 assert.match(briefRefusal(editBrief(p,typed(p,{'briefSource-1':''})))!,/“Open six days a week\.” a public source address/);
 assert.match(briefRefusal(editBrief(p,typed(p,{'briefClaim-0':''})))!,/Write the claim that https:\/\/www/);
});
test('an unwritten brief shows empty boxes and can be saved in parts',()=>{
 const p=make();p.brief.audience='[Write the audience]';p.brand.cta='[Choose one action]';
 assert.equal(briefFields(p)['briefAudience'],'');
 const next=editBrief(p,typed(p,{briefProblem:'A new problem'}));
 assert.equal(next.brief.audience,'[Write the audience]');assert.equal(next.brand.cta,'[Choose one action]');assert.equal(next.brief.problem,'A new problem');
 assert.equal(briefRefusal(next),undefined);
 const done=make();assert.match(briefRefusal(editBrief(done,typed(done,{briefAudience:''})))!,/Fill in: Audience/);
});
test('filming directions wait for the brief, and each gap is reported once',async()=>{
 const p=make();assert.deepEqual(creativeAudit(p).filter(f=>f.level==='block'),[]);
 p.brief.audience='[Write the audience]';p.brief.proof=[];p.brand.cta='[Choose one action]';p.brand.destination=' ';
 const found=await audit(p);
 assert.match(found.find(f=>f.code==='brief-incomplete')!.message,/audience/);
 assert.match(found.find(f=>f.code==='brand-incomplete')!.message,/call to action, destination/);
 for(const code of ['brief-incomplete','brand-incomplete','proof-missing'])assert.equal(found.filter(f=>f.code===code).length,1,code);
 assert.throws(()=>promptPack(p),/audience/);
 delete p.creative;const plain=await audit(p);
 for(const code of ['brief-incomplete','brand-incomplete','proof-missing'])assert.equal(plain.filter(f=>f.code===code).length,1,code);
});
test('a new draft starts with five ideas',()=>{assert.equal(emptyCreative('Signal Yard','Business mobiles').concepts.length,5);});
test('a source with no claim is not proof',()=>{
 const p=make();p.brief.proof=[{claim:' ',source:'https://example.com/hours'}];
 assert.ok(creativeAudit(p).some(f=>f.code==='proof-missing'));
});
test('real words that start and end in brackets are not taken for a prompt',()=>{
 const p=make();p.brand.headline='[Free] cleaning [today]';
 assert.equal(briefFields(p)['brandHeadline'],p.brand.headline);assert.ok(!creativeAudit(p).some(f=>f.code==='brand-incomplete'));
});
test('a closing card too long to read is reported once, with the brief',async()=>{
 const p=make();p.brand.headline='x'.repeat(61);
 assert.ok(creativeAudit(p).some(f=>f.code==='endcard-copy'));assert.equal((await audit(p)).filter(f=>f.code==='endcard-copy').length,1);
});
