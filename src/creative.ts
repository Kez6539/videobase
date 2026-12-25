import {z} from 'zod';

const line = z.object({
  speaker:z.string(), text:z.string(), performance:z.string(),
  start:z.number().nonnegative(), end:z.number().positive(),
  estimated:z.literal(true).optional()
}).strict();
export const creativeSchema=z.object({
  version:z.literal(1),
  serviceTruth:z.string(),
  audienceRecognition:z.string(),
  visualStyle:z.string(),
  continuity:z.string(),
  references:z.array(z.object({name:z.string(),url:z.url(),lesson:z.string()}).strict()),
  rejectedLessons:z.array(z.object({name:z.string(),reason:z.string(),evidence:z.string()}).strict()),
  concepts:z.array(z.object({
    id:z.string().regex(/^[a-z0-9-]+$/),title:z.string(),
    firstFrame:z.string(),premise:z.string(),punchline:z.string(),
    serviceConnection:z.string(),visualPayoff:z.string(),risk:z.string(),
    recommendation:z.enum(['develop','alternative','reject']),
    displayCopy:z.array(z.object({text:z.string(),start:z.number().nonnegative(),end:z.number().positive()}).strict()).optional(),dialogue:z.array(line)
  }).strict()).min(3).max(8),
  selectedId:z.string().nullable(),
  selectionReason:z.string(),
  coverage:z.array(z.object({
    id:z.string(),role:z.enum(['process','result']),description:z.string(),
    duration:z.number().positive(),reference:z.string()
  }).strict()),
  spokenClose:z.object({businessName:z.string(),service:z.string(),action:z.string()}).strict()
}).strict();
export type Creative=z.infer<typeof creativeSchema>;
export type CreativeContext={
  status:string;preview:{animaticNote:string};
  brief:{format?:'acted-comedy'|'caption-led'|undefined;business:string;product:string;audience:string;problem:string;promise:string;action:string;tone:string;proof:Array<{claim:string}>};
  brand:{name:string;headline:string;cta:string;destination:string};
  script:{format?:'dialogue'|'caption-led'|undefined;displayCopy?:Array<{text:string;start:number;end:number}>|undefined;lines:Array<z.infer<typeof line>>;closingCopy:string;closingDelivery:string;pronunciation:Record<string,string>};
  voice:{referenceName:string;voiceId:string;direction:string};
  timeline:Array<{duration:number;audioUntil:number;spoken:boolean}>;
  creative?:Creative|undefined;
};
// When the sound of the last spoken shot stops, or undefined before any is planned.
export function spokenEnd(timeline:CreativeContext['timeline']):number|undefined{
  let at=0;let end:number|undefined;
  for(const s of timeline){if(s.spoken)end=at+Math.min(s.audioUntil,s.duration);at+=s.duration;}
  return end;
}
export type CreativeFinding={code:string;level:'block'|'note';message:string};
const normal=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function closingCopy(c:Creative):string{
  return [c.spokenClose.businessName,c.spokenClose.service,c.spokenClose.action]
    .map(s=>s.trim().replace(/[.!?]+$/,'')).filter(Boolean).join('. ')+'.';
}
// Blank, or still the bracketed prompt a new draft starts with.
export const unwritten=(text:string)=>!text.trim()||/^\[[^\]]*\]$/.test(text);
export function briefAudit(p:Pick<CreativeContext,'brief'|'brand'>):CreativeFinding[]{
  const out:CreativeFinding[]=[];
  const {brief,brand}=p;
  const missing=(fields:Record<string,string>)=>Object.entries(fields).filter(([,text])=>unwritten(text)).map(([label])=>label).join(', ');
  const words=missing({'business name':brief.business,'service or product':brief.product,audience:brief.audience,'specific problem':brief.problem,'service promise':brief.promise,'one action':brief.action,tone:brief.tone});
  const card=missing({headline:brand.headline,'call to action':brand.cta,destination:brand.destination});
  if(words)out.push({code:'brief-incomplete',level:'block',message:'Complete the business brief. Still to write: '+words+'.'});
  if(card)out.push({code:'brand-incomplete',level:'block',message:'Complete the closing card. Still to write: '+card+'.'});
  const long=([['headline',60],['cta',45],['destination',60]] as const).filter(([key,most])=>brand[key].length>most).map(([key,most])=>(key==='cta'?'call to action':key)+' to '+most+' characters');
  if(long.length)out.push({code:'endcard-copy',level:'block',message:'Shorten the closing card so it can be read on a phone: '+long.join(', ')+'.'});
  if(!brief.proof.some(x=>x.claim.trim()))out.push({code:'proof-missing',level:'block',message:'Add a claim and the source that supports it.'});
  return out;
}
// A rejected project keeps the reason in its edit note, starting "Rejected".
export function rejectionReason(p:Pick<CreativeContext,'preview'>):string{
  const note=p.preview.animaticNote.trim();
  return /^rejected\b/i.test(note)?note:'This advert was rejected, but no reason is marked in its file.';
}
// What Keiron turned down or asked for. Every check and export starts here.
export function decisionAudit(p:CreativeContext):CreativeFinding[]{
  const out:CreativeFinding[]=[];
  if(p.status==='rejected')out.push({code:'project-rejected',level:'block',message:rejectionReason(p).replace(/[^.!?]$/,'$&.')+' Keep it to compare and develop a new advert.'});
  if(p.brief.format==='acted-comedy'){
    if(p.script.format==='caption-led')out.push({code:'brief-format',level:'block',message:'This brief requires an acted comedy exchange. A caption-led alternative does not fulfil it.'});
    else if(new Set(p.script.lines.map(l=>l.speaker)).size<2)out.push({code:'brief-format',level:'block',message:'This brief requires an acted comedy exchange. Write lines for at least two characters.'});
  }
  return out;
}
export function creativeAudit(p:CreativeContext):CreativeFinding[]{
  const c=p.creative;
  if(!c)return [...decisionAudit(p),{code:'creative-missing',level:'block',message:'Develop several ideas and the service payoff before writing a filming prompt.'}];
  const out:CreativeFinding[]=[...decisionAudit(p),...briefAudit(p)];
  const block=(code:string,message:string)=>out.push({code,level:'block',message});
  const ids=c.concepts.map(x=>x.id);
  if(new Set(ids).size!==ids.length)block('concept-duplicate','Each concept needs its own identity.');
  const chosen=c.concepts.find(x=>x.id===c.selectedId);
  if(!chosen)block('concept-selection','Choose one idea to develop, then write why it is the strongest.');
  else if(!c.selectionReason.trim())block('selection-reason','Explain why this idea is stronger than the alternatives.');
  for(const [key,label] of [['serviceTruth','service truth'],['audienceRecognition','recognisable audience situation'],['continuity','continuity reference']] as const){
    if(!c[key].trim())block('creative-'+key,'Write the '+label+'.');
  }
  if(chosen){
    if(chosen.recommendation!=='develop')block('concept-not-developed','This concept is marked as an alternative or rejected. Resolve its creative problem before production.');
    for(const [key,label] of [['firstFrame','opening image'],['punchline','punchline'],['serviceConnection','reason the joke belongs to this service'],['visualPayoff','visible service payoff'],['risk','likely failure to inspect']] as const){
      if(!chosen[key].trim())block('concept-'+key,'Describe the '+label+'.');
    }
    if(p.script.format!=='caption-led'&&(!chosen.dialogue.length||chosen.dialogue.some(x=>!x.text.trim()||x.end<=x.start)))block('concept-dialogue','Write the actual dialogue and leave room for its performance.');
    if(p.script.format==='caption-led'){
      if(chosen.dialogue.length||p.script.lines.length)block('caption-dialogue','A caption-led cut must not imply an unproduced spoken exchange.');
      if(!chosen.displayCopy?.length||JSON.stringify(chosen.displayCopy)!==JSON.stringify(p.script.displayCopy))block('caption-copy','The selected visible copy must match the caption-led script.');
    }
    if(JSON.stringify(chosen.dialogue.map(x=>[x.speaker,x.text]))!==JSON.stringify(p.script.lines.map(x=>[x.speaker,x.text])))block('concept-script-mismatch','The selected concept and production dialogue disagree. Keep one exact script.');
  }
  const estimated=p.script.lines.filter(l=>l.estimated);
  if(estimated.length)out.push({code:'line-timing',level:'note',message:'Estimated timing. Check these lines and their captions against the take: '+estimated.map(l=>'“'+l.text+'”').join(', ')});
  for(const [i,l] of p.script.lines.entries()){
    const next=p.script.lines[i+1];
    if(next&&(l.estimated||next.estimated)&&l.end>next.start)block('line-room','Shorten “'+l.text+'” or change the line times in the project file. There is no room for it before “'+next.text+'”');
  }
  const sceneEnd=spokenEnd(p.timeline);
  for(const l of estimated)if(sceneEnd!==undefined&&l.end>sceneEnd)block('line-room','Shorten “'+l.text+'” or add a longer take of the scene with attach-shot. The line ends at '+l.end.toFixed(2)+' seconds and the scene at '+sceneEnd.toFixed(2)+'.');
  for(const role of ['process','result'] as const){
    if(!c.coverage.some(s=>s.role===role&&s.description.trim()&&s.reference.trim()))block('coverage-'+role,'Plan a concrete '+role+' shot with a continuity reference.');
  }
  if(normal(c.spokenClose.businessName)!==normal(p.brand.name))block('closing-business','The spoken close must name this business.');
  if(!c.spokenClose.service.trim()||!c.spokenClose.action.trim())block('closing-content','Write the actual service and one action in the spoken close.');
  if(normal(p.script.closingCopy)!==normal(closingCopy(c)))block('closing-copy','The narration must match the complete business, service and action. An unrelated reused sentence is insufficient.');
  out.push({code:'editorial-judgment',level:'note',message:'These checks establish a complete editorial case. They do not score humour, performance or voice quality.'});
  return out;
}
export const neutralVoice='Natural, conversational British read at an unhurried pace. Let the business name be heard.';
const listed=(names:string[])=>names.slice(0,-1).join(', ')+' and '+names.at(-1);
export function promptPack(p:CreativeContext){
  const findings=creativeAudit(p);const blocks=findings.filter(x=>x.level==='block');
  if(blocks.length)throw Error(blocks.map(x=>x.message).join('\n'));
  const c=p.creative!;const selected=c.concepts.find(x=>x.id===c.selectedId)!;
  const speakers=[...new Set(p.script.lines.map(l=>l.speaker))];
  const shown=(role:'process'|'result')=>c.coverage.filter(s=>s.role===role).map(s=>s.description.trim()).filter(Boolean).join(' ');
  const scene=[
    'Create a naturalistic British comedy advert for '+p.brief.business+'. Service: '+p.brief.product,
    'Audience problem: '+p.brief.problem,
    ...(p.brief.tone.trim()?['Tone: '+p.brief.tone]:[]),
    p.script.format==='caption-led'?'Caption-led opening still. The visible copy is graphic text, not character speech. Do not imply lip-synced dialogue.':'One continuous medium shot with clearly audible, synchronised dialogue spoken on camera. Keep '+listed([...speakers,'the subject of the opening image'])+' visible throughout. No montage inside this conversation.',
    'Opening image: '+selected.firstFrame,
    'Situation: '+selected.premise,
    'Photographic direction: '+c.visualStyle,
    'Continuity: '+c.continuity,
    p.script.format==='caption-led'?'Displayed copy: '+(p.script.displayCopy??[]).map(c=>c.text).join(' / '):'Use only these exact character lines, in order, one speaker at a time:',
    ...p.script.lines.map(l=>l.speaker+' ('+l.start+'-'+l.end+'s): "'+l.text+'" Direction: '+l.performance),
    'Keep every spoken word at its natural speed. Leave a quiet reaction after the last line.',
    'Quiet native room tone only. No narrator, music, captions, logos or generated lettering. Branding and narration are separate edit elements.'
  ].join('\n');
  return {
    version:1,business:p.brand.name,concept:selected.title,
    editorialCase:{opening:selected.firstFrame,punchline:selected.punchline,serviceConnection:selected.serviceConnection,visiblePayoff:selected.visualPayoff,selectionReason:c.selectionReason,inspect:selected.risk},
    scene,
    coverage:c.coverage.map(s=>({id:s.id,role:s.role,duration:s.duration,prompt:[(s.role==='process'?'Service in progress: ':'Finished result: ')+p.brief.product,s.description,'Photographic direction: '+c.visualStyle,'Continuity: '+c.continuity,'Reference: '+s.reference,'Physically plausible people, contact, movement, materials and light. No captions, logos, narration or invented customer proof.'].join('\n')})),
    voice:{text:p.script.closingCopy,referenceName:p.voice.referenceName,referenceVoiceId:p.voice.voiceId,pronunciation:p.script.pronunciation,direction:[
      ...(p.voice.referenceName.trim()?[]:['No narrator has been chosen. Choose one before recording.']),
      ...([p.script.closingDelivery,p.voice.direction].some(s=>s.trim())?[p.script.closingDelivery,p.voice.direction].filter(s=>s.trim()):[neutralVoice]),
      'State the business clearly. Record the whole actual script; retain its natural delivery. A reference recreation must be labelled as such. Never silently substitute a preset or an unrelated old line.'
    ].join('\n')},
    assembly:{cta:p.brand.cta,destination:p.brand.destination,requirements:['Keep the character reaction before narration.','Show the service in progress: '+shown('process'),'Show the finished result: '+shown('result'),'Hold the close for the actual recording plus a readable tail.','Compose Reels and Feed separately.','Record technical checks separately from creative acceptance.']},
    notice:'This pack makes zero generation calls. Its editorial case remains open to review.'
  };
}
export function emptyCreative(business:string,product:string):Creative{
 return {version:1,serviceTruth:product,audienceRecognition:'',visualStyle:'Naturalistic British commercial photography.',continuity:'',references:[],rejectedLessons:[],concepts:[1,2,3,4,5].map(n=>({id:'idea-'+n,title:'Idea '+n,firstFrame:'',premise:'',punchline:'',serviceConnection:'',visualPayoff:'',risk:'',recommendation:'alternative' as const,dialogue:[]})),selectedId:null,selectionReason:'',coverage:[],spokenClose:{businessName:business,service:product,action:''}};
}
