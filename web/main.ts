import {recordPlayback,playedSeconds,type PlaybackRange} from './evidence.ts';
import rejectedVisual from '../examples/defined-detail-colour-visual.json';
import bluePlan from '../examples/defined-detail-colour.json';
import latest from '../examples/defined-detail-taxi.json';
import {creativeView,bindCreative} from './creative.ts';
import {emptyCreative} from '../src/creative.ts';
import raw from '../examples/defined-detail.json';
import {projectSchema,stages,stageHash,reviewStatus,audit,generationBlockers,timelineDuration,type Project,type Stage} from '../src/project.ts';
import {loadDrafts,trackSaves,newProjectId,importedCopy,changedParts} from './drafts.ts';
import {address,readAddress,steps} from './address.ts';
import {holdWords} from './held.ts';
import {approvalRefusal,briefRefusal,reviewTextRefusal,storyRefusal} from './refusals.ts';
import './style.css';

const app=document.querySelector<HTMLDivElement>('#app')!;
const original=projectSchema.parse(raw);
const store={getItem:(k:string)=>localStorage.getItem(k),setItem:(k:string,v:string)=>localStorage.setItem(k,v)};
const {projects,unreadable}=loadDrafts(store);
if(!projects.length)projects.push(projectSchema.parse(structuredClone(latest)),projectSchema.parse(structuredClone(bluePlan)),projectSchema.parse(structuredClone(rejectedVisual)),structuredClone(original));
else if(!projects.some(p=>p.id===latest.id))projects.unshift(projectSchema.parse(structuredClone(latest)));
for(const project of projects)if(project.id===latest.id)project.brief.format='acted-comedy';
for(const project of projects)if(project.id===rejectedVisual.id){project.status='rejected';project.preview.animaticNote=rejectedVisual.preview.animaticNote;}
const drafts=trackSaves(store,projects,unreadable);
const downloaded=new Set<unknown>();
let current=projects.find(p=>p.id===latest.id)??projects[0]!;
let tab='creative';let notice='';
// The project named in the address when this browser does not have it.
let missing='';
const held=holdWords({getItem:k=>sessionStorage.getItem(k),setItem:(k,v)=>sessionStorage.setItem(k,v)});
const listened=new Map<string,number>();
const heardRanges=new Map<string,PlaybackRange[]>();
let recording=false;
function evidenceKey(label:string):string{
  const asset=current.assets.find(a=>a.id===current.voice.recordingAsset);
  const identity=label==='Business-specific voice recording'?[current.voice.recordingUrl,asset?.sha256,current.voice.recordingScriptHash].join('|'):label==='Pacing study'?current.preview.animaticInputHash:label.startsWith('Final candidate: ')?current.preview.candidates?.find(c=>label.endsWith(c.profile))?.sha256:label;
  return [current.id,label,identity].join('|');
}
const e=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
function download(name:string,value:unknown):void{const blob=new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
function media(url:string,label:string,poster?:string):string{return `<video controls playsinline preload="metadata" data-evidence="${e(label)}" ${poster?`poster="${e(poster)}"`:''} src="${e(url)}" aria-label="${e(label)}"></video>`;}
function field(label:string,id:string,value:string,rows=3):string{return `<label class="field">${e(label)}<textarea id="${id}" rows="${rows}">${e(value)}</textarea></label>`;}
const reason=(id:string)=>`<p class="reason" id="${id}" tabindex="-1" hidden></p>`;
function briefEditor():string{return `<details class="brief-editor"><summary>Edit this business brief</summary><div class="editor-card" data-form><div class="brief-grid">${field('Audience','briefAudience',current.brief.audience)}${field('Specific problem','briefProblem',current.brief.problem)}${field('Supported service promise','briefPromise',current.brief.promise)}${field('One action for the viewer','briefAction',current.brief.action)}${field('Tone','briefTone',current.brief.tone)}${field('Closing headline','brandHeadline',current.brand.headline,2)}${field('Call to action','brandCta',current.brand.cta,2)}${field('Destination shown on the card','brandDestination',current.brand.destination,2)}<label class="field">Source for the service or product<input id="briefSource" type="url" value="${e(current.brief.proof[0]?.source??'')}"></label></div>${reason('briefReason')}<button class="primary" id="saveBrief">Save the brief</button></div></details>`;}
// Named by idea, so a story typed for one is never offered for another.
const storyField=(name:string)=>`${name}-${current.creative?.selectedId??''}`;
function scriptEditor():string{return `<details class="brief-editor"><summary>Edit the story and timing</summary><div class="editor-card" data-form>${field('The premise',storyField('scriptPremise'),current.script.premise)}${field('Why the idea works',storyField('scriptReason'),current.script.whyFunny)}<label class="field">Closing card hold, in seconds<input id="closeDuration" type="number" min="4.4" max="15" step="0.1" value="${current.timeline.at(-1)?.duration??5}"></label><label class="field">Narrator entry, in seconds<input id="voiceEntry" type="number" min="0" max="60" step="0.1" value="${current.policy.voiceStart}"></label><p class="small">Character performance edits and source trims live in the project JSON. Spoken lines stay at their original speed.</p>${reason('storyReason')}<button class="primary" id="saveStory">Save the edit direction</button></div></details>`;}
function reference():string{return `<div class="section-heading"><div><p class="eyebrow">02 / The standard</p><h2>Keep the good decisions.</h2><p>The CTN set is the reference you chose. The first Defined Detail cut is a rejected comparison.</p></div><a class="text-link" href="https://meetingai.comparethenetworks.com/ads/media/facebook-ready/index.html" target="_blank" rel="noopener">Open the full CTN set ↗</a></div><div class="comparison"><article class="film-card"><div class="film-label"><span class="dot good"></span>${e(current.comparison.referenceLabel)}<span class="tag">Reference</span></div>${media(current.comparison.referenceUrl,'CTN reference advert',current.preview.referencePoster)}<p>Listen to the brand voice. Notice where it starts and how long the close holds.</p></article><article class="film-card"><div class="film-label"><span class="dot bad"></span>${e(current.comparison.rejectedLabel)}<span class="tag rejected">Rejected</span></div>${media(current.comparison.rejectedUrl,'Rejected Defined Detail advert',current.preview.rejectedPoster)}<p>Keiron’s feedback: the voice and pace are rushed. Passing a file check did not make this a good advert.</p></article></div><div class="table-wrap"><table><thead><tr><th>Decision</th><th>CTN reference</th><th>What went wrong</th><th>Rule for the next edit</th></tr></thead><tbody>${current.comparison.notes.map(n=>`<tr><th>${e(n.topic)}</th><td>${e(n.reference)}</td><td>${e(n.rejected)}</td><td>${e(n.rule)}</td></tr>`).join('')}</tbody></table></div>${briefEditor()}`;}
function voice():string{return `<div class="section-heading"><div><p class="eyebrow">03 / Voice before picture</p><h2>Listen first. Then choose.</h2><p>These existing previews cost no new credits. Choosing a reference does not approve a new business recording.</p></div></div><div class="voice-layout"><div><div class="voice-list">${current.voice.auditions.map(a=>`<article class="voice-card ${a.selected?'selected':''}"><div><h3>${e(a.name)}</h3><span class="tag">${a.selected?'Selected reference':'Existing preview'}</span></div><p>${e(a.script)}</p><audio controls preload="metadata" src="${e(a.url)}" data-evidence="Voice reference: ${e(a.name)}" aria-label="${e(a.name)} preview"></audio><button class="${a.selected?'quiet':'outline'}" data-voice="${e(a.id)}">${a.selected?'Reference selected':'Use as voice reference'}</button></article>`).join('')}</div><div class="callout">A voice preview is a casting reference. The exact closing script needs its own recording and listening review. An authorised development run is separate from final human acceptance.</div></div><section class="editor-card" data-form><h3>The actual closing read</h3>${field('Words to record','closingCopy',current.script.closingCopy,4)}${field('Delivery direction','closingDelivery',current.script.closingDelivery,4)}${field('Voice character','voiceDirection',current.voice.direction,4)}<div class="pronunciation"><span>Pronunciation</span>${Object.entries(current.script.pronunciation).map(([word,sound])=>`<p><b>${e(word)}</b> ${e(sound)}</p>`).join('')}</div>${current.voice.recordingUrl?`<h3>Business recording</h3><p class="small">${current.voice.recordingProvenance?.method==='reference-recreation'?'New reference-based recreation, not the original recording or an official library render.':'Actual recording for this closing script.'}</p><audio controls src="${e(current.voice.recordingUrl)}" data-evidence="Business-specific voice recording"></audio>`:'<p class="pending-note">Business-specific recording: not recorded. Voice approval is unavailable.</p>'}<button class="primary" id="saveVoice">Save the direction</button></section></div>`;}
function edit():string{let at=0;return `<div class="section-heading"><div><p class="eyebrow">04 / Timing before spend</p><h2>Give the edit room.</h2><p>${e(current.preview.animaticNote)}</p></div><span class="pill">${timelineDuration(current).toFixed(1)} sec / Draft</span></div><div class="edit-layout"><div class="study-player">${current.preview.animaticUrl?media(current.preview.animaticUrl,'Pacing study'):'<div class="callout">No timing study has been rendered for this project.</div>'}<p class="pending-note">${current.voice.recordingAsset?'Draft with the imported voice. Review the actual delivery with the picture.':'A timing study, not a finished advert. Silence in the closing read is intentional.'}</p></div><div class="timeline-editor"><div class="timeline">${current.timeline.map(shot=>{const start=at;at+=shot.duration;return `<button class="beat" data-seek="${start}"><span class="beat-time">${start.toFixed(1)}–${at.toFixed(1)}</span><div><strong>${e(shot.label)}</strong><p>${e(shot.purpose)}</p>${shot.voicePlaceholder?'<span class="voice-marker">Space reserved for the new voice</span>':''}</div><span class="duration">${shot.duration.toFixed(1)}s</span></button>`;}).join('')}</div><div class="metrics"><div><b>${current.policy.minEndcardSeconds}s</b><span>Minimum closing hold</span></div><div><b>1×</b><span>Spoken performance speed</span></div><div><b>${current.policy.voiceStart.toFixed(1)}s</b><span>Planned narrator entry</span></div></div>${scriptEditor()}<h3>${current.script.format==='caption-led'?'Visible opening copy':'What the characters say'}</h3>${current.script.format==='caption-led'?(current.script.displayCopy??[]).map(c=>`<div class="script-line"><span>Display / ${c.start.toFixed(2)} to ${c.end.toFixed(2)}s</span><blockquote>${e(c.text)}</blockquote></div>`).join(''):''}${current.script.lines.map(l=>`<div class="script-line"><span>${e(l.speaker)} / ${l.start.toFixed(2)}–${l.end.toFixed(2)}s${l.estimated?' / Estimated, check against the take':''}</span><blockquote>${e(l.text)}</blockquote><p>${e(l.performance)}</p></div>`).join('')}<div class="callout">This study reuses footage already paid for. A different joke or performance needs its own script review before any new generation.</div></div></div>`;}
async function review():Promise<string>{const findings=await audit(current);const blockers=await generationBlockers(current);const statuses=await Promise.all(stages.map(async stage=>({stage,status:await reviewStatus(current,stage)})));return `<div class="section-heading"><div><p class="eyebrow">05 / A real decision</p><h2>Approval belongs to the viewer.</h2><p>Decisions attach to the exact script, voice, assets and edit. Change those inputs and the relevant approval expires.</p></div></div><div class="review-layout"><section class="editor-card"><h3>Record your feedback</h3><form id="reviewForm" data-form novalidate><div class="form-row"><label class="field">Stage<select id="reviewStage">${stages.map(s=>`<option value="${s}">${s}</option>`).join('')}</select></label><label class="field">Decision<select id="reviewDecision"><option value="changes">Needs changes</option><option value="approved">Approve these inputs</option></select></label></div><p class="pending-note" id="reviewNeeds" role="status" hidden></p><label class="field">Your name<input id="reviewer" autocomplete="name" placeholder="Name of the person reviewing"></label>${field('What works, or what needs to change?','reviewNote','',4)}${reason('reviewReason')}<button class="primary" type="submit">Save this decision locally</button></form><p class="small">Export the project or review receipt to keep it in the repository. This static review page has no account, billing access or generation button.</p><div class="button-row"><button class="outline" id="downloadReviews">Download review receipt</button><button class="quiet" id="downloadProject">Download project</button></div></section><section><div class="gates">${statuses.map(s=>`<div class="gate"><span>${s.stage}</span><span class="state ${s.status}">${s.status}</span></div>`).join('')}</div><div class="callout dark"><h3>${blockers.length?'Paid generation is locked':'Request is ready to reserve'}</h3><p>${current.generation?'A request can be exported only after the required reviews and a current credit quote.':'No paid generation request is configured for this draft.'}</p><strong>${current.policy.maxCredits===null?'No project credit ceiling':current.policy.maxCredits+' credit cap'}</strong><p>Every request still needs a current quote and a recorded receipt. The web app has no billing access.</p></div><details><summary>What is blocking generation?</summary><ul>${blockers.map(b=>`<li>${e(b)}</li>`).join('')}</ul></details><div class="findings">${findings.map(f=>`<p><span class="tag">${f.level==='note'?'Remember':'Pending'}</span> ${e(f.message)}</p>`).join('')}</div></section></div>${current.preview.candidates?.length?`<div class="comparison">${current.preview.candidates.map(c=>`<article class="film-card"><h3>${e(c.profile)} candidate</h3>${media(c.url,'Final candidate: '+c.profile)}<p>SHA-256: ${e(c.sha256)}</p></article>`).join('')}</div>`:''}<h3 class="history-title">Decision history</h3><div class="history">${current.reviews.length?current.reviews.map(r=>`<article><div><b>${e(r.stage)} · ${e(r.decision)}</b><span>${e(r.reviewer)} / ${e(new Date(r.at).toLocaleString())}</span></div><p>${e(r.note)}</p><code>${e(r.inputHash.slice(0,16))}</code></article>`).join(''):'<p>No approvals have been invented or pre-filled. Record the first review when you have seen the work.</p>'}</div>`;}
function recordName(record:unknown):string{const name=(record as {name?:unknown}|null)?.name;return typeof name==='string'&&name?`“${name}”`:'A saved advert';}
function whyUnsaved(p:Project):string{
  const invalid=projectSchema.safeParse(JSON.parse(JSON.stringify(p))).error;
  if(invalid)return invalid.issues.some(i=>i.path.join('.').startsWith('script.lines'))?'A character line has a speaker but no words. Add the words and save again. A download needs repair before it can be imported.':'Some details are missing or not valid. Correct your last change and save again. A download needs repair before it can be imported.';
  if(drafts.problem()==='full')return 'This browser has run out of space. Download it before you close or refresh this page.';
  if(drafts.problem()==='blocked')return 'This browser is blocking saved data. Download it before you close or refresh this page.';
  return 'Save your last change, or download it before you close or refresh this page.';
}
function problems():string{
  const unsaved=drafts.unsaved();
  return (unsaved.length?`<div role="alert" class="notice problem unsaved">${unsaved.map(p=>`<div><p><b>“${e(p.name)}” is not saved.</b> ${e(whyUnsaved(p))}</p><button class="outline" data-download-unsaved="${e(p.id)}">Download</button></div>`).join('')}${drafts.problem()?'<button class="quiet" id="retrySave">Try saving again</button>':''}</div>`:'')+
    unreadable.map((r,i)=>`<div role="status" class="notice problem"><div><p><b>${e(recordName(r))} could not be opened.</b> It is still stored in this browser and your other adverts are not affected. Download a copy so it can be repaired.</p><button class="outline" data-download-unreadable="${i}">Download</button><button class="quiet" data-remove-unreadable="${i}" ${downloaded.has(r)?'':'hidden'}>Remove from this browser</button></div></div>`).join('');
}
function messages():string{return problems()+(notice?`<div role="status" class="notice">${e(notice)}</div>`:'');}
// Updates the messages alone, so words being typed elsewhere on the page are kept.
function showMessages():void{document.getElementById('messages')!.innerHTML=messages();bindMessages();}
function reviewSummary(p:Project):string{
  const latest=p.reviews.map(r=>r.at).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1);
  return latest?`${p.reviews.length} review decision${p.reviews.length===1?'':'s'}, latest ${new Date(latest).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'})}`:'no review decisions';
}
function open(p:Project):void{current=p;missing='';}
function addProject(p:Project,message:string):void{projects.push(p);open(p);saveNotice(message);}
function importProject(loaded:Project):void{
  const at=projects.findIndex(p=>p.id===loaded.id);const mine=projects[at];
  if(!mine){addProject(loaded,'Project imported. Review status is calculated from its current inputs.');return;}
  const changed=changedParts(mine,loaded);
  if(!changed.length){open(mine);notice='That file matches the advert you already have. Nothing was changed.';void draw();return;}
  const dialog=document.querySelector<HTMLDialogElement>('#importDialog')!;
  dialog.innerHTML=`<h2>You already have this advert</h2><p>The file differs from “${e(mine.name)}” in: ${e(changed.join(', '))}.</p>${changed.includes('review decisions')?`<p><b>In this browser:</b> ${e(reviewSummary(mine))}<br><b>In the file:</b> ${e(reviewSummary(loaded))}</p>`:''}<div class="button-row"><button class="primary" id="importBoth">Keep both</button><button class="outline" id="importReplace">Replace mine with the file</button><button class="quiet" id="importCancel">Cancel</button></div>`;
  document.getElementById('importBoth')!.onclick=()=>{const copy=importedCopy(loaded,projects);addProject(copy,`Both kept. The file was added as “${copy.name}”.`);};
  document.getElementById('importReplace')!.onclick=()=>{projects[at]=loaded;open(loaded);saveNotice('Your copy was replaced with the file.');};
  document.getElementById('importCancel')!.onclick=()=>dialog.close();
  dialog.showModal();
}
function missingDraft():string{
  const broken=unreadable.some(r=>(r as {id?:unknown}|null)?.id===missing);
  return `<div class="section-heading"><div><h2>${broken?'This draft could not be opened.':'This draft is not in this browser.'}</h2><p>${broken?'It is stored here but has a fault. Download a copy from the message above so it can be repaired, then import it.':'Drafts stay in the browser where they were written, so a link cannot bring one over from another device. Ask whoever sent the link to press Export project and send you the file, then import it here.'}</p></div></div><p class="small link-name">Draft in the link: ${e(missing)}</p><button class="primary" id="importMissing">Import project JSON</button><section class="here"><h3>Adverts in this browser</h3>${projects.map(p=>`<a href="${address(p.id,tab)}">${e(p.name)}</a>`).join('')}</section>`;
}
const here=()=>address(missing||current.id,tab);
// Back, Forward, refresh, a typed address and a copied link all arrive here.
function follow():void{
  const link=readAddress(location.hash),find=()=>projects.find(p=>p.id===link.project);
  notice='';
  // A draft made in another tab since this one opened. Saving brings it in.
  if(!find()&&loadDrafts(store).projects.some(p=>p.id===link.project)){drafts.save();notice=keptNote();}
  const found=find();
  if(found)open(found);else missing=link.project;
  tab=link.step;
  if(location.hash!==here())history.replaceState(null,'',here());
  void draw();
}
let drawing=0,drawn='';
async function draw():Promise<void>{
  const turn=++drawing;
  if(location.hash!==here())history.pushState(null,'',here());
  document.title=`${missing?'Draft not found':current.name} | ${steps.find(([id])=>id===tab)![2]} | VideoBase`;
  const locked=!!missing||(await generationBlockers(current)).length>0;
  const body=missing?missingDraft():tab==='creative'?creativeView(current):tab==='reference'?reference():tab==='voice'?voice():tab==='edit'?edit():await review();
  if(turn!==drawing)return;
  // Redrawing the same step after a save keeps open what was open, ahead of any fold bind() opens for unsaved words.
  const unfolded=drawn===here()?[...app.querySelectorAll('main details[open]')].map(d=>d.id):[];drawn=here();
  app.innerHTML=`<div class="shell"><aside><a class="wordmark" href="${address(missing||current.id,steps[0][0])}">video<span>base</span><i>■</i></a><p class="sidebar-label">Production workbench</p><nav>${steps.map(([id,n,label])=>`<button data-tab="${id}" class="${tab===id&&!missing?'active':''}" ${missing?'disabled':''}><span>${n}</span>${label}</button>`).join('')}</nav><div class="project-switch"><label for="projectSelect">Project</label><select id="projectSelect">${missing?'<option value="" selected disabled>Choose a project</option>':''}${projects.map(p=>`<option value="${p.id}" ${p.id===current.id&&!missing?'selected':''}>${e(p.name)}</option>`).join('')}</select><button class="quiet" id="newProject">+ New business</button><button class="quiet" id="importProject">Import project JSON</button><input type="file" id="projectFile" accept="application/json,.json" hidden></div><div class="sidebar-foot"><span class="lock-dot"></span>${locked?'Generation locked':'Ready to reserve a request'}<p>Make the edit work first.</p><a href="https://github.com/Kez6539/videobase" target="_blank" rel="noopener">Project source ↗</a></div></aside><div class="workspace"><header><div><span class="breadcrumb">VideoBase / Business adverts</span><h1>${missing?'Draft not found':e(current.name)}</h1></div>${missing?'':'<div class="header-actions"><span class="pill pending">In development</span><button class="outline" id="exportTop">Export project</button></div>'}</header><div id="messages">${messages()}</div><main>${body}</main><footer>Technical checks are evidence. They are not creative approval.<span>Nothing on this page spends credits.</span></footer></div></div><dialog id="newDialog"><form id="newForm"><h2>Start a new business advert</h2><p>Keep the workflow. Write a new idea for the business.</p><label class="field">Business name<input id="newName" required maxlength="80"></label><label class="field">Service or product<input id="newProduct" required maxlength="100"></label><div class="button-row"><button class="primary" type="submit">Create draft</button><button class="quiet" id="cancelNew" type="button">Cancel</button></div></form></dialog><dialog id="importDialog"></dialog>`;
  bind();
  for(const id of unfolded){const d=document.getElementById(id);if(d instanceof HTMLDetailsElement)d.open=true;}
}
function keptNote():string{const name=drafts.kept();return name?`Another tab had changed the same advert. Its version was kept as “${name}”.`:'';}
function save(message:string):string{const saved=drafts.save();releaseStored();return drafts.unsaved().includes(current)?keptNote():saved?[message,keptNote()].filter(Boolean).join(' '):'This browser could not save just now. This advert has no new changes to lose.';}
function saveNotice(message:string,button?:Element):void{if(button)savePressed(button);notice=save(message);void draw();}
// Puts the answer beside the button that was pressed, without redrawing what was typed.
function answer(id:string,text:string,saved=false):void{
  const box=document.getElementById(id);if(!box)return;
  if(notice){notice='';showMessages();}
  box.textContent=text;box.classList.toggle('saved',saved);box.hidden=false;
  box.focus({preventScroll:true});box.scrollIntoView({block:'center'});
}
const wordFields=(form:Element)=>[...form.querySelectorAll<HTMLTextAreaElement|HTMLInputElement|HTMLSelectElement>('textarea,input,select')];
// Words stay held until the browser has stored them. Anything typed since the button was pressed stays held too.
let pressed:{project:string;field:string;words:string|undefined}[]=[];
function savePressed(button:Element):void{for(const f of wordFields(button.closest('[data-form]')!))pressed.push({project:current.id,field:f.id,words:held.get(current.id,f.id)});}
// Words from a refused save. The advert on this page already has them, but the browser does not.
const refusedWords=(project:string,field:string)=>pressed.findLast(p=>p.project===project&&p.field===field&&p.words!==undefined)?.words;
function releaseStored():void{
  const unsaved=new Set(drafts.unsaved().map(p=>p.id));
  for(const p of pressed)if(!unsaved.has(p.project)&&held.get(p.project,p.field)===p.words)held.set(p.project,p.field,undefined);
  pressed=pressed.filter(p=>unsaved.has(p.project));
}
function bindForms():void{
  const project=current.id;
  for(const form of document.querySelectorAll<HTMLElement>('[data-form]')){
    const fields=wordFields(form),button=form.querySelector('button')!;
    button.insertAdjacentHTML('afterend','<p class="not-saved" role="status" hidden>Not saved yet. Closing this tab would lose it. <button class="quiet" type="button">Discard</button></p>');
    const note=button.nextElementSibling as HTMLElement,saved=new Map(fields.map(f=>[f,f.value]));
    const check=()=>{note.hidden=fields.every(f=>f.value===saved.get(f));};
    for(const f of fields){
      const words=held.get(project,f.id),refused=refusedWords(project,f.id);
      if(words===f.value&&refused===undefined)held.set(project,f.id,undefined);
      if(words===undefined||words===f.value||words===refused)continue;
      f.value=words;for(let d=f.closest('details');d;d=d.parentElement!.closest('details'))d.open=true;
    }
    check();
    form.addEventListener('input',()=>{for(const f of fields)held.set(project,f.id,f.value===saved.get(f)&&refusedWords(project,f.id)===undefined?undefined:f.value);check();});
    note.querySelector('button')!.onclick=()=>{
      if(!confirm('Discard these unsaved changes?'))return;
      for(const f of fields)f.value=saved.get(f)!;
      for(const f of fields)for(const type of ['input','change'])f.dispatchEvent(new Event(type,{bubbles:true}));
      button.focus();
    };
  }
}
async function saveBeside(id:string,message:string,kept='Your words are still in the form.'):Promise<void>{
  const project=current,text=save(message),saved=!drafts.problem()&&!drafts.unsaved().includes(project);
  notice='';await draw();
  const editor=document.getElementById(id)?.closest('details');if(editor)editor.open=true;
  answer(id,saved?text:`This browser could not save that. ${kept} The message at the top says what to do.`,saved);
}
function bindMessages():void{
  document.querySelectorAll<HTMLButtonElement>('[data-download-unsaved]').forEach(b=>b.onclick=()=>download(b.dataset['downloadUnsaved']+'.json',projects.find(p=>p.id===b.dataset['downloadUnsaved'])));
  document.getElementById('retrySave')?.addEventListener('click',()=>{drafts.save();releaseStored();notice=drafts.unsaved().length?'Tried again. Still not saved.':['Saved in this browser.',keptNote()].filter(Boolean).join(' ');if(drafts.unsaved().length)showMessages();else void draw();});
  document.querySelectorAll<HTMLButtonElement>('[data-download-unreadable]').forEach(b=>b.onclick=()=>{const record=unreadable[Number(b.dataset['downloadUnreadable'])];download('unreadable-advert.json',record);downloaded.add(record);showMessages();});
  document.querySelectorAll<HTMLButtonElement>('[data-remove-unreadable]').forEach(b=>b.onclick=()=>{const at=Number(b.dataset['removeUnreadable']);const record=unreadable[at];if(!confirm(`Remove ${recordName(record)} from this browser? Check you have the downloaded copy first.`))return;unreadable.splice(at,1);if(drafts.save())notice='Removed from this browser.';else{unreadable.splice(at,0,record);notice='It could not be removed. Nothing was changed.';}showMessages();});
}
function bind():void{
  bindMessages();
  bindForms();
  if(!missing)bindCreative(current,(message,answerId,button)=>{if(!answerId){saveNotice(message);return;}if(button)savePressed(button);void saveBeside(answerId,message,button?undefined:'');});
  document.getElementById('saveBrief')?.addEventListener('click',()=>{const next=structuredClone(current);for(const [key,id] of [['audience','briefAudience'],['problem','briefProblem'],['promise','briefPromise'],['action','briefAction'],['tone','briefTone']] as const)next.brief[key]=(document.getElementById(id) as HTMLTextAreaElement).value.trim();for(const [key,id] of [['headline','brandHeadline'],['cta','brandCta'],['destination','brandDestination']] as const)next.brand[key]=(document.getElementById(id) as HTMLTextAreaElement).value.trim();const source=(document.getElementById('briefSource') as HTMLInputElement).value.trim();next.brief.proof=source?[{claim:next.brief.promise,source}]:[];const refused=briefRefusal(next);if(refused){answer('briefReason',refused);return;}Object.assign(current,projectSchema.parse(next));savePressed(document.getElementById('saveBrief')!);void saveBeside('briefReason','Brief saved. Reviews are checked against these inputs.');});
  document.getElementById('saveStory')?.addEventListener('click',()=>{const text=(id:string)=>(document.getElementById(id) as HTMLInputElement|HTMLTextAreaElement).value;const refused=storyRefusal(text('closeDuration'),text('voiceEntry'));if(refused){answer('storyReason',refused);return;}current.script.premise=text(storyField('scriptPremise'));current.script.whyFunny=text(storyField('scriptReason'));const last=current.timeline.at(-1);if(last?.kind==='card')last.duration=Number(text('closeDuration'));current.policy.voiceStart=Number(text('voiceEntry'));savePressed(document.getElementById('saveStory')!);void saveBeside('storyReason','Edit direction saved. Re-render the pacing study before approving a changed timeline.');});
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset['tab']!;notice='';void draw();});
  document.querySelector<HTMLSelectElement>('#projectSelect')!.onchange=ev=>{open(projects.find(p=>p.id===(ev.target as HTMLSelectElement).value)!);notice='';void draw();};
  for(const id of ['exportTop','downloadProject'])document.getElementById(id)?.addEventListener('click',()=>download(current.id+'.json',current));
  document.getElementById('downloadReviews')?.addEventListener('click',()=>download(current.id+'-reviews.json',{projectId:current.id,reviews:current.reviews}));
  document.getElementById('saveVoice')?.addEventListener('click',()=>{current.script.closingCopy=(document.getElementById('closingCopy') as HTMLTextAreaElement).value;current.script.closingDelivery=(document.getElementById('closingDelivery') as HTMLTextAreaElement).value;current.voice.direction=(document.getElementById('voiceDirection') as HTMLTextAreaElement).value;saveNotice('Direction saved. Earlier reviews are checked against the changed inputs.',document.getElementById('saveVoice')!);});
  document.querySelectorAll<HTMLButtonElement>('[data-voice]').forEach(b=>b.onclick=()=>{const a=current.voice.auditions.find(v=>v.id===b.dataset['voice'])!;current.voice.auditions.forEach(v=>v.selected=v.id===a.id);current.voice.referenceName=a.name;current.voice.referenceUrl=a.url;current.voice.voiceId=a.voiceId??'';saveNotice('Reference selected. This does not approve a new voice recording.');});
  document.querySelectorAll<HTMLButtonElement>('[data-seek]').forEach(b=>b.onclick=()=>{const v=document.querySelector<HTMLVideoElement>('.study-player video');if(v){v.currentTime=Number(b.dataset['seek']);void v.play().catch(()=>{notice='Use the video play button to start playback.';});}});
  const all=[...document.querySelectorAll<HTMLMediaElement>('video,audio')];for(const m of all){let last=0;const playbackKey=evidenceKey(m.dataset['evidence']??'Media');m.addEventListener('play',()=>{all.filter(x=>x!==m).forEach(x=>x.pause());last=m.currentTime;});m.addEventListener('timeupdate',()=>{const delta=m.currentTime-last;last=m.currentTime;if(!m.paused&&!m.muted&&m.volume>0&&m.playbackRate===1&&document.visibilityState==='visible'&&delta>0&&delta<1.5){const ranges=recordPlayback(heardRanges.get(playbackKey)??[],m.currentTime-delta,m.currentTime,m.duration);heardRanges.set(playbackKey,ranges);listened.set(playbackKey,playedSeconds(ranges));}});m.addEventListener('pause',()=>{if(m.isConnected&&tab==='review')refreshNeeds();});m.closest('details')?.addEventListener('toggle',()=>{if(!m.checkVisibility())m.pause();});m.addEventListener('error',()=>{m.insertAdjacentHTML('afterend','<p class="media-error">This preview is unavailable. Do not approve it without watching or listening.</p>');});}
  const form=document.getElementById('reviewForm');
  form?.addEventListener('submit',ev=>{ev.preventDefault();void recordReview();});
  for(const id of ['reviewStage','reviewDecision'])document.getElementById(id)?.addEventListener('change',refreshNeeds);
  void showNeeds();
  document.getElementById('newProject')!.onclick=()=>document.querySelector<HTMLDialogElement>('#newDialog')!.showModal();document.getElementById('cancelNew')!.onclick=()=>document.querySelector<HTMLDialogElement>('#newDialog')!.close();
  document.getElementById('newForm')!.onsubmit=ev=>{ev.preventDefault();for(const id of ['newProduct','newName']){const input=document.getElementById(id) as HTMLInputElement;if(!input.value.trim()){input.setCustomValidity('Enter some words, not only spaces.');input.oninput=()=>input.setCustomValidity('');input.reportValidity();return;}}const name=(document.getElementById('newName') as HTMLInputElement).value.trim();const product=(document.getElementById('newProduct') as HTMLInputElement).value.trim();const next=structuredClone(original);next.id=newProjectId(name,projects);next.name=name;next.status='development';next.brief={...next.brief,business:name,product,audience:'[Write the audience]',problem:'[Write the specific problem]',promise:'[Write the supported service promise]',action:'[Choose one action]',proof:[]};next.brand={name,headline:'[Write the closing line]',background:'#171917',accent:'#768b53',ink:'#ffffff',cta:'[Choose one action]',destination:'[Add the destination]'};next.script={premise:'',whyFunny:'',lines:[],captions:[],closingCopy:'',closingDelivery:'',pronunciation:{}};next.voice.auditions.forEach(a=>a.selected=false);next.assets=[];next.timeline=[{id:'close',label:'Closing card',kind:'card',sourceStart:0,duration:5,audioUntil:0,spoken:false,speed:1,purpose:'Build the brief and script first.',voicePlaceholder:true}];next.creative=emptyCreative(name,product);delete next.authorization;next.reviews=[];next.delivery=null;next.generation=null;next.policy.maxCredits=0;next.preview.animaticUrl='';delete next.preview.animaticInputHash;delete next.preview.candidates;next.preview.animaticNote='No timing study yet. Complete the brief and script before producing footage.';tab='creative';addProject(next,'New draft created. No production media, approvals or spend settings were carried over.');};
  for(const id of ['importProject','importMissing'])document.getElementById(id)?.addEventListener('click',()=>document.getElementById('projectFile')!.click());document.querySelector<HTMLInputElement>('#projectFile')!.onchange=ev=>{const input=ev.target as HTMLInputElement;const file=input.files?.[0];if(!file)return;void file.text().then(text=>projectSchema.parse(JSON.parse(text))).then(importProject,()=>{notice='That file is not a valid VideoBase project. Nothing was changed.';showMessages();});input.value='';};
}
function readReview():{stage:string;decision:string;reviewer:string;note:string}{
  const value=(id:string)=>(document.getElementById(id) as HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement).value;
  return {stage:value('reviewStage'),decision:value('reviewDecision'),reviewer:value('reviewer'),note:value('reviewNote')};
}
const heard=(label:string)=>listened.get(evidenceKey(label))??0;
async function showNeeds():Promise<void>{
  const box=document.getElementById('reviewNeeds');if(!box)return;
  const {stage,decision}=readReview();
  const needs=decision==='approved'?await approvalRefusal(current,stage as Stage,heard):undefined;
  if(!box.isConnected)return;
  const now=readReview();if(now.stage!==stage||now.decision!==decision)return;
  box.textContent=needs??'';box.hidden=!needs;
}
function refreshNeeds():void{const last=document.querySelector<HTMLElement>('.reason');if(last)last.hidden=true;void showNeeds();}
async function recordReview():Promise<void>{
  if(recording)return;
  recording=true;
  try{
    const project=current,form=document.getElementById('reviewForm')!,typed=readReview(),stage=typed.stage as Stage,decision=typed.decision as 'approved'|'changes',reviewer=typed.reviewer.trim(),note=typed.note.trim();
    // The second tap of a double tap lands on the cleared form. Keep the saved answer on screen.
    if(!reviewer&&!note&&document.querySelector('#reviewReason.saved:not([hidden])'))return;
    const refused=[reviewTextRefusal(reviewer,note),decision==='approved'?await approvalRefusal(project,stage,heard):undefined].filter(Boolean).join(' ');
    if(refused){document.getElementById('reviewNeeds')!.hidden=true;answer('reviewReason',refused);return;}
    const evidence=[`Reviewed ${stage} on the VideoBase workbench`,...Array.from(listened,([label,seconds])=>`${label}: ${seconds.toFixed(1)} seconds played`)];
    project.reviews.push({stage,inputHash:await stageHash(project,stage),decision,reviewer,at:new Date().toISOString(),note,evidence});
    savePressed(form);
    await saveBeside('reviewReason','Decision saved in this browser. Download the review receipt to keep it with the project.','Your decision is in the history below.');
  }finally{recording=false;}
}
window.addEventListener('beforeunload',ev=>{if(drafts.unsaved().length||held.atRisk())ev.preventDefault();});
window.addEventListener('hashchange',follow);
follow();
