import {test} from 'node:test';
import assert from 'node:assert/strict';
import raw from '../examples/defined-detail.json' with {type:'json'};
import {projectSchema,stageHash,timelineDuration,type Project} from '../src/project.ts';
import {approvalRefusal,briefRefusal,reviewTextRefusal,storyRefusal} from '../web/refusals.ts';

const make=(change?:(p:Project)=>void):Project=>{const p=projectSchema.parse(structuredClone(raw));change?.(p);return p;};
const heard=(seconds:Record<string,number>={})=>(label:string)=>seconds[label]??0;
const sha='a'.repeat(64);
const recorded=(p:Project)=>{p.voice.recordingAsset='read';p.voice.recordingUrl='https://example.com/read.mp3';p.voice.recordingDuration=10;};
const films=(p:Project)=>{
 p.delivery={artifacts:[{profile:'reels',path:'r.mp4',sha256:sha},{profile:'feed',path:'f.mp4',sha256:sha}],technicalChecks:[]};
 p.preview.candidates=[{profile:'reels',url:'https://example.com/r.mp4',sha256:sha},{profile:'feed',url:'https://example.com/f.mp4',sha256:sha}];
};

test('a review names each missing part',()=>{
 assert.match(reviewTextRefusal('','')!,/name.*note/);
 assert.match(reviewTextRefusal('S','A useful note')!,/name/);
 assert.doesNotMatch(reviewTextRefusal('Sam','ok')!,/your name/);
 assert.equal(reviewTextRefusal('Sam','Slower'),undefined);
});
test('brief and script have nothing to watch or hear before approval',async()=>{
 assert.equal(await approvalRefusal(make(),'brief',heard()),undefined);
 assert.equal(await approvalRefusal(make(),'script',heard()),undefined);
});
test('voice approval says whether the recording is missing, the wrong narrator or not heard enough',async()=>{
 assert.match((await approvalRefusal(make(),'voice',heard()))!,/no recording/i);
 const p=make(recorded);
 assert.match((await approvalRefusal(p,'voice',heard({'Business-specific voice recording':3})))!,/3 of the 8 seconds.*Voice & script|Voice & script.*3 of the 8 seconds/);
 assert.ok(await approvalRefusal(p,'voice',heard({'Business-specific voice recording':7.9})));
 assert.equal(await approvalRefusal(p,'voice',heard({'Business-specific voice recording':8})),undefined);
 assert.match((await approvalRefusal(make(p=>{recorded(p);p.voice.requireExactSelectedVoice=true;}),'voice',heard({'Business-specific voice recording':10})))!,/narrator/);
 assert.match((await approvalRefusal(make(p=>{recorded(p);delete p.voice.recordingDuration;}),'voice',heard({'Business-specific voice recording':99})))!,/length/);
});
test('timing approval says whether the study is missing, out of date or not watched enough',async()=>{
 const current=make();current.preview.animaticInputHash=await stageHash(current,'animatic');
 const need=timelineDuration(current)*.8;
 assert.match((await approvalRefusal(current,'animatic',heard()))!,/pacing study/i);
 assert.equal(await approvalRefusal(current,'animatic',heard({'Pacing study':need})),undefined);
 current.policy.voiceStart+=1;
 assert.match((await approvalRefusal(current,'animatic',heard({'Pacing study':need})))!,/earlier edit/);
 assert.match((await approvalRefusal(make(p=>{p.preview.animaticUrl='';delete p.preview.animaticInputHash;}),'animatic',heard()))!,/no timing study/i);
});
test('spend approval stays refused without a priced request',async()=>{
 assert.match((await approvalRefusal(make(),'spend',heard()))!,/priced/);
});
test('final approval names a film that is missing, repeated, from an earlier edit or has no edit recorded',async()=>{
 const p=make(films),all=()=>999;
 assert.match((await approvalRefusal(p,'final',all))!,/Reels film has no record of its edit.*Feed film has no record of its edit.*import the updated project/);
 const edit=await stageHash(p,'animatic'),[reels,feed]=p.delivery!.artifacts;reels!.inputHash=feed!.inputHash=edit;
 assert.equal(await approvalRefusal(p,'final',all),undefined);
 p.delivery!.artifacts=[reels!];assert.match((await approvalRefusal(p,'final',all))!,/^There is no Feed film/);
 p.delivery!.artifacts=[reels!,feed!,feed!];assert.match((await approvalRefusal(p,'final',all))!,/^The Feed film is listed 2 times/);
 p.delivery!.artifacts=[reels!,{...feed!,inputHash:sha}];assert.match((await approvalRefusal(p,'final',all))!,/^The Feed film is from an earlier edit/);
});
test('final approval names only the films still to watch',async()=>{
 assert.match((await approvalRefusal(make(),'final',heard()))!,/no finished films/i);
 const p=make(films),all=timelineDuration(p);for(const a of p.delivery!.artifacts)a.inputHash=await stageHash(p,'animatic');
 const one=(await approvalRefusal(p,'final',heard({'Final candidate: reels':all})))!;
 assert.match(one,/feed/);assert.doesNotMatch(one,/reels/);
 assert.equal(await approvalRefusal(p,'final',heard({'Final candidate: reels':all,'Final candidate: feed':all})),undefined);
 p.preview.candidates![1]!.sha256='b'.repeat(64);
 assert.match((await approvalRefusal(p,'final',heard({'Final candidate: reels':all,'Final candidate: feed':all})))!,/feed.*match/);
});
test('a refused brief names the fields to correct',()=>{
 assert.equal(briefRefusal(make()),undefined);
 const p=make();p.brief.audience='';p.brief.action='';p.brief.proof=[{claim:'x',source:'http://example.com'}];
 const why=briefRefusal(p)!;
 assert.match(why,/Audience/);assert.match(why,/One action for the viewer/);assert.match(why,/https:\/\//);assert.doesNotMatch(why,/Specific problem/);
});
test('a brief is not blamed for a fault elsewhere in the advert',()=>{
 const p=make();p.script.lines=[{speaker:'Sam',text:'',performance:'',start:0,end:1}];
 assert.doesNotMatch(briefRefusal(p)!,/Audience|https/);
});
test('story timings are refused when blank or out of range',()=>{
 assert.equal(storyRefusal('5.5','12.1'),undefined);
 assert.equal(storyRefusal('4.4','0'),undefined);
 assert.match(storyRefusal('99','12')!,/4\.4 to 15/);
 assert.match(storyRefusal('5',' ')!,/narrator/i);
 assert.match(storyRefusal('5','-1')!,/narrator/i);
 assert.equal(storyRefusal('5','60'),undefined);
 assert.match(storyRefusal('5','121')!,/0 to 60/);
 const both=storyRefusal('','')!;assert.match(both,/closing card/i);assert.match(both,/narrator/i);
});
