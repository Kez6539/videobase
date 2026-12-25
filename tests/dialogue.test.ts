import {test} from 'node:test';
import assert from 'node:assert/strict';
import taxi from '../examples/defined-detail-taxi.json' with {type:'json'};
import split from '../examples/defined-detail.json' with {type:'json'};
import {projectSchema,dialogueHash,digest,audit,generationBlockers,type Project} from '../src/project.ts';
import {creativeAudit} from '../src/creative.ts';
import {saveConcept,retime,type ConceptEdit} from '../src/dialogue.ts';

const fresh=():Project=>projectSchema.parse(structuredClone(taxi));
const rowsOf=(lines:Array<{speaker:string;text:string}>)=>lines.map(l=>({speaker:l.speaker,text:l.text}));
const [ready,getTaxi,yourCar,cleaned]=rowsOf(taxi.script.lines) as [Row,Row,Row,Row];
type Row={speaker:string;text:string};
function save(p:Project,rows:Row[],edit:Partial<ConceptEdit>={}){
 const x=p.creative!.concepts.find(c=>c.id==='taxi')!;
 const {title,firstFrame,premise,punchline,serviceConnection,visualPayoff,risk}=x;
 return saveConcept(p,'taxi',{title,firstFrame,premise,punchline,serviceConnection,visualPayoff,risk,...edit},rows);
}
const all=[ready,getTaxi,yourCar,cleaned];
const spoken=(p:Project)=>p.script.captions.filter(c=>c.kind==='dialogue');
const takeHash=(p:Project)=>p.assets.find(a=>a.id==='taxi-acted-scene')!.scriptHash;
const valid=(p:Project)=>projectSchema.parse(JSON.parse(JSON.stringify(p)));

