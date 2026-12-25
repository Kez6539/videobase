import {test} from 'node:test';
import assert from 'node:assert/strict';
import raw from '../examples/defined-detail.json' with {type:'json'};
import {projectSchema,stageHash,type Project,type Stage} from '../src/project.ts';
import {briefWords,openingStage} from '../web/covers.ts';

const sha='a'.repeat(64),make=():Project=>{const p=projectSchema.parse(structuredClone(raw));p.reviews=[];p.generation=null;p.voice.requireExactSelectedVoice=false;return p;};
const decide=async(p:Project,stage:Stage,decision:'approved'|'changes')=>{p.reviews.push({stage,inputHash:await stageHash(p,stage),decision,reviewer:'Test reviewer',at:new Date().toISOString(),note:'Test only.',evidence:['Test only.']});};

test('a visit starts on the first stage that is ready and not decided',async()=>{
 const p=make();assert.equal(await openingStage(p),'brief');
 await decide(p,'brief','changes');assert.equal(await openingStage(p),'script');
 // There is no recording and no draft of this edit, so neither is offered.
 await decide(p,'script','approved');assert.equal(await openingStage(p),'script');
 p.preview.animaticFile={profile:'reels',sha256:sha,inputHash:await stageHash(p,'animatic')};assert.equal(await openingStage(p),'animatic');
 await decide(p,'animatic','approved');assert.equal(await openingStage(p),'animatic');
 p.script.closingDelivery+=' Slower.';assert.equal(await openingStage(p),'script','a decision on older words still counted');
 p.brief.audience+=' too';assert.equal(await openingStage(p),'brief');
});
test('a script with no words is not offered, and a rejected advert opens on its films',async()=>{
 const p=make();p.script.lines=[];delete p.script.displayCopy;p.script.closingCopy='';await decide(p,'brief','approved');assert.equal(await openingStage(p),'brief');
 p.status='rejected';assert.equal(await openingStage(p),'brief');
 p.preview.candidates=[{profile:'reels',url:'https://example.com/r.mp4',sha256:sha}];assert.equal(await openingStage(p),'final');
});
test('words from the advert are shown as text, never as page code',()=>{
 const p=make();p.brief.audience='<img src=x>';assert.match(briefWords(p),/&lt;img src=x&gt;/);assert.doesNotMatch(briefWords(p),/<img/);
});
