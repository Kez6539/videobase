import test from 'node:test';
import assert from 'node:assert/strict';
import colour from '../examples/defined-detail-colour.json' with {type:'json'};
import interior from '../examples/defined-detail.json' with {type:'json'};
import {closingCopy,promptPack} from '../src/creative.ts';
import {projectSchema,type Project} from '../src/project.ts';
import {newDraft,ownVoice} from '../web/drafts.ts';

const supplied=projectSchema.parse(interior);
const detailing=():Project=>projectSchema.parse(structuredClone(colour));
const detailingWords=/\b(cars?|vehicles?|bonnet|paint\w*|water|foam|reflections?|clean\w*|wash\w*|detailing|detailer|Defined Detail|Telford|Adam)\b/i;
function telecoms():Project{
 const p=newDraft(supplied,'Signal Yard','Business mobiles',[]);
 Object.assign(p.brief,{audience:'Office managers with ten phones',problem:'Nobody knows who has which phone.',promise:'One bill for every business phone',action:'Ask for a quote',proof:[{claim:'Signal Yard puts every phone on one bill.',source:'https://signalyard.example/billing'}]});
 Object.assign(p.brand,{headline:'One bill. Every phone.',cta:'Ask for a quote',destination:'signalyard.example'});
 const c=p.creative!,x=c.concepts[0]!;
 Object.assign(c,{audienceRecognition:'A drawer of old phones nobody will own up to',continuity:'The same grey desk',selectedId:x.id,selectionReason:'Every office has the drawer'});
 Object.assign(x,{title:'The drawer',firstFrame:'Two colleagues at a desk drawer that will not shut',premise:'They find forty phones',punchline:'That one is still ringing.',serviceConnection:'Nobody is keeping track',visualPayoff:'One tidy bill',risk:'The drawer looks staged',recommendation:'develop',dialogue:[
  {speaker:'Ann',text:'Whose are these?',performance:'Sincere.',start:.5,end:2},{speaker:'Bob',text:'That one is still ringing.',performance:'Flat.',start:3,end:5}]});
 p.script.lines=structuredClone(x.dialogue);
 c.coverage=[{id:'process',role:'process',description:'Phones sorted and labelled.',duration:4,reference:'The same grey desk'},{id:'result',role:'result',description:'One page on a clear desk.',duration:4,reference:'The same grey desk'}];
 c.spokenClose.action='Ask for a quote';p.script.closingCopy=closingCopy(c);p.script.closingDelivery='Dry and unhurried.';
 return projectSchema.parse(p);
}
const compiled=(p:Project)=>{const pack=promptPack(p);return {pack,text:JSON.stringify(pack)};};

test('telecoms and detailing directions each describe their own business',()=>{
 const phones=telecoms(),car=detailing(),a=compiled(phones),b=compiled(car);
 assert.doesNotMatch(a.text,detailingWords);
 for(const [p,{pack}] of [[phones,a],[car,b]] as const){
  for(const l of p.script.lines)assert.ok(pack.scene.includes(l.speaker+' ('+l.start+'-'+l.end+'s): "'+l.text+'" Direction: '+l.performance));
  for(const words of [p.brief.product,p.brief.problem,p.brief.tone,...new Set(p.script.lines.map(l=>l.speaker))])assert.ok(pack.scene.includes(words),words);
  for(const [i,s] of p.creative!.coverage.entries()){
   assert.ok(pack.coverage[i]!.prompt.includes(s.description));assert.ok(pack.coverage[i]!.prompt.includes(p.brief.product));
   assert.ok(pack.assembly.requirements.some(r=>r.includes(s.description)));
  }
  assert.equal(pack.voice.text,p.script.closingCopy);
  assert.ok(pack.voice.direction.includes(p.script.closingDelivery));assert.ok(pack.voice.direction.includes(p.voice.direction));
 }
 assert.match(b.pack.scene,/sports coupe is so covered in brown road grime/);
 assert.match(b.pack.coverage[0]!.prompt,/water physically removes foam and road grime/);
 assert.match(b.pack.coverage[1]!.prompt,/spotless blue sports coupe/);
 assert.equal(b.pack.voice.pronunciation['Telford'],'TEL-fuhd');assert.equal(b.pack.voice.referenceVoiceId,car.voice.voiceId);
});
test('the framing follows the number of people who speak',()=>{
 const p=telecoms(),lines=p.creative!.concepts[0]!.dialogue;
 lines.push({speaker:'Cal',text:'It is mine.',performance:'Quiet.',start:6,end:7});p.script.lines=structuredClone(lines);
 assert.match(promptPack(p).scene,/Keep Ann, Bob, Cal and the subject/);
 lines.length=1;p.script.lines=structuredClone(lines);const alone=promptPack(p).scene;
 assert.match(alone,/Keep Ann and/);assert.doesNotMatch(alone,/two-shot|both/);
});
test('a new draft has no narrator chosen and no words from the advert it starts from',()=>{
 const p=newDraft(supplied,'Signal Yard','Business mobiles',[]);
 projectSchema.parse(JSON.parse(JSON.stringify(p)));
 assert.equal(p.voice.referenceName,'');assert.equal(p.voice.voiceId,'');assert.equal(p.voice.referenceUrl,undefined);
 assert.ok(p.voice.auditions.length&&p.voice.auditions.every(a=>!a.selected),'the casting previews stay, unselected');
 assert.doesNotMatch(JSON.stringify([p.brief,p.brand,p.script,p.creative,p.voice.direction,p.voice.auditions.map(a=>a.script)]),detailingWords);
 assert.match(promptPack(telecoms()).voice.direction,/No narrator has been chosen/);
});
test('a second advert for the supplied business also starts with no narrator',()=>{
 const p=newDraft(supplied,supplied.brief.business,'Interior detailing',[]);
 assert.deepEqual(p.voice,newDraft(supplied,'Signal Yard','Business mobiles',[]).voice);
});
test('a project file that names the same narrator on purpose keeps it',()=>{
 for(const own of [{auditions:[]},{requireExactSelectedVoice:true}]){
  const p=telecoms();p.voice={...structuredClone(supplied.voice),direction:'My own notes',...own};p.voice.auditions.forEach(a=>a.selected=false);
  const before=structuredClone(p);ownVoice(p,supplied);
  assert.equal(p.voice.voiceId,before.voice.voiceId);assert.equal(p.voice.referenceName,before.voice.referenceName);assert.equal(p.voice.referenceUrl,before.voice.referenceUrl);
 }
});
test('a draft saved with the copied voice is put right, and choices the writer made are kept',()=>{
 const old=telecoms();old.voice=structuredClone(supplied.voice);old.voice.auditions.forEach(a=>a.selected=false);
 ownVoice(old,supplied);assert.deepEqual(old.voice,telecoms().voice);
 const chosen=telecoms();chosen.voice=structuredClone(supplied.voice);chosen.voice.direction='My own notes';
 ownVoice(chosen,supplied);assert.equal(chosen.voice.voiceId,supplied.voice.voiceId);assert.equal(chosen.voice.direction,'My own notes');
 const recorded=telecoms();recorded.voice={...structuredClone(supplied.voice),recordingAsset:'read'};const before=structuredClone(recorded);
 ownVoice(recorded,supplied);assert.deepEqual(recorded,before);
 const own=structuredClone(supplied);ownVoice(own,supplied);assert.deepEqual(own,supplied);
});
