import {recordPlayback,playedSeconds,watchPlayback,type PlaybackRange} from './evidence.ts';
import rejectedVisual from '../examples/defined-detail-colour-visual.json';
import bluePlan from '../examples/defined-detail-colour.json';
import latest from '../examples/defined-detail-taxi.json';
import {creativeView,bindCreative} from './creative.ts';
import {rejectionReason} from '../src/creative.ts';
import raw from '../examples/defined-detail.json';
import {projectSchema,recordingIdentity,fingerprint,stages,stageHash,reviewStatus,audit,generationBlockers,isPlaceholder,timelineDuration,type Project,type Stage} from '../src/project.ts';
import {loadDrafts,trackSaves,newDraft,addShotList,ownVoice,importedCopy,changedParts} from './drafts.ts';
import {planShots} from '../src/shots.ts';
import {address,readAddress,steps} from './address.ts';
import {editBrief} from './brief.ts';
import {projectStatus} from './status.ts';
import {holdWords} from './held.ts';
import {films,filmNote,isCurrent,wrongFile,type Film} from './films.ts';
import {briefWords,openingStage,scriptWords,spendWords,spokenLines} from './covers.ts';
import {approvalRefusal,briefRefusal,reviewTextRefusal,storyRefusal} from './refusals.ts';
import './style.css';

