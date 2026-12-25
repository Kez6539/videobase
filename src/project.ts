import {z} from 'zod';
import {creativeSchema,creativeAudit,briefAudit,decisionAudit} from './creative.ts';

const id=z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
const local=z.string().min(1).refine(p=>!p.includes('..')&&!p.includes('\\')&&!p.startsWith('/')&&!/^[A-Za-z]:/.test(p),'Use a relative asset path without traversal');
export const https=z.url().refine(v=>v.startsWith('https://')&&!/[?&](_jwt|token|key|signature)=/i.test(v),'Use a public HTTPS URL without credentials');
const hash=z.string().regex(/^[a-f0-9]{64}$/);

const reference=z.object({url:https.optional(),taskId:z.uuid().optional(),tag:z.string().optional()}).strict().refine(x=>!!x.url||!!x.taskId,'Supply a task id or public reference URL');
const quote=z.object({credits:z.number().int().positive(),checkedAt:z.iso.datetime(),source:https,notes:z.string()}).strict();
const common={enabled:z.boolean(),workspaceId:z.number().int().positive(),takeLabel:z.string().min(1).optional(),quote};
const generationSchema=z.discriminatedUnion('tool',[
 z.object({...common,tool:z.literal('mcp__codex_apps__runway_generate_video'),purpose:z.enum(['scene','process','result']).optional(),arguments:z.object({
  model:z.string(),promptText:z.string().min(1),duration:z.number().int().positive(),ratio:z.enum(['9:16','16:9','1:1']),resolution:z.string(),generateAudio:z.boolean(),
  startFrame:z.object({url:https.optional(),taskId:z.uuid().optional()}).strict().refine(x=>!!x.url||!!x.taskId).optional(),
  endFrame:z.object({url:https}).strict().optional(),referenceImages:z.array(reference).optional()
 }).strict()}).strict(),
 z.object({...common,tool:z.literal('mcp__codex_apps__runway_generate_image'),purpose:z.literal('reference'),arguments:z.object({
  model:z.string(),promptText:z.string().min(1),ratio:z.string().optional(),imageSize:z.enum(['1K','2K','3K','4K']).optional(),count:z.number().int().min(1).max(4).optional(),referenceImages:z.array(reference).optional()
 }).strict()}).strict()
]);
export const stages=['brief','script','voice','animatic','spend','final'] as const;
export type Stage=typeof stages[number];
export const recordingMethods=['library','existing-recording','reference-recreation','human-recording'] as const;
export const reviewSchema=z.object({stage:z.enum(stages),inputHash:hash,decision:z.enum(['approved','changes']),reviewer:z.string().min(2),at:z.iso.datetime(),note:z.string().min(5),evidence:z.array(z.string().min(1)).min(1)}).strict();
export const projectSchema=z.object({
  version:z.literal(1),creative:creativeSchema.optional(),authorization:z.object({mode:z.literal('agent-directed-development'),instruction:z.string().min(10),at:z.iso.datetime(),grantedBy:z.literal('user')}).strict().optional(),id,name:z.string().min(1),status:z.enum(['development','in-review','approved','rejected']),
  brief:z.object({format:z.enum(['acted-comedy','caption-led']).optional(),business:z.string().min(1),product:z.string().min(1),audience:z.string().min(1),problem:z.string().min(1),promise:z.string().min(1),action:z.string().min(1),proof:z.array(z.object({claim:z.string(),source:https})),tone:z.string(),avoid:z.array(z.string())}).strict(),
  brand:z.object({fontFamily:z.string().optional(),fontAsset:id.optional(),sceneLogo:z.object({reels:z.object({x:z.number().nonnegative(),y:z.number().nonnegative(),width:z.number().positive()}).strict(),feed:z.object({x:z.number().nonnegative(),y:z.number().nonnegative(),width:z.number().positive()}).strict()}).strict().optional(),name:z.string(),headline:z.string(),background:z.string().regex(/^#[a-f\d]{6}$/i),accent:z.string().regex(/^#[a-f\d]{6}$/i),ink:z.string().regex(/^#[a-f\d]{6}$/i),logo:local.optional(),cta:z.string(),destination:z.string()}).strict(),
  script:z.object({format:z.enum(['dialogue','caption-led']).optional(),displayCopy:z.array(z.object({text:z.string().min(1),start:z.number().nonnegative(),end:z.number().positive()}).strict()).optional(),premise:z.string(),whyFunny:z.string(),lines:z.array(z.object({speaker:z.string(),text:z.string().min(1),performance:z.string(),start:z.number().nonnegative(),end:z.number().positive(),estimated:z.literal(true).optional()}).strict()),captions:z.array(z.object({kind:z.enum(['dialogue','narration','display']),text:z.string().min(1),start:z.number().nonnegative(),end:z.number().positive(),estimated:z.literal(true).optional()}).strict()),closingCopy:z.string(),closingDelivery:z.string(),pronunciation:z.record(z.string(),z.string())}).strict(),
  voice:z.object({requireExactSelectedVoice:z.boolean().optional(),referenceName:z.string(),referenceUrl:https.optional(),voiceId:z.string(),direction:z.string(),auditions:z.array(z.object({id,name:z.string(),voiceId:z.string().optional(),url:https,script:z.string(),selected:z.boolean()})),recordingProvenance:z.object({method:z.enum(recordingMethods),recordingSHA256:hash.optional(),referenceVoiceId:z.string().optional(),referenceSHA256:hash.optional(),model:z.string().optional(),reportUrl:https.optional()}).strict().optional(),recordingAsset:id.optional(),recordingUrl:https.optional(),recordingDuration:z.number().positive().optional(),recordingScriptHash:hash.optional()}).strict(),
  assets:z.array(z.object({id,path:local,sha256:hash,kind:z.enum(['video','audio','image','font']),scriptHash:hash.optional(),sourceUrl:https.optional()}).strict()),
  timeline:z.array(z.object({id,label:z.string(),role:z.enum(['setup','process','result','reaction','brand']).optional(),kind:z.enum(['video','still','card']),assetId:id.optional(),sourceStart:z.number().nonnegative().default(0),duration:z.number().positive(),audioUntil:z.number().nonnegative().default(0),spoken:z.boolean().default(false),speed:z.number().min(.5).max(2).default(1),framing:z.object({reels:z.object({x:z.number().nonnegative(),y:z.number().nonnegative(),width:z.number().positive(),height:z.number().positive()}).strict().optional(),feed:z.object({x:z.number().nonnegative(),y:z.number().nonnegative(),width:z.number().positive(),height:z.number().positive()}).strict().optional()}).strict().optional(),purpose:z.string(),voicePlaceholder:z.boolean().default(false)}).strict()).min(1),
  policy:z.object({minEndcardSeconds:z.number().positive(),maxSpokenWpm:z.number().positive(),maxNarrationWpm:z.number().positive().default(135),minReactionSeconds:z.number().nonnegative(),maxCredits:z.number().int().nonnegative().nullable(),voiceStart:z.number().nonnegative()}).strict(),
  music:z.object({assetId:id,start:z.number().nonnegative(),volumeDb:z.number().min(-60).max(0),fadeIn:z.number().nonnegative(),fadeOut:z.number().nonnegative()}).strict().optional(),
  generation:generationSchema.nullable(),
  reviews:z.array(reviewSchema),
  delivery:z.object({artifacts:z.array(z.object({profile:z.enum(['reels','feed']),path:local,sha256:hash,inputHash:hash.optional()})),technicalChecks:z.array(z.string())}).strict().nullable().default(null),
  comparison:z.object({referenceLabel:z.string(),referenceUrl:https,rejectedLabel:z.string(),rejectedUrl:https,notes:z.array(z.object({topic:z.string(),reference:z.string(),rejected:z.string(),rule:z.string()}))}).strict(),
  preview:z.object({performanceTakes:z.array(z.object({id,label:z.string(),url:https,sha256:hash,taskId:z.uuid(),status:z.enum(['review','selected-for-edit','not-used']),notes:z.string()}).strict()).optional(),animaticUrl:z.string(),animaticInputHash:hash.optional(),animaticFile:z.object({profile:z.enum(['reels','feed']),path:local.optional(),sha256:hash,inputHash:hash}).strict().optional(),animaticNote:z.string(),referencePoster:https,rejectedPoster:https,candidates:z.array(z.object({profile:z.enum(['reels','feed']),url:https,sha256:hash})).optional()}).strict()
}).strict().superRefine((p,ctx)=>{
  const ids=new Set<string>(); for(const a of p.assets){if(ids.has(a.id))ctx.addIssue({code:'custom',message:'Duplicate asset id: '+a.id});ids.add(a.id);}
  const shots=new Set<string>();for(const s of p.timeline){if(shots.has(s.id))ctx.addIssue({code:'custom',message:'Duplicate shot id: '+s.id});shots.add(s.id);if(s.kind!=='card'&&(!s.assetId||!ids.has(s.assetId)))ctx.addIssue({code:'custom',message:'Missing shot asset: '+s.id});if(s.spoken&&s.speed!==1)ctx.addIssue({code:'custom',message:'Do not time-stretch spoken performances: '+s.id});}
  for(const line of p.script.lines)if(line.end<=line.start)ctx.addIssue({code:'custom',message:'Dialogue end must follow start'});
  for(const cue of p.script.captions)if(cue.end<=cue.start)ctx.addIssue({code:'custom',message:'Caption end must follow start'});
  if(p.voice.recordingAsset&&!ids.has(p.voice.recordingAsset))ctx.addIssue({code:'custom',message:'Voice recording asset is missing'});
});
export type Project=z.infer<typeof projectSchema>;
export type Review=z.infer<typeof reviewSchema>;

export function canonical(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value!==null&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
  return JSON.stringify(value)??'null';
}
export function stageInput(p:Project,stage:Stage):unknown {
  const brief={brief:p.brief,brand:p.brand,creative:p.creative??null};
  const script={...brief,script:p.script};
  const voice={...script,voice:p.voice,recording:p.assets.find(a=>a.id===p.voice.recordingAsset)??null};
  const animatic={...voice,timeline:p.timeline,assets:p.assets,policy:p.policy,...(p.music?{music:p.music}:{})};
  if(stage==='brief')return brief;
  if(stage==='script')return script;
  if(stage==='voice')return voice;
  if(stage==='animatic')return animatic;
  return {...animatic,generation:p.generation,authorization:p.authorization??null,...(stage==='final'?{delivery:p.delivery,status:p.status}:{}),stage};
}
export async function digest(value:unknown):Promise<string>{return fingerprint(new TextEncoder().encode(canonical(value)));}
export async function fingerprint(bytes:BufferSource):Promise<string>{
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function stageHash(p:Project,stage:Stage):Promise<string>{return digest(stageInput(p,stage));}
export async function reviewStatus(p:Project,stage:Stage):Promise<'approved'|'changes'|'stale'|'pending'>{
  const review=p.reviews.filter(r=>r.stage===stage).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).at(-1);if(!review)return 'pending';
  if(Date.parse(review.at)>Date.now()+60_000)return 'stale';
  if(review.inputHash!==await stageHash(p,stage))return 'stale';
  return review.decision;
}
export type SkippedReview={review:Review;reason:string};
export async function sortReceipt(p:Project,received:Review[]):Promise<{added:Review[];skipped:SkippedReview[];current:number;missed:Stage[]}>{
  const held=new Set(p.reviews.map(canonical)),unique=[...new Map(received.map(r=>[canonical(r),r])).values()];
  const added:Review[]=[],older:SkippedReview[]=[],missed:Stage[]=[];let current=0;
  const byDate=[...p.reviews,...unique].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  for(const review of unique){
    const hash=await stageHash(p,review.stage),isNew=!held.has(canonical(review));
    const later=byDate.slice(byDate.indexOf(review)+1).filter(r=>r.stage===review.stage);
    // After a revision is undone the old inputs match again. A later decision on the other version still replaced this one.
    const reason=review.inputHash!==hash?'made on a different version of the advert':later.some(r=>r.inputHash!==hash)?'a later decision was made on a different version of the advert':undefined;
    if(!reason){current++;if(isNew)added.push(review);continue;}
    older.push({review,reason});
    if(isNew&&!later.length)missed.push(review.stage);
  }
  // A refusal explains every decision. Otherwise the ones the project already holds need no mention.
  return {added,skipped:current?older.filter(({review})=>!held.has(canonical(review))):older,current,missed};
}
export function timelineDuration(p:Project):number{return p.timeline.reduce((sum,s)=>sum+s.duration,0);}
export function words(text:string):number{return text.trim().split(/\s+/).filter(Boolean).length;}
// The words, without capitals or punctuation. “£20” and “50%” keep their signs, because they change the meaning.
const plain=(text:string)=>text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Sc}%]+/gu,' ').trim();
export const isPlaceholder=(shot:Project['timeline'][number])=>shot.kind==='card'&&['setup','process','result'].includes(shot.role??'');
export const narratorSays=(p:Project,copy:string)=>plain(p.script.captions.filter(c=>c.kind==='narration').map(c=>c.text).join(' '))===plain(copy);
export type Finding={code:string;level:'block'|'note';message:string};
export async function audit(p:Project):Promise<Finding[]>{
  const findings:Finding[]=[];
  findings.push(...(p.creative?creativeAudit(p):[...decisionAudit(p),...briefAudit(p)]));
  if(!p.script.premise.trim()||!p.script.whyFunny.trim()||(p.script.format==='caption-led'?!p.script.displayCopy?.length:!p.script.lines.length)||!p.script.closingCopy.trim())findings.push({code:'script-incomplete',level:'block',message:'Write the premise, character lines, reason the idea works and closing copy.'});
  if(p.script.format==='caption-led'){
    const copy=p.script.displayCopy??[];
    const visible=p.script.captions.filter(c=>c.kind==='display').map(({text,start,end})=>({text,start,end}));
    if(copy.some(c=>!c.text.trim()||c.end<=c.start||c.end>timelineDuration(p))||JSON.stringify(visible)!==JSON.stringify(copy))findings.push({code:'display-captions',level:'block',message:'The rendered headlines and their times must match the caption-led script.'});
  }
  const close=p.timeline.at(-1);if(close?.kind!=='card'||close.duration<p.policy.minEndcardSeconds)findings.push({code:'endcard',level:'block',message:'The closing card must hold for at least '+p.policy.minEndcardSeconds+' seconds.'});
  // Five words is a conservative, uncalibrated editorial heuristic, not a statistical
  // threshold or approval. Short word-boundary windows do not represent sustained
  // conversational pace. Retain their real times and require actual-audio judgement.
  for(const line of p.script.lines){
    const count=words(line.text);const wpm=count/(line.end-line.start)*60;
    if(wpm>p.policy.maxSpokenWpm){
      if(count<=5)findings.push({code:'short-line-rate',level:'note',message:line.speaker+' says “'+line.text+'” at '+Math.round(wpm)+' words/minute. Listen that it is clear. Keep its real times and speed.'});
      else findings.push({code:'rushed-line',level:'block',message:line.speaker+' is planned at '+Math.round(wpm)+' words/minute. Re-perform or extend the shot; do not speed up dialogue.'});
    }
  }
  // Notes here, because a blocker would also lock paid requests. candidateCoverage blocks the finished advert.
  findings.push(...captionFindings(p,'note'),...await footageFindings(p,'note'));
  const guessed=p.script.captions.filter(c=>c.kind==='narration'&&c.estimated);
  if(p.voice.recordingAsset&&guessed.length)findings.push({code:'narration-estimated',level:'note',message:'Estimated timing. Check these narrator captions against the recording: '+quoted(guessed)});
  if(p.timeline.some(s=>s.spoken)&&!findings.some(f=>f.code==='line-room'))findings.push(...plannedSilence(p,'note'));
  const lastLine=Math.max(p.script.lines.reduce((end,line)=>Math.max(end,line.end),0),...(p.script.displayCopy??[]).map(c=>c.end));
  if(p.policy.voiceStart-lastLine<p.policy.minReactionSeconds)findings.push({code:'reaction',level:'block',message:'The narration crowds the final character reaction.'});
  if(!p.voice.recordingAsset||!p.voice.recordingDuration||!p.voice.recordingScriptHash)findings.push({code:'voice-missing',level:'block',message:'No business-specific voice recording has been auditioned. A reference voice is not an approved recording.'});
  else{
    if(words(p.script.closingCopy)/p.voice.recordingDuration*60>p.policy.maxNarrationWpm)findings.push({code:'narration-rushed',level:'block',message:'The recorded narration exceeds this project’s chosen pace. Re-perform it or rewrite the copy; do not slow it artificially.'});
    if(!narratorSays(p,p.script.closingCopy))findings.push({code:'narration-captions',level:'block',message:'Time the narration captions to the actual recording before production.'});
    if(p.voice.recordingScriptHash!==await digest(p.script.closingCopy))findings.push({code:'voice-script',level:'block',message:'The voice recording belongs to an earlier closing script.'});
    if(p.policy.voiceStart+p.voice.recordingDuration>timelineDuration(p)-.6)findings.push({code:'voice-fit',level:'block',message:'The recorded voice does not fit with a natural tail. Extend the edit; do not squeeze the recording.'});
  }
  if(p.music){
    const musicAsset=p.assets.find(a=>a.id===p.music!.assetId);
    if(musicAsset?.kind!=='audio')findings.push({code:'music-asset',level:'block',message:'The closing music must reference a verified audio asset.'});
    const lastCharacterLine=p.script.lines.reduce((end,line)=>Math.max(end,line.end),0);
    if(p.script.lines.length&&p.music.start<lastCharacterLine+p.policy.minReactionSeconds)findings.push({code:'music-reaction',level:'block',message:'Keep closing music after the complete character exchange and its reaction.'});
    const musicDuration=timelineDuration(p)-p.music.start;
    if(musicDuration<=0||p.music.fadeIn+p.music.fadeOut>musicDuration)findings.push({code:'music-fit',level:'block',message:'The closing music and its fades must fit inside the edit.'});
  }
  findings.push({code:'human-judgment',level:'note',message:'Decode, transcript and loudness checks cannot judge whether a voice sounds good or a joke lands.'});
  return findings;
}
export function developmentAuthorized(p:Project,now=new Date()):boolean{
  const a=p.authorization;
  return !!a&&a.grantedBy==='user'&&a.mode==='agent-directed-development'&&Date.parse(a.at)<=now.getTime()+60_000;
}
export async function generationBlockers(p:Project,now=new Date()):Promise<string[]>{
  const reasons:string[]=[];
  if(p.status==='rejected')reasons.push('This project was rejected. Develop a new candidate before another paid request.');
  if(!developmentAuthorized(p,now)){
    for(const stage of ['brief','script','voice','animatic','spend'] as const){const state=await reviewStatus(p,stage);if(state!=='approved')reasons.push(stage+': '+state);}
  }
  if(p.authorization&&!developmentAuthorized(p,now))reasons.push('Development authorization is invalid or future-dated.');
  if(developmentAuthorized(p,now))reasons.push(...creativeAudit(p).filter(x=>x.level==='block').map(x=>x.message));
  reasons.push(...(await audit(p)).filter(f=>f.level==='block').map(f=>f.message));
  if(!p.generation?.enabled)reasons.push('Paid generation is disabled.');
  if(p.generation){
    if(p.brief.format==='acted-comedy'&&p.generation.tool==='mcp__codex_apps__runway_generate_video'&&(p.generation.purpose??'scene')==='scene'&&!p.generation.arguments.generateAudio)reasons.push('The acted comedy scene requires generated character dialogue audio.');
    if(p.brief.format==='acted-comedy'&&p.generation.tool==='mcp__codex_apps__runway_generate_video'&&['process','result'].includes(p.generation.purpose??'scene')){
      const scriptHash=await dialogueHash(p);
      // Recorded workflow evidence only: this does not prove source audio, humour
      // or human approval. The required character scene precedes paid coverage.
      const currentScene=p.timeline.some(s=>s.role==='setup'&&s.kind==='video'&&s.spoken&&s.audioUntil>0&&p.assets.some(a=>a.id===s.assetId&&a.kind==='video'&&a.scriptHash===scriptHash));
      if(!currentScene)reasons.push('Import the current script-bound spoken scene before process or result coverage.');
    }


    if(p.policy.maxCredits!==null&&p.generation.quote.credits>p.policy.maxCredits)reasons.push('Quote exceeds the project credit cap.');
    if(p.creative&&p.generation.tool==='mcp__codex_apps__runway_generate_video'&&(p.generation.purpose??'scene')==='scene'&&p.script.lines.some(l=>!p.generation!.arguments.promptText.includes(l.text)))reasons.push('The filming request does not contain the exact selected character lines.');
    const age=now.getTime()-Date.parse(p.generation.quote.checkedAt);
    if(age<0||age>24*60*60*1000)reasons.push('Refresh the generation quote before approving spend.');
  }
  return Array.from(new Set(reasons));
}