test('saving the selected idea unchanged changes nothing at all',async()=>{
 const p=fresh();save(p,all);
 assert.deepEqual(p,fresh());
 assert.equal(await digest(p.script),await digest(fresh().script));
 assert.equal(await dialogueHash(p),takeHash(p));
});
test('a title-only save leaves the script, captions and line hashes alone',async()=>{
 const p=fresh();save(p,all,{title:'The taxi home'});
 assert.equal(p.creative!.concepts[0]!.title,'The taxi home');
 assert.deepEqual(p.script,fresh().script);assert.deepEqual(p.creative!.concepts[0]!.dialogue,fresh().creative!.concepts[0]!.dialogue);
 assert.equal(await dialogueHash(p),takeHash(p));
});
test('a changed situation reaches the script without replacing the separate reason it works',()=>{
 const p=fresh();save(p,all,{premise:'He came by train.'});
 assert.equal(p.script.premise,'He came by train.');assert.equal(p.script.whyFunny,fresh().script.whyFunny);
 assert.deepEqual(p.script.lines,fresh().script.lines);assert.deepEqual(p.script.captions,fresh().script.captions);
});
test('saving an idea fills in a story left blank in an older draft',async()=>{
 const p=fresh();p.script.premise='';p.script.whyFunny=' ';save(p,all);
 assert.equal(p.script.premise,p.creative!.concepts[0]!.premise);assert.equal(p.script.whyFunny,p.creative!.concepts[0]!.serviceConnection);
 assert.ok(!(await audit(p)).some(f=>f.code==='script-incomplete'));
});
test('a changed punchline is flagged and no longer matches the recorded take',async()=>{
 const p=fresh();save(p,[ready,getTaxi,yourCar,{speaker:'Owner',text:"It's far too clean."}]);
 assert.deepEqual(p.script.lines.slice(0,3),fresh().script.lines.slice(0,3));
 assert.deepEqual(spoken(p).slice(0,3),spoken(fresh()).slice(0,3));
 const last=p.script.lines[3]!;assert.equal(last.estimated,true);assert.equal(last.start,5.7);assert.ok(!last.performance.includes('stressing just'));
 assert.deepEqual(spoken(p)[3],{kind:'dialogue',text:last.text,start:last.start,end:last.end});
 assert.notEqual(await dialogueHash(p),takeHash(p));
 const finding=(await audit(p)).find(f=>f.code==='line-timing');assert.ok(finding?.message.includes("It's far too clean."));
 assert.ok(!finding!.message.includes('taxi'));
 p.generation={enabled:true,purpose:'process',tool:'mcp__codex_apps__runway_generate_video',workspaceId:1,arguments:{model:'fixture',promptText:'Fixture',duration:3,ratio:'9:16',resolution:'1080p',generateAudio:false},quote:{credits:1,checkedAt:new Date().toISOString(),source:'https://example.com/quote',notes:'Fixture only'}};
 assert.ok((await generationBlockers(p)).some(m=>m.includes('current script-bound spoken scene')));
 assert.deepEqual(p.script.captions.filter(c=>c.kind==='narration'),fresh().script.captions.filter(c=>c.kind==='narration'));
 valid(p);
});
test('an added last line is estimated after the take and the four measured lines stay',()=>{
 const p=fresh();save(p,[...all,{speaker:'Detailer',text:'Fair enough.'}]);
 assert.deepEqual(p.script.lines.slice(0,4),fresh().script.lines);assert.deepEqual(spoken(p).slice(0,4),spoken(fresh()));
 assert.equal(p.script.lines[4]!.estimated,true);assert.ok(p.script.lines[4]!.start>=6.98);
 assert.ok(!creativeAudit(p).some(f=>f.level==='block'));valid(p);
});
test('an added line that fits a measured gap goes into it',()=>{
 const p=fresh();save(p,[ready,{speaker:'Owner',text:'Lovely.'},getTaxi,yourCar,cleaned]);
 const added=p.script.lines[1]!;assert.ok(added.start>=.82&&added.end<=1.86,JSON.stringify(added));
 assert.deepEqual(p.script.lines.filter(l=>!l.estimated),fresh().script.lines);
 assert.ok(!creativeAudit(p).some(f=>f.level==='block'));
});
test('an added line with no room is reported instead of moving measured lines or being rushed',()=>{
 for(const at of [0,3]){
  const p=fresh();const rows=[...all];rows.splice(at,0,{speaker:'Owner',text:'I was only passing on my way home.'});save(p,rows);
  assert.deepEqual(p.script.lines.filter(l=>!l.estimated),fresh().script.lines);
  const added=p.script.lines[at]!;assert.ok(8/(added.end-added.start)*60<=p.policy.maxSpokenWpm);
  assert.ok(creativeAudit(p).some(f=>f.level==='block'&&f.code==='line-room'&&f.message.includes('only passing')));valid(p);
 }
});
test('a removed line takes only its own caption with it',async()=>{
 const p=fresh();save(p,[ready,getTaxi,cleaned]);
 const was=fresh();assert.deepEqual(p.script.lines,was.script.lines.filter(l=>l.text!==yourCar.text));
 assert.deepEqual(spoken(p),spoken(was).filter(c=>c.text!==yourCar.text));
 assert.notEqual(await dialogueHash(p),takeHash(p));
});
test('a moved line keeps its acting direction but not a time from the old order',async()=>{
 const p=fresh();save(p,[getTaxi,yourCar,cleaned,ready]);
 assert.deepEqual(p.script.lines.slice(0,3),fresh().script.lines.slice(1));assert.deepEqual(spoken(p).slice(0,3),spoken(fresh()).slice(1));
 const moved=p.script.lines[3]!;assert.equal(moved.estimated,true);assert.ok(moved.start>=6.98);
 assert.equal(moved.performance,fresh().script.lines[0]!.performance);
 assert.notEqual(await dialogueHash(p),takeHash(p));
});
test('a repeated line is matched by its place, so removing one keeps the other',()=>{
 const p=fresh();const yes=(start:number)=>({speaker:'Owner',text:'Yes.',performance:'At '+start,start,end:start+.4});
 const old=[yes(0),{...p.script.lines[2]!,start:1,end:2},yes(3)];
 assert.deepEqual(retime(old,rowsOf(old.slice(1)),170),old.slice(1));
});
test('estimated lines may move to make room for another, measured lines may not',()=>{
 const drafted=retime([],[ready,cleaned],170);assert.ok(drafted.every(l=>l.estimated));
 const longer=retime(drafted,[ready,yourCar,cleaned],170);
 for(const [i,l] of longer.entries())assert.ok(l.end>l.start&&(i===0||l.start>=longer[i-1]!.end));
 assert.deepEqual(longer[0],drafted[0]);assert.ok(longer.every(l=>l.estimated));
});
test('an idea that is not selected leaves the script alone',()=>{
 const p=fresh();const x=p.creative!.concepts[1]!;const before=structuredClone(x.dialogue);
 saveConcept(p,x.id,{...x,title:'Blue'},rowsOf(x.dialogue));
 assert.deepEqual(x.dialogue,before);assert.deepEqual(p.script,fresh().script);
});
test('a line split over several captions keeps all of them',()=>{
 const p=fresh();p.script.lines=structuredClone(split.script.lines);p.script.captions=structuredClone(split.script.captions) as Project['script']['captions'];
 const was=spoken(p);save(p,[...rowsOf(p.script.lines),{speaker:'Owner',text:'Right.'}]);
 assert.deepEqual(spoken(p).slice(0,was.length),was);assert.equal(spoken(p).length,was.length+1);
});
test('adding an opening line and taking it out again leaves the script as it was',()=>{
 const p=fresh();save(p,[{speaker:'Owner',text:'I will walk home tonight instead.'},...all]);save(p,all);
 assert.deepEqual(p.script,fresh().script);
});
test('only the selected idea reports a changed script',()=>{
 const p=fresh();const x=p.creative!.concepts[1]!;
 assert.equal(saveConcept(p,x.id,x,[ready]).scriptChanged,false);
 assert.equal(save(p,all).scriptChanged,false);assert.equal(save(p,[ready]).scriptChanged,true);
});
test('an added last line finishes inside the 8.5 second scene, or is named when it cannot',async()=>{
 const p=fresh();save(p,[...all,{speaker:'Detailer',text:'Fair enough.'}]);
 const added=p.script.lines[4]!;assert.ok(added.start>=6.98&&added.end<=8.5,JSON.stringify(added));
 assert.ok(!creativeAudit(p).some(f=>f.code==='line-room'));
 const long=fresh();save(long,[...all,{speaker:'Detailer',text:'Right then, shall I ring somebody to come and fetch it for you?'}]);
 assert.deepEqual(long.script.lines.slice(0,4),fresh().script.lines);
 assert.ok(creativeAudit(long).some(f=>f.level==='block'&&f.code==='line-room'&&f.message.includes('8.50')));
 assert.ok((await audit(long)).some(f=>f.level==='block'&&f.code==='line-room'));
});
test('with no spoken scene planned, a first draft keeps a natural pace and is not blocked for room',()=>{
 const p=fresh();p.timeline=p.timeline.slice(-1);p.script.lines=[];p.creative!.concepts[0]!.dialogue=[];
 save(p,[...all,...all]);
 assert.ok(p.script.lines.at(-1)!.end>8.5);assert.ok(p.script.lines.every(l=>l.end-l.start>=1.2));
 assert.ok(!creativeAudit(p).some(f=>f.code==='line-room'));
});