const app=document.querySelector<HTMLDivElement>('#app')!;
const original=projectSchema.parse(raw);
const store={getItem:(k:string)=>localStorage.getItem(k),setItem:(k:string,v:string)=>localStorage.setItem(k,v)};
const {projects,unreadable}=loadDrafts(store);
if(!projects.length)projects.push(projectSchema.parse(structuredClone(latest)),projectSchema.parse(structuredClone(bluePlan)),projectSchema.parse(structuredClone(rejectedVisual)),structuredClone(original));
else if(!projects.some(p=>p.id===latest.id))projects.unshift(projectSchema.parse(structuredClone(latest)));
for(const project of projects)if(project.id===latest.id)project.brief.format='acted-comedy';
// Files and saved copies of this cut from before it was turned down still say it is in development.
function keepRejected(p:Project):void{if(p.id===rejectedVisual.id){p.status='rejected';p.preview.animaticNote=rejectedVisual.preview.animaticNote;}}
for(const project of projects)keepRejected(project);
for(const project of projects){ownVoice(project,original);addShotList(project);}
const drafts=trackSaves(store,projects,unreadable);
const downloaded=new Set<unknown>();
let current=projects.find(p=>p.id===latest.id)??projects[0]!;
let tab='creative';let notice='';
// The stage on show in Review & credits. Left open, the page picks the next one to decide.
let stage:Stage|undefined;
// The project named in the address when this browser does not have it.
let missing='';
const held=holdWords({getItem:k=>sessionStorage.getItem(k),setItem:(k,v)=>sessionStorage.setItem(k,v)});
const heardRanges=new Map<string,PlaybackRange[]>();
// Films chosen from this computer, by fingerprint. Each plays from the bytes that were checked, so changing the file later cannot change what is watched.
const chosen=new Map<string,string>();
let shown=new AbortController();
let recording=false;
const isChosen=(sha256:string)=>chosen.has(sha256);
const fileOnShow=(film:Film)=>film.record&&isChosen(film.record.sha256)?film.record.sha256:undefined;
const playing=(film:Film)=>chosen.get(fileOnShow(film)??'')??film.link?.url;
async function filmsOf(p:Project):Promise<Film[]>{const edit=await stageHash(p,'animatic');return [...films(p,'animatic',edit),...films(p,'final',edit)];}
// A film is known by the address in its player, so a linked film and a checked file never share watching time.
function evidenceKey(project:Project,label:string,url?:string|null):string{
  const asset=project.assets.find(a=>a.id===project.voice.recordingAsset);
  const identity=label==='Business-specific voice recording'?[project.voice.recordingUrl,asset?.sha256,project.voice.recordingScriptHash].join('|'):url;
  return [project.id,label,identity].join('|');
}
async function listen(project:Project):Promise<(label:string)=>number>{const all=await filmsOf(project);return label=>{const film=all.find(f=>f.label===label);return playedSeconds(heardRanges.get(evidenceKey(project,label,film&&playing(film)))??[]);};}
// The players a decision on each stage depends on. Nothing else played belongs in its record.
async function watched(p:Project,stage:Stage):Promise<string[]>{
  const edit=await stageHash(p,'animatic'),heard=await listen(p),line=(label:string,rest='')=>heard(label)>0?[`${label}: ${heard(label).toFixed(1)} seconds played${rest}`]:[];
  if(stage==='voice')return line('Business-specific voice recording');
  // A film can be watched after its edit has moved on. The record must not credit that to the current edit.
  return films(p,stage,edit).flatMap(film=>{const file=fileOnShow(film);return line(film.label,(file?`, file fingerprint ${file}`:'')+(file&&isCurrent(film,edit)?'':', not confirmed as the current edit'));});
}
const e=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
function download(name:string,value:unknown):void{const blob=new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
function media(url:string,label:string,poster?:string):string{return `<video controls playsinline preload="metadata" data-evidence="${e(label)}" ${poster?`poster="${e(poster)}"`:''} src="${e(url)}" aria-label="${e(label)}"></video>`;}
function field(label:string,id:string,value:string,rows=3):string{return `<label class="field">${e(label)}<textarea id="${id}" rows="${rows}">${e(value)}</textarea></label>`;}
// The address plays until the rendered file is chosen. Only that file can be checked.
function player(film:Film,edit:string):string{
  const file=fileOnShow(film),checked=!!file&&isCurrent(film,edit),url=playing(film);
  // A film turned down before files were recorded is only kept to compare.
  const note=current.status==='rejected'&&film.link&&!film.record?.inputHash?'':`<p class="pending-note ${checked?'checked':''}" id="film-${film.id}" tabindex="-1">${e(filmNote(film,edit,!!file))}</p>`;
  const choose=!file&&isCurrent(film,edit)?`<div class="choose-film"><button type="button" class="outline" data-choose="${film.id}">Choose the ${e(film.name)}</button><input type="file" accept="video/mp4,.mp4" id="file-${film.id}" aria-label="${e(film.name)} file" hidden><p class="small">${film.record?.path?`Rendered to ${e(film.record.path)}. `:''}The file is not uploaded.</p>${reason('filmReason-'+film.id)}</div>`:'';
  return note+choose+(url?media(url,film.label):'');
}
async function chooseFilm(id:Film['id'],file:File):Promise<void>{
  // While a large film is read, another tab's save can replace the open advert with a newer copy, so go by its id.
  const project=current.id,box='filmReason-'+id,say=(text:string)=>{if(current.id===project)answer(box,text);};
  let bytes:ArrayBuffer;
  try{bytes=await file.arrayBuffer();}catch{say('That file could not be read. Choose it again.');return;}
  const sha256=await fingerprint(bytes),all=await filmsOf(projects.find(p=>p.id===project)!),film=all.find(f=>f.id===id);
  if(!film)return;
  const refused=wrongFile(film,all.filter(f=>f!==film),sha256);
  if(refused){say(refused);return;}
  if(!isChosen(sha256))chosen.set(sha256,URL.createObjectURL(new Blob([bytes],{type:'video/mp4'})));
  if(current.id!==project||!document.getElementById(box))return;
  await draw();
  const note=document.getElementById('film-'+id);note?.focus({preventScroll:true});note?.scrollIntoView({block:'center'});
}
const stepName=()=>e(steps.find(([id])=>id===tab)![2]);
const reason=(id:string)=>`<p class="reason" id="${id}" tabindex="-1" hidden></p>`;
// With ideas on the page before, the story is written there and copied into the script.
function scriptEditor():string{return `<details class="brief-editor"><summary>${current.creative?'Change the timing':'Edit the story and timing'}</summary><div class="editor-card" data-form>${current.creative?'':field('The premise','scriptPremise',current.script.premise)+field('Why the idea works','scriptReason',current.script.whyFunny)}<label class="field">Closing card hold, in seconds<input id="closeDuration" type="number" min="4.4" max="15" step="0.1" value="${current.timeline.at(-1)?.duration??5}"></label><label class="field">Narrator entry, in seconds<input id="voiceEntry" type="number" min="0" max="60" step="0.1" value="${current.policy.voiceStart}"></label><p class="small">Spoken lines always play at their original speed. Shot lengths and trims are changed in the project file.</p>${reason('storyReason')}<button class="primary" id="saveStory">Save the timing</button></div></details>`;}
function reference():string{return `<div class="section-heading"><div><h2>${stepName()}</h2><p>The CTN set is the reference you chose. The first Defined Detail cut is a rejected comparison.</p></div><a class="text-link" href="https://meetingai.comparethenetworks.com/ads/media/facebook-ready/index.html" target="_blank" rel="noopener">Open the full CTN set ↗</a></div><div class="comparison"><article class="film-card"><div class="film-label"><span class="dot good"></span>${e(current.comparison.referenceLabel)}<span class="tag">Reference</span></div>${media(current.comparison.referenceUrl,'CTN reference advert',current.preview.referencePoster)}<p>Listen to the brand voice. Notice where it starts and how long the close holds.</p></article><article class="film-card"><div class="film-label"><span class="dot bad"></span>${e(current.comparison.rejectedLabel)}<span class="tag rejected">Rejected</span></div>${media(current.comparison.rejectedUrl,'Rejected Defined Detail advert',current.preview.rejectedPoster)}<p>Keiron’s feedback: the voice and pace are rushed. Passing a file check did not make this a good advert.</p></article></div><div class="table-wrap"><table><thead><tr><th>Decision</th><th>CTN reference</th><th>What went wrong</th><th>Rule for the next edit</th></tr></thead><tbody>${current.comparison.notes.map(n=>`<tr><th>${e(n.topic)}</th><td>${e(n.reference)}</td><td>${e(n.rejected)}</td><td>${e(n.rule)}</td></tr>`).join('')}</tbody></table></div>`;}
function recordingNote():string{
  const {state,label,text}=recordingIdentity(current),record=current.voice.recordingProvenance?.reportUrl;
  return `<p class="pending-note" id="recordingIdentity"><b>${label}.</b> ${text} This is not a listening approval.</p>${state!=='missing'&&record?`<a class="text-link" href="${e(record)}" target="_blank" rel="noopener">Open the supporting record ↗</a>`:''}`;
}
// The ideas page writes these words from the business, service and action. Changing them here as well would make the two disagree.
function closingWords():string{return current.creative?`<div class="closing-words"><p>${e(current.script.closingCopy.trim()||'Not written yet.')}</p><button class="quiet" id="editClose">Change these words on Ideas &amp; service</button></div>`:'';}
const pronunciation=()=>Object.keys(current.script.pronunciation).length?`<div class="pronunciation"><span>Pronunciation</span>${Object.entries(current.script.pronunciation).map(([word,sound])=>`<p><b>${e(word)}</b> ${e(sound)}</p>`).join('')}</div>`:'';
const businessRecording=()=>current.voice.recordingUrl?`${recordingNote()}<audio controls src="${e(current.voice.recordingUrl)}" data-evidence="Business-specific voice recording" aria-label="Business recording"></audio>`:`<p class="pending-note">${current.voice.recordingAsset?'The recording file was replaced. Attach it again to add its preview, length and voice evidence.':'Business-specific recording: not recorded.'} Voice approval is unavailable.</p>`;
function voice():string{return `<div class="section-heading"><div><h2>${stepName()}</h2><p>Listening costs nothing. A preview sets the tone only: the closing words still need their own recording, and someone to listen to it.</p></div></div><div class="voice-layout"><div><div class="voice-list">${current.voice.auditions.map(a=>`<article class="voice-card ${a.selected?'selected':''}"><div><h3>${e(a.name)}</h3>${a.selected?'<span class="tag">Selected reference</span>':''}</div><p>${e(a.script)}</p><audio controls preload="metadata" src="${e(a.url)}" data-evidence="Voice reference: ${e(a.name)}" aria-label="${e(a.name)} preview"></audio>${a.selected?reason('voiceChosen'):`<button class="outline" data-voice="${e(a.id)}">Use as voice reference</button>`}</article>`).join('')}</div></div><section class="editor-card"><h3>The closing words</h3>${closingWords()}<div data-form>${current.creative?'':field('Words to record','closingCopy',current.script.closingCopy,4)}${field('Delivery direction','closingDelivery',current.script.closingDelivery,4)}${field('Voice character','voiceDirection',current.voice.direction,4)}${pronunciation()}${current.voice.recordingUrl?'<h3>Business recording</h3>':''}${businessRecording()}${reason('voiceReason')}<button class="primary" id="saveVoice">Save the direction</button></div></section></div>`;}
function study(film:Film|undefined,edit:string):string{return film?player(film,edit)+(playing(film)?`<p class="pending-note">${current.voice.recordingAsset?'Draft with the imported voice. Review the actual delivery with the picture.':'A timing study, not a finished advert. Silence in the closing read is intentional.'}</p>`:''):'<div class="callout">No timing study has been rendered for this project.</div>';}
async function edit():Promise<string>{const now=await stageHash(current,'animatic'),film=films(current,'animatic',now)[0],plays=!!film&&!!playing(film);let at=0;return `<div class="section-heading"><div><h2>${stepName()}</h2>${current.status==='rejected'&&rejectionReason(current)===current.preview.animaticNote.trim()?'':`<p>${e(current.preview.animaticNote)}</p>`}</div><span class="pill">${timelineDuration(current).toFixed(1)} sec</span></div><div class="edit-layout"><div class="study-player">${study(film,now)}</div><div class="timeline-editor"><div class="timeline">${current.timeline.map(shot=>{const start=at;at+=shot.duration;const press=plays?'button':'div';return `<${press} class="beat" ${press==='button'?`data-seek="${start}"`:''}><span class="beat-time">${start.toFixed(1)}–${at.toFixed(1)}</span><div><strong>${e(shot.label)}</strong><p>${e(shot.purpose)}</p>${isPlaceholder(shot)?'<span class="voice-marker">No footage yet.</span> ':''}${shot.voicePlaceholder?'<span class="voice-marker">Space reserved for the new voice</span>':''}</div><span class="duration">${shot.duration.toFixed(1)}s</span></${press}>`;}).join('')}</div><div class="metrics"><div><b>${current.policy.minEndcardSeconds}s</b><span>Minimum closing hold</span></div><div><b>${current.policy.voiceStart.toFixed(1)}s</b><span>Planned narrator entry</span></div></div>${scriptEditor()}<h3>${current.script.format==='caption-led'?'Visible opening copy':'What the characters say'}</h3>${current.script.format!=='caption-led'&&!current.script.lines.length?'<p class="small">No lines yet. Write them in an idea on Ideas &amp; service.</p>':''}${spokenLines(current)}</div></div>`;}
const stageNames:Record<Stage,string>={brief:'Brief',script:'Script',voice:'Voice recording',animatic:'Pacing study',spend:'Spend',final:'Finished films'};
const stateNames={pending:'Not reviewed',approved:'Approved',changes:'Needs changes',stale:'Changed since review'} as const;
// What the stage covers: the words, the recording or the films, ready to read, hear or watch.
async function covers(on:Stage):Promise<string>{
  if(on==='brief')return briefWords(current);
  if(on==='script')return scriptWords(current);
  if(on==='voice')return `<h4>The words it should say</h4><p>${e(current.script.closingCopy.trim()||'Not written yet.')}</p>${pronunciation()}${businessRecording()}`;
  if(on==='spend')return spendWords(current);
  const now=await stageHash(current,'animatic'),shown=films(current,on,now);
  if(on==='animatic')return `<article class="film-card">${study(shown[0],now)}</article>`;
  return shown.length?`<div class="comparison">${shown.map(f=>`<article class="film-card"><h3>${current.status==='rejected'?`Rejected cut, ${e(f.id)}`:e(f.name)}</h3>${player(f,now)}</article>`).join('')}</div>`:'<p class="pending-note">No finished films have been rendered for this advert.</p>';
}
async function review(on:Stage):Promise<string>{const findings=await audit(current);const blockers=await generationBlockers(current);
  // The page header gives a rejection and its reason, the list of stages gives their state, and the footer says what checks cannot judge.
  const said=new Set([...findings.filter(f=>f.code==='project-rejected').map(f=>f.message),...stages.flatMap(s=>Object.keys(stateNames).map(state=>s+': '+state))]);
  const left=blockers.filter(b=>!said.has(b)),notes=findings.filter(f=>f.level==='note'&&!['editorial-judgment','human-judgment'].includes(f.code));
  const list=(id:string,title:string,items:string[])=>items.length?`<details class="fold" id="${id}"><summary><b>${title}</b><span class="tag">${items.length}</span></summary><div class="fold-body"><ul>${items.map(i=>`<li>${e(i)}</li>`).join('')}</ul></div></details>`:'';
  const statuses=await Promise.all(stages.map(async stage=>({stage,status:await reviewStatus(current,stage)})));return `<div class="section-heading"><div><h2>${stepName()}</h2><p>An approval covers the script, voice, files and edit as they are now. Change one of them and it needs reviewing again.</p></div></div><div class="review-layout"><section class="editor-card"><h3>Record your feedback</h3><label class="field">Stage<select id="reviewStage" autocomplete="off">${stages.map(s=>`<option value="${s}" ${s===on?'selected':''}>${stageNames[s]}</option>`).join('')}</select></label><div class="covers" id="covers" data-stage="${on}">${await covers(on)}</div><form id="reviewForm" data-form novalidate><label class="field">Decision<select id="reviewDecision"><option value="changes">Needs changes</option><option value="approved">Approve these inputs</option></select></label><p class="pending-note" id="reviewNeeds" role="status" hidden></p><label class="field">Your name<input id="reviewer" autocomplete="name" placeholder="Name of the person reviewing"></label>${field('What works, or what needs to change?','reviewNote','',4)}${reason('reviewReason')}<button class="primary" type="submit">Save this decision</button></form><p class="small">Decisions stay in this browser. Download the receipt to keep them with the project.</p><div class="button-row"><button class="outline" id="downloadReviews">Download review receipt</button></div></section><section><div class="gates">${statuses.map(s=>`<div class="gate"><span>${stageNames[s.stage]}</span><span class="state ${s.status}">${stateNames[s.status]}</span></div>`).join('')}</div><div class="callout dark"><h3>${blockers.length?'Paid generation is locked':'Request is ready to reserve'}</h3><p>${current.generation?'A request can be exported only after the required reviews and a current credit quote.':'No paid generation request is configured for this draft.'}</p><strong>${current.policy.maxCredits===null?'No project credit ceiling':current.policy.maxCredits+' credit cap'}</strong><p>Every request still needs a current quote and a recorded receipt.</p></div>${left.length||notes.length?`<div class="folds after">${list('left','Left before paid generation',left)}${list('notes','Check by watching and listening',notes.map(f=>f.message))}</div>`:''}</section></div><h3 class="history-title">Decision history</h3><div class="history">${current.reviews.length?current.reviews.map(r=>`<article><div><b>${stageNames[r.stage]} · ${r.decision==='approved'?'Approved':'Needs changes'}</b><span>${e(r.reviewer)} / ${e(new Date(r.at).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'}))}</span></div><p>${e(r.note)}</p><code>${e(r.inputHash.slice(0,16))}</code></article>`).join(''):'<p>No decisions yet.</p>'}</div>`;}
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
function open(p:Project):void{if(p.id!==(missing||current.id))stage=undefined;current=p;missing='';}
function addProject(p:Project,message:string):void{projects.push(p);open(p);saveNotice(message);}
function importProject(loaded:Project):void{
  ownVoice(loaded,original);keepRejected(loaded);addShotList(loaded);
  const at=projects.findIndex(p=>p.id===loaded.id);const mine=projects[at];
  if(!mine){addProject(loaded,'Project imported. Review status is calculated from its current inputs.');return;}
  const changed=changedParts(mine,loaded);
  if(!changed.length){open(mine);notice='That file matches the advert you already have. Nothing was changed.';void draw();return;}
  const dialog=document.querySelector<HTMLDialogElement>('#importDialog')!;
  dialog.innerHTML=`<h2>You already have this advert</h2><p>The file differs from “${e(mine.name)}” in: ${e(changed.join(', '))}.</p>${changed.includes('review decisions')?`<p><b>In this browser:</b> ${e(reviewSummary(mine))}<br><b>In the file:</b> ${e(reviewSummary(loaded))}</p>`:''}<div class="button-row"><button class="primary" id="importBoth">Keep both</button><button class="outline" id="importReplace">Replace mine with the file</button><button class="quiet" id="importCancel">Cancel</button></div>`;
  document.getElementById('importBoth')!.onclick=()=>{const copy=importedCopy(loaded,projects);addProject(copy,`Both kept. The file was added as “${copy.name}”.`);};
  document.getElementById('importReplace')!.onclick=()=>{
    // Unsaved claims are held by position, so they would land beside another claim's source.
    for(let i=0;i<=mine.brief.proof.length;i++)for(const box of ['briefClaim-','briefSource-'])held.set(mine.id,box+i,undefined);
    projects[at]=loaded;open(loaded);stage=undefined;saveNotice('Your copy was replaced with the file.');
  };
  document.getElementById('importCancel')!.onclick=()=>dialog.close();
  dialog.showModal();
}
function missingDraft():string{
  const broken=unreadable.some(r=>(r as {id?:unknown}|null)?.id===missing);
  return `<div class="section-heading"><div><h2>${broken?'This draft could not be opened.':'This draft is not in this browser.'}</h2><p>${broken?'It is stored here but has a fault. Download a copy from the message above so it can be repaired, then import it.':'Drafts stay in the browser where they were written, so a link cannot bring one over from another device. Ask whoever sent the link to press Export project and send you the file, then import it here.'}</p></div></div><p class="small link-name">Draft in the link: ${e(missing)}</p><button class="primary" id="importMissing">Import project JSON</button><section class="here"><h3>Adverts in this browser</h3>${projects.map(p=>`<a href="${address(p.id,tab)}">${e(p.name)}</a>`).join('')}</section>`;
}
const here=()=>address(missing||current.id,tab,tab==='review'?stage:undefined);
// Back, Forward, refresh, a typed address and a copied link all arrive here.
function follow():void{
  const link=readAddress(location.hash),find=()=>projects.find(p=>p.id===link.project);
  notice='';
  // A draft made in another tab since this one opened. Saving brings it in.
  if(!find()&&loadDrafts(store).projects.some(p=>p.id===link.project)){drafts.save();notice=keptNote();}
  const found=find();
  if(found)open(found);else missing=link.project;
  // Words not saved yet belong to the stage they were written about, whichever stage the address names.
  tab=link.step;stage=held.get(link.project,'reviewStage')?undefined:link.stage;
  if(location.hash!==here())history.replaceState(null,'',here());
  void draw();
}
let drawing=0,drawn='';
async function draw():Promise<void>{
  const turn=++drawing;
  const arrived=location.hash===here();
  if(tab==='review'&&!missing&&!stage){
    const project=current,next=stages.find(s=>s===held.get(project.id,'reviewStage'))??await openingStage(project);
    if(turn!==drawing)return;
    stage??=next;
  }
  // An address without a stage gains one in place, so Back does not land on it and come straight here again.
  if(location.hash!==here())history[arrived?'replaceState':'pushState'](null,'',here());
  document.title=`${missing?'Draft not found':current.name} | ${steps.find(([id])=>id===tab)![2]} | VideoBase`;
  const locked=!!missing||(await generationBlockers(current)).length>0;
  const on=stage,body=missing?missingDraft():tab==='creative'?creativeView(current):tab==='reference'?reference():tab==='voice'?voice():tab==='edit'?await edit():await review(on!);
  const status=missing?undefined:await projectStatus(current);
  if(turn!==drawing)return;
  // Another stage was chosen meanwhile. Never leave the form on a different one.
  if(on!==stage)return draw();
  // Redrawing the same step after a save keeps open what was open, ahead of any fold bind() opens for unsaved words.
  const unfolded=drawn===here()?[...app.querySelectorAll('main details[open]')].map(d=>d.id):[];drawn=here();
  app.innerHTML=`<div class="shell"><aside><a class="wordmark" href="${address(missing||current.id,steps[0][0])}">video<span>base</span><i>■</i></a><p class="sidebar-label">Production workbench</p><nav>${steps.map(([id,n,label])=>`<button data-tab="${id}" class="${tab===id&&!missing?'active':''}" ${missing?'disabled':''}><span>${n}</span>${label}</button>`).join('')}</nav><div class="project-switch"><label for="projectSelect">Project</label><select id="projectSelect">${missing?'<option value="" selected disabled>Choose a project</option>':''}${projects.map(p=>`<option value="${p.id}" ${p.id===current.id&&!missing?'selected':''}>${e(p.name)}</option>`).join('')}</select><button class="quiet" id="newProject">+ New business</button><button class="quiet" id="importProject">Import project JSON</button><input type="file" id="projectFile" accept="application/json,.json" hidden></div><div class="sidebar-foot"><span class="lock-dot"></span>${locked?'Generation locked':'Ready to reserve a request'}<p>Make the edit work first.</p><a href="https://github.com/Kez6539/videobase" target="_blank" rel="noopener">Project source ↗</a></div></aside><div class="workspace"><header><div><span class="breadcrumb">VideoBase / Business adverts</span><h1>${missing?'Draft not found':e(current.name)}</h1>${status?.reason?`<p class="status-reason">${e(status.reason)}</p>`:''}</div>${status?`<div class="header-actions"><span class="pill ${current.status==='rejected'?'rejected':'pending'}">${status.label}</span><button class="outline" id="exportTop">Export project</button></div>`:''}</header><div id="messages">${messages()}</div><main>${body}</main><footer>Technical checks are evidence. They are not creative approval.<span>Nothing on this page spends credits.</span></footer></div></div><dialog id="newDialog"><form id="newForm"><h2>Start a new business advert</h2><p>Keep the workflow. Write a new idea for the business.</p><label class="field">Business name<input id="newName" required maxlength="80"></label><label class="field">Service or product<input id="newProduct" required maxlength="100"></label><div class="button-row"><button class="primary" type="submit">Create draft</button><button class="quiet" id="cancelNew" type="button">Cancel</button></div></form></dialog><dialog id="importDialog"></dialog>`;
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
function bindPlayers():void{
  shown.abort();shown=new AbortController();const all=[...document.querySelectorAll<HTMLMediaElement>('video,audio')];for(const m of all){const playbackKey=evidenceKey(current,m.dataset['evidence']??'Media',m.getAttribute('src'));m.addEventListener('play',()=>{all.filter(x=>x!==m).forEach(x=>x.pause());});watchPlayback(m,shown.signal,(start,end,elapsed)=>heardRanges.set(playbackKey,recordPlayback(heardRanges.get(playbackKey)??[],start,end,m.duration,elapsed)));m.addEventListener('pause',()=>{if(m.isConnected&&tab==='review')refreshNeeds();});m.closest('details')?.addEventListener('toggle',()=>{if(!m.checkVisibility())m.pause();});m.addEventListener('error',()=>{m.insertAdjacentHTML('afterend','<p class="media-error">This preview is unavailable. Do not approve it without watching or listening.</p>');});}
  document.querySelectorAll<HTMLButtonElement>('[data-choose]').forEach(b=>{const id=b.dataset['choose'] as Film['id'],input=document.getElementById('file-'+id) as HTMLInputElement;b.onclick=()=>input.click();input.onchange=()=>{const file=input.files?.[0];if(file)void chooseFilm(id,file);input.value='';};});
}
function bind():void{
  bindMessages();
  bindForms();
  if(!missing)bindCreative(current,(message,answerId,button)=>{planShots(current);if(!answerId){saveNotice(message);return;}if(button)savePressed(button);void saveBeside(answerId,message,button?undefined:'');});
  document.getElementById('saveBrief')?.addEventListener('click',()=>{const next=editBrief(current,id=>(document.getElementById(id) as HTMLInputElement|HTMLTextAreaElement).value);const refused=briefRefusal(next);if(refused){answer('briefReason',refused);return;}Object.assign(current,projectSchema.parse(next));savePressed(document.getElementById('saveBrief')!);void saveBeside('briefReason','Brief saved. Reviews are checked against these inputs.');});
  document.getElementById('saveStory')?.addEventListener('click',()=>{const text=(id:string)=>(document.getElementById(id) as HTMLInputElement|HTMLTextAreaElement).value;const refused=storyRefusal(text('closeDuration'),text('voiceEntry'));if(refused){answer('storyReason',refused);return;}if(!current.creative){current.script.premise=text('scriptPremise');current.script.whyFunny=text('scriptReason');}const last=current.timeline.at(-1);if(last?.kind==='card')last.duration=Number(text('closeDuration'));current.policy.voiceStart=Number(text('voiceEntry'));savePressed(document.getElementById('saveStory')!);void saveBeside('storyReason','Timing saved. Render the pacing study again before approving it.');});
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b=>b.onclick=()=>{if(tab!==b.dataset['tab'])stage=undefined;tab=b.dataset['tab']!;notice='';void draw();});
  document.querySelector<HTMLSelectElement>('#projectSelect')!.onchange=ev=>{open(projects.find(p=>p.id===(ev.target as HTMLSelectElement).value)!);notice='';void draw();};
  document.getElementById('exportTop')?.addEventListener('click',()=>download(current.id+'.json',current));
  document.getElementById('downloadReviews')?.addEventListener('click',()=>download(current.id+'-reviews.json',{projectId:current.id,reviews:current.reviews}));
  document.getElementById('saveVoice')?.addEventListener('click',()=>{const words=document.getElementById('closingCopy') as HTMLTextAreaElement|null;if(words)current.script.closingCopy=words.value;current.script.closingDelivery=(document.getElementById('closingDelivery') as HTMLTextAreaElement).value;current.voice.direction=(document.getElementById('voiceDirection') as HTMLTextAreaElement).value;savePressed(document.getElementById('saveVoice')!);void saveBeside('voiceReason','Direction saved. An approval given before a change needs reviewing again.');});
  document.getElementById('editClose')?.addEventListener('click',async()=>{tab='creative';notice='';await draw();const fold=document.getElementById('close') as HTMLDetailsElement|null;if(!fold)return;fold.open=true;fold.scrollIntoView({block:'center'});fold.querySelector('summary')!.focus({preventScroll:true});});
  document.querySelectorAll<HTMLButtonElement>('[data-voice]').forEach(b=>b.onclick=()=>{const a=current.voice.auditions.find(v=>v.id===b.dataset['voice'])!;current.voice.auditions.forEach(v=>v.selected=v.id===a.id);current.voice.referenceName=a.name;current.voice.referenceUrl=a.url;current.voice.voiceId=a.voiceId??'';void saveBeside('voiceChosen','Selected. This does not approve a recording.','');});
  document.querySelectorAll<HTMLButtonElement>('[data-seek]').forEach(b=>b.onclick=()=>{const v=document.querySelector<HTMLVideoElement>('.study-player video');if(v){v.currentTime=Number(b.dataset['seek']);v.scrollIntoView({block:'nearest'});void v.play().catch(()=>{});}});
  bindPlayers();
  const form=document.getElementById('reviewForm');
  form?.addEventListener('submit',ev=>{ev.preventDefault();void recordReview();});
  const project=current.id;
  form?.addEventListener('input',()=>keepStage(project));
  document.getElementById('reviewDecision')?.addEventListener('change',refreshNeeds);
  document.getElementById('reviewStage')?.addEventListener('change',()=>{if(current.id!==project)return;keepStage(project);void showStage();});
  void showNeeds();
  document.getElementById('newProject')!.onclick=()=>document.querySelector<HTMLDialogElement>('#newDialog')!.showModal();document.getElementById('cancelNew')!.onclick=()=>document.querySelector<HTMLDialogElement>('#newDialog')!.close();
  document.getElementById('newForm')!.onsubmit=ev=>{ev.preventDefault();for(const id of ['newProduct','newName']){const input=document.getElementById(id) as HTMLInputElement;if(!input.value.trim()){input.setCustomValidity('Enter some words, not only spaces.');input.oninput=()=>input.setCustomValidity('');input.reportValidity();return;}}const name=(document.getElementById('newName') as HTMLInputElement).value.trim();const product=(document.getElementById('newProduct') as HTMLInputElement).value.trim();const next=newDraft(original,name,product,projects);tab='creative';addProject(next,'New draft created. No production media, approvals or spend settings were carried over.');};
  for(const id of ['importProject','importMissing'])document.getElementById(id)?.addEventListener('click',()=>document.getElementById('projectFile')!.click());document.querySelector<HTMLInputElement>('#projectFile')!.onchange=ev=>{const input=ev.target as HTMLInputElement;const file=input.files?.[0];if(!file)return;void file.text().then(text=>projectSchema.parse(JSON.parse(text))).then(importProject,()=>{notice='That file is not a valid VideoBase project. Nothing was changed.';showMessages();});input.value='';};
}
function keepStage(project:string):void{
  const written=['reviewDecision','reviewer','reviewNote'].some(f=>held.get(project,f)!==undefined);
  held.set(project,'reviewStage',written?readReview().stage:undefined);
}
// Swaps what is shown above the form and leaves the form as it is.
async function showStage():Promise<void>{
  const box=document.getElementById('covers')!,picked=readReview().stage as Stage;
  stage=picked;history.replaceState(null,'',here());drawn=here();
  const body=await covers(picked);
  if(!box.isConnected||readReview().stage!==picked)return;
  box.innerHTML=body;box.dataset['stage']=picked;
  bindPlayers();refreshNeeds();
}
function readReview():{stage:string;decision:string;reviewer:string;note:string}{
  const value=(id:string)=>(document.getElementById(id) as HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement).value;
  return {stage:value('reviewStage'),decision:value('reviewDecision'),reviewer:value('reviewer'),note:value('reviewNote')};
}
async function showNeeds():Promise<void>{
  const box=document.getElementById('reviewNeeds');if(!box)return;
  const {stage,decision}=readReview();
  const needs=decision==='approved'?await approvalRefusal(current,stage as Stage,await listen(current),isChosen):undefined;
  if(!box.isConnected)return;
  const now=readReview();if(now.stage!==stage||now.decision!==decision)return;
  box.textContent=needs??'';box.hidden=!needs;
}
function refreshNeeds():void{const last=document.getElementById('reviewReason');if(last)last.hidden=true;void showNeeds();}
async function recordReview():Promise<void>{
  if(recording)return;
  recording=true;
  try{
    const project=current,form=document.getElementById('reviewForm')!,typed=readReview(),stage=typed.stage as Stage,decision=typed.decision as 'approved'|'changes',reviewer=typed.reviewer.trim(),note=typed.note.trim();
    // The second tap of a double tap lands on the cleared form. Keep the saved answer on screen.
    if(!reviewer&&!note&&document.querySelector('#reviewReason.saved:not([hidden])'))return;
    const refused=[reviewTextRefusal(reviewer,note),decision==='approved'?await approvalRefusal(project,stage,await listen(project),isChosen):undefined].filter(Boolean).join(' ');
    if(refused){document.getElementById('reviewNeeds')!.hidden=true;answer('reviewReason',refused);return;}
    const evidence=[`Reviewed ${stage} on the VideoBase workbench`,...await watched(project,stage)];
    project.reviews.push({stage,inputHash:await stageHash(project,stage),decision,reviewer,at:new Date().toISOString(),note,evidence});
    savePressed(form);pressed.push({project:project.id,field:'reviewStage',words:held.get(project.id,'reviewStage')});
    await saveBeside('reviewReason','Decision saved in this browser. Download the review receipt to keep it with the project.','Your decision is in the history below.');
  }finally{recording=false;}
}
window.addEventListener('beforeunload',ev=>{if(drafts.unsaved().length||held.atRisk())ev.preventDefault();});
window.addEventListener('hashchange',follow);
// Another tab saved. Show its version here unless this tab has words or a question still open.
window.addEventListener('storage',()=>{
  if(recording||document.querySelector('dialog[open]'))return;
  const changed=drafts.refresh(held.any);
  if(!changed.includes(current.id))return;
  current=projects.find(p=>p.id===current.id)!;
  if(!missing)void draw();
});
follow();