// What the evidence says about the attached file. It is never a judgement of how the voice sounds.
export function recordingIdentity(p:Project):{state:'missing'|'recreated'|'different'|'matching';label:string;text:string}{
 const {recordingProvenance:evidence,voiceId}=p.voice,file=p.assets.find(a=>a.id===p.voice.recordingAsset);
 const missing={state:'missing',label:'Voice not confirmed',text:'There is no evidence on file showing whose voice this exact recording is.'} as const;
 if(!evidence||!file||(evidence.recordingSHA256&&evidence.recordingSHA256!==file.sha256))return missing;
 if(evidence.method==='reference-recreation')return {state:'recreated',label:'Recreated voice',text:'This read was made by copying a reference voice. It is not the original recording or an official library read.'};
 if(evidence.method==='human-recording')return {state:'different',label:'Recorded by a person',text:'This is a person reading the words, not a library voice.'};
 if(!evidence.recordingSHA256||!evidence.reportUrl||!evidence.referenceVoiceId)return missing;
 if(!voiceId.trim())return {state:'different',label:'No narrator chosen',text:'The evidence names a library voice, but this advert has no chosen narrator to compare it with.'};
 if(evidence.referenceVoiceId!==voiceId)return {state:'different',label:'Different voice',text:'The evidence for this recording names another voice, not the chosen narrator.'};
 return {state:'matching',label:'Matches the chosen narrator',text:'The evidence for this exact recording names the chosen narrator’s voice.'};
}
export function exactVoiceIdentityFindings(p:Project):Finding[]{
 if(!p.voice.requireExactSelectedVoice||recordingIdentity(p).state==='matching')return [];
 return [{code:'voice-exact-selected',level:'block',message:'The exact selected narrator requires a library or existing recording with the matching voice ID, and a supporting record for that exact file. A reference recreation cannot fulfil this requirement.'}];
}
export type Sound={seconds:number;audible:(from:number,to:number)=>boolean};
// Names each line the renderer would leave silent, and when. Given the measured sound
// of the source files, it also counts a file that runs out or is silent at either end of a line.
export function silentLines(p:Project,sounds?:Record<string,Sound>):string{
 if(p.script.format==='caption-led')return '';
 const slack=.04; // About one video frame.
 const edge=.3; // Line times are set by ear, so speech may start or stop this far inside them.
 let at=0;const heard:Array<{from:number;to:number;trim:number;sound:Sound|undefined}>=[];
 for(const s of p.timeline){
  const sound=sounds?.[s.assetId??''];
  const left=sounds?(sound?.seconds??0)-s.sourceStart:Infinity;
  if(s.spoken&&s.kind==='video')heard.push({from:at,to:at+Math.min(s.duration,s.audioUntil,left),trim:s.sourceStart-at,sound});
  at+=s.duration;
 }
 return p.script.lines.flatMap(l=>{
  let from=l.start;
  for(const h of heard)if(h.from<=from+slack&&h.to>from)from=h.to;
  // The planned sound covers the line, so listen for speech at both ends of it.
  if(sounds&&from>=l.end-slack){
   const heardIn=(a:number,b:number)=>heard.some(h=>h.sound?.audible(Math.max(h.from,a)+h.trim,Math.min(h.to,b)+h.trim));
   let last=l.end;while(last>l.start&&!heardIn(Math.max(l.start,last-.05),last))last-=.05;
   if(!heardIn(l.start,Math.min(l.end,l.start+edge)))from=l.start;
   else if(l.end-last>edge)from=last;
  }
  return from>=l.end-slack?[]:['“'+l.text+'” from '+from.toFixed(2)+' seconds'];
 }).join(', ');
}
function plannedSilence(p:Project,level:Finding['level']):Finding[]{
 const lines=silentLines(p);
 return lines?[{code:'line-silent',level,message:'Part of the conversation would be silent in the finished advert: '+lines+'. Extend the spoken shot’s sound (audioUntil) in the project file, or correct the line times.'}]:[];
}
type Caption=Project['script']['captions'][number];
const loose=.5; // Caption times are set by eye, so they may be this many seconds early or late.
const hold=1; // A caption may stay up this long after its line, so it can be read.
// How long these captions are up between two moments. Under half of the speech is too brief to read.
const upFor=(list:Caption[],from:number,to:number)=>list.reduce((sum,c)=>sum+Math.max(0,Math.min(c.end,to)-Math.max(c.start,from)),0);
const quoted=(list:Array<{text:string}>)=>list.map(x=>'“'+x.text+'”').join(', ');
const seconds=(from:number,to:number)=>from.toFixed(2)+' to '+to.toFixed(2)+' seconds';
function dialogueCaptions(p:Project,level:Finding['level']):Finding[]{
 const spoken=<T extends {text:string;start:number}>(list:T[])=>[...list].sort((a,b)=>a.start-b.start).flatMap(from=>plain(from.text).split(' ').filter(Boolean).map(word=>({word,from})));
 const said=spoken(p.script.format==='caption-led'?[]:p.script.lines),shown=spoken(p.script.captions.filter(c=>c.kind==='dialogue'));
 const mismatch=(message:string):Finding[]=>[{code:'caption-words',level,message}];
 if(said.length&&!shown.length)return mismatch('The conversation has no captions, so it is lost on anyone watching without sound.');
 const wrong=said.find((s,i)=>s.word!==shown[i]?.word)?.from;
 if(wrong)return mismatch('The captions do not match the script from “'+wrong.text+'” at '+wrong.start.toFixed(2)+' seconds. Correct their words or order in the project file.');
 if(shown.length>said.length)return mismatch('No character says all of the caption “'+shown[said.length]!.from.text+'”. Correct or remove it in the project file.');
 const pairs=said.map((s,i)=>({line:s.from,cue:shown[i]!.from}));
 const away=new Set(pairs.filter(({line,cue},i)=>{
  const before=pairs[i-1],after=pairs[i+1];
  return before?.cue!==cue&&(cue.start<line.start-loose||cue.start>line.end)
   ||before?.line!==line&&cue.start>line.start+loose
   ||after?.cue!==cue&&cue.end>line.end+hold
   ||after?.line!==line&&cue.end<line.end-loose
   ||upFor([...new Set(pairs.filter(x=>x.line===line).map(x=>x.cue))],line.start-loose,line.end+hold)<(line.end-line.start)/2;
 }).map(x=>x.line));
 return away.size?[{code:'caption-timing',level,message:'Captions are out of time with these lines, or too brief to read: '+[...away].map(l=>quoted([l])+' ('+seconds(l.start,l.end)+')').join(', ')+'. Correct the caption times in the project file.'}]:[];
}
function narratorOutOfTime(p:Project):Caption[]{
 if(!p.voice.recordingAsset||!p.voice.recordingDuration)return [];
 const from=p.policy.voiceStart,to=from+p.voice.recordingDuration;
 const cues=p.script.captions.filter(c=>c.kind==='narration');
 if(upFor(cues,from,to)<(to-from)/2)return cues;
 return cues.filter((c,i,all)=>c.start<from-loose||c.start>=to||c.end>to+loose||c.start<(all[i-1]?.start??0));
}
function captionFindings(p:Project,level:Finding['level']):Finding[]{
 const late=narratorOutOfTime(p),from=p.policy.voiceStart;
 return [...dialogueCaptions(p,level),...(late.length?[{code:'narration-timing',level,message:'Narrator captions are out of time with the recording, which plays from '+seconds(from,from+p.voice.recordingDuration!)+': '+quoted(late)+'. Use attach-voice again with the same file to refit them, or correct their times in the project file.'}]:[])];
}
// Spreads the narrator captions over the recording in proportion to their old times, or by the length
// of their words if those times are out of order or would leave one too brief to see. Times already
// checked against this same recording are kept. Returns how many were moved.
export function fitNarratorCaptions(p:Project,sameRecording:boolean):number{
 const cues=p.script.captions.filter(c=>c.kind==='narration');
 if(!cues.length||sameRecording&&!narratorOutOfTime(p).length)return 0;
 const spread=(times:Array<{start:number;end:number}>)=>{
  const first=Math.min(...times.map(t=>t.start)),scale=p.voice.recordingDuration!/(Math.max(...times.map(t=>t.end))-first);
  const move=(t:number)=>Math.round((p.policy.voiceStart+(t-first)*scale)*100)/100;
  return times.map(t=>({start:move(t.start),end:move(t.end)}));
 };
 let times=spread(cues),letters=0;
 if(times.some((t,i)=>t.end-t.start<.2||t.start<(times[i-1]?.start??0)))times=spread(cues.map(c=>({start:letters,end:letters+=c.text.length})));
 cues.forEach((c,i)=>Object.assign(c,times[i],{estimated:true}));
 return cues.length;
}
// What a finished film still has to be given: a file for each placeholder, and a scene filmed for the lines as they are now.
export async function footageFindings(p:Project,level:Finding['level']):Promise<Finding[]>{
 const waiting=p.timeline.filter(isPlaceholder),hash=await dialogueHash(p);
 const other=p.creative?p.timeline.filter(s=>s.spoken&&p.assets.find(a=>a.id===s.assetId)?.scriptHash!==hash):[];
 return [
  ...(waiting.length?[{code:'footage-missing',level,message:'No footage yet for: '+waiting.map(s=>s.label+' ('+s.id+')').join(', ')+'. A placeholder card is not footage. Add each clip with attach-shot.'}]:[]),
  ...(other.length?[{code:'footage-script',level,message:'Not filmed for these exact character lines: '+other.map(s=>s.label+' ('+s.id+')').join(', ')+'. Film it again and add it with attach-shot, or change the lines back.'}]:[])
 ];
}
export function candidateCoverage(p:Project):Finding[]{
 const findings:Finding[]=[...exactVoiceIdentityFindings(p),...plannedSilence(p,'block'),...captionFindings(p,'block')];
 if(!p.creative)return findings;
 if(p.script.format!=='caption-led'&&!p.timeline.some(s=>s.role==='setup'&&s.spoken&&s.audioUntil>0&&s.kind==='video'&&p.assets.some(a=>a.id===s.assetId&&a.kind==='video')))findings.push({code:'candidate-dialogue',level:'block',message:'The character scene needs its actual spoken video. A photograph cannot masquerade as the dialogue performance.'});
 for(const role of ['process','result'] as const){
  if(!p.timeline.some(s=>s.role===role&&s.kind==='video'&&p.assets.some(a=>a.id===s.assetId&&a.kind==='video'))){
   findings.push({code:'candidate-'+role,level:'block',message:'The candidate needs actual '+role+' footage. A plan or placeholder is insufficient.'});
  }
 }
 return findings;
}
export const filmNames={reels:'Reels',feed:'Feed'} as const;
// Why the finished films cannot go out together. The files themselves are checked at release.
export async function filmProblems(p:Project):Promise<string[]>{
 const edit=await stageHash(p,'animatic');
 return (['reels','feed'] as const).flatMap(profile=>{
  const films=(p.delivery?.artifacts??[]).filter(a=>a.profile===profile),name=filmNames[profile];
  if(!films.length)return [`There is no ${name} film. Render ${name}.`];
  const fault=films.length>1?`is listed ${films.length} times`:!films[0]!.inputHash?'has no record of its edit':films[0]!.inputHash!==edit?'is from an earlier edit':'';
  return fault?[`The ${name} film ${fault}. Render ${name} again.`]:[];
 });
}
export async function dialogueHash(p:Project):Promise<string>{return digest(p.script.lines.map(l=>({speaker:l.speaker,text:l.text})));}
