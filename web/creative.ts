import {creativeAudit,promptPack,emptyCreative,closingCopy} from '../src/creative.ts';
import {saveConcept} from '../src/dialogue.ts';
import type {Project} from '../src/project.ts';
import {briefFields} from './brief.ts';
const e=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
type Idea=NonNullable<Project['creative']>['concepts'][number];
function field(label:string,id:string,value:string,rows=3,need=''):string{
 return '<label class="field">'+e(label)+'<textarea id="'+id+'" rows="'+rows+'">'+e(value)+'</textarea></label>'+need;
}
const answer=(id:string)=>'<p class="reason" id="'+id+'" tabindex="-1" hidden></p>';
const fold=(id:string,title:string,body:string,toFinish=0,open=false)=>'<details class="fold" id="'+id+'"'+(open?' open':'')+'><summary><b>'+title+'</b>'+(toFinish?'<span class="tag rejected">'+toFinish+' to finish</span>':'')+'</summary><div class="fold-body">'+body+'</div></details>';
function briefEditor(p:Project,need:(...codes:string[])=>string):string{
 const box=briefFields(p),write=(label:string,id:string,rows=3)=>field(label,id,box[id]!,rows);
 const claims=[...p.brief.proof,undefined].map((c,i)=>write(c?'Claim '+(i+1):i?'Another claim':'What the business can prove','briefClaim-'+i,2)+'<label class="field">'+(c?'Source for claim '+(i+1):'Web page that supports it')+'<input id="briefSource-'+i+'" type="url" placeholder="https://" value="'+e(box['briefSource-'+i])+'"></label>').join('');
 return '<div data-form>'+need('brief-incomplete')+'<div class="brief-grid">'+write('Audience','briefAudience')+write('Specific problem','briefProblem')+
  (p.creative?'<div>'+write('The situation the audience recognises','audienceRecognition')+need('creative-audienceRecognition')+'</div><div>'+write('The service, shown truthfully','serviceTruth')+need('creative-serviceTruth')+'</div>':'')+
  write('Supported service promise','briefPromise')+write('One action for the viewer','briefAction')+write('Tone','briefTone')+'</div>'+
  '<h4>Claims and their sources</h4>'+(p.brief.proof.length?'<p class="small">Clear both boxes to remove a claim.</p>':'')+need('proof-missing')+'<div class="brief-grid">'+claims+'</div>'+
  '<h4>The closing card</h4>'+need('brand-incomplete','endcard-copy')+'<div class="brief-grid">'+write('Closing headline','brandHeadline',2)+write('Call to action','brandCta',2)+write('Destination shown on the card','brandDestination',2)+'</div>'+
  answer('briefReason')+'<button class="primary" id="saveBrief">Save the brief</button></div>';
}
export function creativeView(p:Project):string{
 const c=p.creative;
 if(!c)return '<div class="folds brief">'+fold('brief','The business brief',briefEditor(p,()=>''))+'</div><div class="section-heading"><div><p class="eyebrow">01 / Ideas before filming</p><h2>Start with the service.</h2><p>Develop several situations, a visible service result and the actual branded read.</p></div></div><button class="primary" id="startCreative">Start creative development</button>';
 const findings=creativeAudit(p),blocks=findings.filter(f=>f.level==='block').length,left=new Set(findings),rejected=findings.find(f=>f.code==='project-rejected');
 // The page header already says it is rejected and why.
 if(rejected)left.delete(rejected);
 // Each finding is shown once, beside the part it concerns. Any without a part of its own go above the ideas.
 const need=(...codes:string[]):string=>findings.filter(f=>left.has(f)&&codes.includes(f.code)).map(f=>{left.delete(f);return '<p class="need">'+e(f.message)+'</p>';}).join('');
 const part=(id:string,title:string,build:()=>string,openUnfinished=false):string=>{const before=left.size,body=build(),toFinish=before-left.size;return fold(id,title,body,toFinish,openUnfinished&&toFinish>0);};
 const all=left.size,brief=part('brief','The business brief',()=>briefEditor(p,need),true),briefed=left.size===all;
 const about=(x:Idea,own:typeof need):string=>([['The first frame','firstFrame'],['Why it belongs to the service','serviceConnection'],['What the viewer sees at the end','visualPayoff'],['Watch for','risk']] as const).map(([label,key])=>{const missing=own('concept-'+key);return x[key]||missing?'<h4>'+label+'</h4>'+(x[key]?'<p>'+e(x[key])+'</p>':'')+missing:'';}).join('');
 const writing=(x:Idea):string=>'<details class="writing" id="writing-'+e(x.id)+'"'+(x.firstFrame||x.premise||x.punchline?'':' open')+'><summary>Edit the writing and performance</summary><div class="concept-editor" data-form>'+field('Title','title-'+x.id,x.title,1)+field('Opening image','firstFrame-'+x.id,x.firstFrame)+field('Situation','premise-'+x.id,x.premise)+field('Punchline','punchline-'+x.id,x.punchline,2)+field('Connection to the service','serviceConnection-'+x.id,x.serviceConnection)+field('Visible payoff','visualPayoff-'+x.id,x.visualPayoff)+field('Likely failure to inspect','risk-'+x.id,x.risk)+field('Character lines: one Speaker: line per row','dialogue-'+x.id,x.dialogue.map(l=>l.speaker+': '+l.text).join('\n'),4)+'<p class="small">Lines you leave alone keep their timing and acting direction. New, changed or moved lines get an estimated time to check against the take.</p>'+answer('saved-'+x.id)+'<button class="outline" data-save-concept="'+e(x.id)+'">Save this idea</button></div></details>';
 const chosen=c.concepts.find(x=>x.id===c.selectedId);
 const others=c.concepts.filter(x=>x!==chosen).sort((a,b)=>Number(a.recommendation==='reject')-Number(b.recommendation==='reject'));
 const chosenCard=chosen?'<article class="concept-card chosen"><div><span class="tag">Selected idea</span><h3>'+e(chosen.title||'Untitled idea')+'</h3>'+(chosen.punchline?'<blockquote>'+e(chosen.punchline)+'</blockquote>':'')+need('concept-punchline','concept-not-developed')+about(chosen,need)+'</div><div><div data-form>'+field('Why this idea earns production','selectionReason-'+chosen.id,c.selectionReason,5,need('selection-reason'))+answer('ideaAnswer')+'<button class="primary" id="saveSelectionReason">Save the reason</button></div>'+need('brief-format','concept-dialogue','caption-dialogue','caption-copy','concept-script-mismatch','line-timing','line-room')+writing(chosen)+'</div></article>':'';
 const list=others.map((x,i)=>{
  const rejected=x.recommendation==='reject';
  return '<details class="fold idea" name="idea" id="idea-'+e(x.id)+'"'+(!chosen&&briefed&&!i?' open':'')+'><summary><b>'+e(x.title||'Untitled idea')+'</b>'+(rejected?'<span class="tag rejected">Rejected</span>':'')+'<span class="line">'+e(x.punchline||'No punchline yet')+'</span></summary><div class="fold-body">'+about(x,()=>'')+(rejected?'<p class="small">This direction was rejected, so it cannot be developed.</p>':'<button class="outline" data-develop="'+e(x.id)+'">Develop this idea</button>')+writing(x)+'</div></details>';
 }).join('');
 const takes=p.preview.performanceTakes??[];
 const parts=(takes.length?fold('takes','The acted scene: '+takes.length+(takes.length===1?' take':' takes'),'<p class="small">Assess the words, delivery and reaction before adding coverage or judging the finished advert.</p><div class="comparison">'+takes.map(t=>'<article class="film-card"><h3>'+e(t.label)+'</h3><span class="tag">'+(t.status==='selected-for-edit'?'Selected for edit':t.status==='not-used'?'Not used':'Review candidate')+'</span><video controls playsinline preload="metadata" src="'+e(t.url)+'" aria-label="'+e(t.label)+'"></video><p>'+e(t.notes)+'</p></article>').join('')+'</div>'):'')+
 part('film','What the film must show',()=>'<div data-form>'+field('Keep these things consistent','creativeContinuity',c.continuity,3,need('creative-continuity'))+
  (['process','result'] as const).map(role=>field(role==='process'?'Service in progress':'Visible finished result','coverage-'+role,c.coverage.find(s=>s.role===role)?.description??'',3,need('coverage-'+role))).join('')+answer('filmAnswer')+'<button class="outline" id="saveCoverage">Save what it must show</button></div>')+
 part('close','The spoken ending',()=>'<div data-form><div class="brief-grid">'+field('Business name','closeBusiness',c.spokenClose.businessName,1)+field('Service','closeService',c.spokenClose.service,2)+field('One action','closeAction',c.spokenClose.action,2)+'</div>'+need('closing-business','closing-content','closing-copy')+'<p class="closing-preview">'+e(closingCopy(c))+'</p>'+answer('closeAnswer')+'<button class="outline" id="saveCreativeClose">Save the closing script</button><p class="small">The actual recording must contain this copy. Keeping the same voice does not make an unrelated old sentence a branded ending.</p></div>')+
 (c.references.length?fold('references','What the references teach us',c.references.map(r=>'<p><a class="text-link" href="'+e(r.url)+'" target="_blank" rel="noopener">'+e(r.name)+' ↗</a><br>'+e(r.lesson)+'</p>').join('')):'')+
 (c.rejectedLessons.length?fold('lessons','Decisions from the rejected cuts',c.rejectedLessons.map(r=>'<p><b>'+e(r.name)+'</b>: '+e(r.reason)+'<br>'+e(r.evidence)+'</p>').join('')):'');
 let pack='';if(!blocks)pack=promptPack(p).scene;
 const judgement=findings.find(f=>f.code==='editorial-judgment');if(judgement)left.delete(judgement);
 return '<div class="section-heading"><div><p class="eyebrow">01 / Ideas before filming</p><h2>Make the service the story.</h2><p>Developing an idea is an editorial choice. It does not approve a finished advert.</p></div></div><div class="folds brief">'+brief+'</div>'+
 chosenCard+need(...[...left].map(f=>f.code))+
 '<h3 class="list-title">'+(chosen?'Other ideas':'Choose an idea')+'</h3><div class="folds">'+list+'</div>'+
 '<h3 class="list-title">The rest of the plan</h3><div class="folds">'+parts+(pack?fold('directions','Read the filming directions','<pre class="prompt-copy">'+e(pack)+'</pre>'):'')+'</div>'+
 '<div class="export"><button class="primary" id="exportPromptPack" '+(blocks?'disabled':'')+'>Export filming directions</button><p class="small">'+(rejected?'This advert was rejected, so it has no filming directions. Choose another advert or start a new one.'+(p.preview.candidates?.length?' The rejected films are on Review &amp; credits.':''):blocks?blocks+(blocks===1?' thing':' things')+' to finish first, marked above.':e(judgement?.message))+'</p></div>';
}
export function bindCreative(p:Project,changed:(message:string,answerId?:string,button?:Element)=>void):void{
 document.getElementById('startCreative')?.addEventListener('click',()=>{p.creative=emptyCreative(p.brand.name,p.brief.product);changed('Creative development started. Write five distinct situations before choosing one.');});
 const c=p.creative;if(!c)return;
 const value=(id:string)=>(document.getElementById(id) as HTMLTextAreaElement).value.trim();
 const syncSelected=():void=>{
  const x=c.concepts.find(x=>x.id===c.selectedId);if(!x)return;
  p.script.format=x.dialogue.length?'dialogue':'caption-led';p.script.displayCopy=structuredClone(x.displayCopy??[]);p.script.premise=x.premise;p.script.whyFunny=x.serviceConnection;p.script.lines=structuredClone(x.dialogue);
  p.script.captions=[...x.dialogue.map(l=>({kind:'dialogue' as const,text:l.text,start:l.start,end:l.end})),...(x.displayCopy??[]).map(c=>({kind:'display' as const,...c})),...p.script.captions.filter(l=>l.kind==='narration')];
 };
 document.getElementById('saveSelectionReason')?.addEventListener('click',ev=>{c.selectionReason=value('selectionReason-'+c.selectedId);changed('Selection reason saved. This is an editorial case, not final approval.','ideaAnswer',ev.currentTarget as Element);});
 document.querySelectorAll<HTMLButtonElement>('[data-develop]').forEach(b=>b.onclick=()=>{
  const x=c.concepts.find(x=>x.id===b.dataset['develop']);if(!x||x.recommendation==='reject'||c.selectedId===x.id)return;
  const old=c.concepts.find(x=>x.id===c.selectedId);if(old?.recommendation==='develop')old.recommendation='alternative';
  x.recommendation='develop';c.selectedId=x.id;c.selectionReason='';syncSelected();changed('Idea selected. Write why it is stronger. Earlier timing and creative reviews no longer count.','ideaAnswer');
 });
 document.querySelectorAll<HTMLButtonElement>('[data-save-concept]').forEach(b=>b.onclick=()=>{
  const x=c.concepts.find(x=>x.id===b.dataset['saveConcept']);if(!x)return;
  const rows=value('dialogue-'+x.id).split('\n').map(s=>s.trim()).filter(Boolean);
  if(rows.some(s=>s.indexOf(':')<=0)){const lines=document.getElementById('dialogue-'+x.id) as HTMLTextAreaElement;lines.setCustomValidity('Write each character line as Speaker: words.');lines.oninput=()=>lines.setCustomValidity('');lines.reportValidity();return;}
  const text=(key:string)=>value(key+'-'+x.id);
  const {linesChanged,scriptChanged,estimated}=saveConcept(p,x.id,{title:text('title'),firstFrame:text('firstFrame'),premise:text('premise'),punchline:text('punchline'),serviceConnection:text('serviceConnection'),visualPayoff:text('visualPayoff'),risk:text('risk')},rows.map(row=>{const colon=row.indexOf(':');return {speaker:row.slice(0,colon).trim(),text:row.slice(colon+1).trim()};}));
  changed(!linesChanged?'Idea saved. The character lines and their timing are unchanged.':'Idea saved. The character lines changed'+(scriptChanged?', so a take of the previous lines no longer matches.':'.')+(estimated?' '+estimated+(estimated===1?' line has':' lines have')+' estimated timing to check against the take.':''),'saved-'+x.id,b);
 });
 document.getElementById('saveCoverage')?.addEventListener('click',ev=>{
  const before=c.continuity;c.continuity=value('creativeContinuity');
  for(const role of ['process','result'] as const){
   const shot=c.coverage.find(s=>s.role===role);
   if(shot){shot.description=value('coverage-'+role);if(!shot.reference.trim()||shot.reference===before)shot.reference=c.continuity;}
   else c.coverage.push({id:role,role,description:value('coverage-'+role),duration:4,reference:c.continuity});
  }
  changed('Saved what the film must show.','filmAnswer',ev.currentTarget as Element);
 });
 document.getElementById('saveCreativeClose')?.addEventListener('click',ev=>{
  c.spokenClose={businessName:value('closeBusiness'),service:value('closeService'),action:value('closeAction')};
  p.script.closingCopy=closingCopy(c);changed('Closing copy saved. An older recording must be replaced and reviewed against these words.','closeAnswer',ev.currentTarget as Element);
 });
 document.getElementById('exportPromptPack')?.addEventListener('click',()=>{
  try{
   const blob=new Blob([JSON.stringify(promptPack(p),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=p.id+'-filming-directions.json';a.click();URL.revokeObjectURL(url);
  }catch(error){changed(error instanceof Error?error.message:'Complete the creative case first.');}
 });
}
