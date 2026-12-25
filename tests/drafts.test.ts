import {test} from 'node:test';
import assert from 'node:assert/strict';
import raw from '../examples/defined-detail.json' with {type:'json'};
import {projectSchema,type Project} from '../src/project.ts';
import {storeKey,earlierKey,loadDrafts,trackSaves,newProjectId,importedCopy,changedParts} from '../web/drafts.ts';

function memory(initial?:string){
 let value=initial??null,full=false;
 return {getItem:()=>value,setItem:(_:string,v:string)=>{if(full)throw new DOMException('full','QuotaExceededError');value=v;},fill:()=>{full=true;},clear:()=>{full=false;},read:()=>JSON.parse(value??'[]') as unknown[]};
}
const make=(id:string,name:string):Project=>({...projectSchema.parse(structuredClone(raw)),id,name});
const good=()=>[make('first-shop','First Shop'),make('second-shop','Second Shop')];

test('names of punctuation, spaces and other scripts all give an ID that can be read back',()=>{
 for(const name of ['!!!','   ','---','東京','A & B Phones',''] ){
  const id=newProjectId(name,[]);
  assert.ok(projectSchema.safeParse(make(id,'x')).success,name+' gave '+id);
 }
 const first=newProjectId('!!!',[]);
 assert.notEqual(newProjectId('!!!',[make(first,'x')],parseInt(first.split('-').at(-1)!,36)),first);
});
test('one unreadable record leaves the good drafts open and is kept unchanged through a save',()=>{
 const broken={...make('-bad','Broken Shop'),extra:'words worth keeping'};
 const store=memory(JSON.stringify([good()[0],broken,good()[1]]));
 const {projects,unreadable}=loadDrafts(store);
 assert.deepEqual(projects.map(p=>p.name),['First Shop','Second Shop']);
 assert.deepEqual(unreadable,[broken]);
 const drafts=trackSaves(store,projects,unreadable);
 projects[0]!.brief.audience='Changed';drafts.save();
 const again=loadDrafts(store);
 assert.equal(again.projects[0]!.brief.audience,'Changed');
 assert.deepEqual(again.unreadable,[broken]);
});
test('a store that is not JSON is kept as text through a save',()=>{
 const store=memory('[{"id":"cut off');const {projects,unreadable}=loadDrafts(store);
 assert.equal(projects.length,0);assert.deepEqual(unreadable,['[{"id":"cut off']);
 projects.push(...good());trackSaves(store,projects,unreadable).save();
 assert.deepEqual(loadDrafts(store).unreadable,['[{"id":"cut off']);
 assert.equal(loadDrafts(store).projects.length,2);
});
test('a full store reports unsaved work, keeps the old copy, and clears once a retry succeeds',()=>{
 const store=memory(JSON.stringify(good()));const {projects,unreadable}=loadDrafts(store);const drafts=trackSaves(store,projects,unreadable);
 assert.deepEqual(drafts.unsaved(),[]);
 store.fill();projects.push(make('third-shop','Third Shop'));drafts.save();
 assert.deepEqual(drafts.unsaved().map(p=>p.id),['third-shop']);assert.equal(drafts.problem(),'full');assert.equal(store.read().length,2);
 store.clear();drafts.save();
 assert.deepEqual(drafts.unsaved(),[]);assert.equal(drafts.problem(),undefined);assert.equal(store.read().length,3);
});
test('a draft that could not be read back is not written, and its last good copy stays',()=>{
 const store=memory(JSON.stringify(good()));const {projects,unreadable}=loadDrafts(store);const drafts=trackSaves(store,projects,unreadable);
 projects[0]!.script.lines=[{speaker:'Sam',text:'',performance:'',start:0,end:1}];
 projects[1]!.brief.audience='Still saved';drafts.save();
 assert.deepEqual(drafts.unsaved().map(p=>p.id),['first-shop']);
 const again=loadDrafts(store);
 assert.equal(again.unreadable.length,0);assert.deepEqual(again.projects[0]!.script,good()[0]!.script);assert.equal(again.projects[1]!.brief.audience,'Still saved');
});
test('blocked storage opens with nothing saved and says it is blocked',()=>{
 const deny=()=>{throw new DOMException('no','SecurityError');};const store={getItem:deny,setItem:deny};
 const {projects,unreadable}=loadDrafts(store);assert.equal(projects.length+unreadable.length,0);
 const drafts=trackSaves(store,projects,unreadable);projects.push(good()[0]!);drafts.save();
 assert.equal(drafts.problem(),'blocked');assert.equal(drafts.unsaved().length,1);
});
test('keeping both gives the imported copy its own ID and name each time',()=>{
 const list=good();list.push(importedCopy(list[0]!,list));list.push(importedCopy(list[0]!,list));
 assert.equal(new Set(list.map(p=>p.id)).size,4);assert.equal(new Set(list.map(p=>p.name)).size,4);
 for(const p of list)assert.ok(projectSchema.safeParse(p).success);
});
test('import comparison names the parts that differ',()=>{
 const older=good()[0]!,mine=structuredClone(older);assert.deepEqual(changedParts(mine,older),[]);
 mine.brief.audience='Newer';mine.script.premise='Newer';
 assert.deepEqual(changedParts(mine,older),['brief','script']);
});
test('a save keeps adverts another tab has added or changed since this one opened',()=>{
 const store=memory(JSON.stringify(good()));
 const open=()=>{const {projects,unreadable}=loadDrafts(store);return {projects,drafts:trackSaves(store,projects,unreadable)};};
 const one=open(),two=open();
 one.projects.push(make('tab-one','Tab One'));one.projects[0]!.brief.audience='Changed in one';one.drafts.save();
 two.projects.push(make('tab-two','Tab Two'));two.drafts.save();
 assert.deepEqual(loadDrafts(store).projects.map(p=>p.id).sort(),['first-shop','second-shop','tab-one','tab-two']);
 assert.equal(loadDrafts(store).projects.find(p=>p.id==='first-shop')!.brief.audience,'Changed in one');
 assert.deepEqual(two.drafts.unsaved(),[]);assert.equal(two.drafts.kept(),undefined);
});
test('an advert changed in two tabs keeps both versions, once, even when the first try fails',()=>{
 const store=memory(JSON.stringify(good()));
 const open=()=>{const {projects,unreadable}=loadDrafts(store);return {projects,drafts:trackSaves(store,projects,unreadable)};};
 const one=open(),two=open();
 one.projects[0]!.brief.audience='Changed in one';one.drafts.save();
 two.projects[0]!.brief.audience='Changed in two';
 store.fill();assert.equal(two.drafts.save(),false);assert.equal(two.projects.length,2);store.clear();
 two.drafts.save();assert.equal(two.drafts.kept(),'First Shop (other tab)');
 two.drafts.save();assert.equal(two.drafts.kept(),undefined);
 const audiences=loadDrafts(store).projects.map(p=>[p.name,p.brief.audience]);
 assert.equal(audiences.length,3);
 assert.deepEqual(audiences.filter(([name])=>name!.startsWith('First')),[['First Shop','Changed in two'],['First Shop (other tab)','Changed in one']]);
});
test('an invalid edit here does not undo a good save made in another tab',()=>{
 const store=memory(JSON.stringify(good()));
 const {projects,unreadable}=loadDrafts(store);const drafts=trackSaves(store,projects,unreadable);
 const other=good();other[0]!.brief.audience='Changed in one';store.setItem(storeKey,JSON.stringify(other));
 projects[0]!.name='';drafts.save();
 assert.equal(loadDrafts(store).projects[0]!.brief.audience,'Changed in one');assert.equal(drafts.unsaved().length,1);
});
function keyed(earlier:Project[]){
 const values=new Map([[earlierKey,JSON.stringify(earlier)]]);
 return {getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}};
}
test('adverts from the earlier version open, and its own store is never written to',()=>{
 const store=keyed(good()),before=store.getItem(earlierKey);
 const {projects,unreadable}=loadDrafts(store);assert.equal(projects.length,2);
 projects[0]!.brief.audience='Changed';projects.push(make('third-shop','Third Shop'));assert.ok(trackSaves(store,projects,unreadable).save());
 assert.equal(store.getItem(earlierKey),before);
 assert.deepEqual(loadDrafts(store).projects.map(p=>p.name),['First Shop','Second Shop','Third Shop']);
 assert.equal(loadDrafts(store).projects[0]!.brief.audience,'Changed');
});
test('an advert added by the earlier version later on is brought in once',()=>{
 const store=keyed(good());const {projects,unreadable}=loadDrafts(store);trackSaves(store,projects,unreadable).save();
 store.setItem(earlierKey,JSON.stringify([...good(),make('late-shop','Late Shop')]));
 const again=loadDrafts(store);assert.deepEqual(again.projects.map(p=>p.id),['first-shop','second-shop','late-shop']);
 trackSaves(store,again.projects,again.unreadable).save();assert.equal(loadDrafts(store).projects.length,3);
});
test('two tabs taking turns share one advert, and unsaved work is never replaced',()=>{
 const store=memory(JSON.stringify(good()));
 const open=()=>{const {projects,unreadable}=loadDrafts(store);return {projects,drafts:trackSaves(store,projects,unreadable)};};
 const one=open(),two=open(),idle=()=>false;
 for(let n=0;n<3;n++){
  one.projects[0]!.brief.audience='One '+n;one.drafts.save();assert.deepEqual(two.drafts.refresh(idle),['first-shop']);
  two.projects[0]!.brief.audience='Two '+n;two.drafts.save();assert.deepEqual(one.drafts.refresh(idle),['first-shop']);
 }
 assert.equal(loadDrafts(store).projects.length,2);assert.equal(one.projects[0]!.brief.audience,'Two 2');
 one.projects.push(make('third-shop','Third Shop'));one.projects[0]!.brief.audience='One again';one.drafts.save();
 assert.deepEqual(two.drafts.refresh(()=>true),['third-shop']);assert.equal(two.projects[0]!.brief.audience,'Two 2');
 two.projects[0]!.brief.audience='Typed before';assert.deepEqual(two.drafts.refresh(idle),[]);
 two.drafts.save();assert.equal(two.drafts.kept(),'First Shop (other tab)');
});
