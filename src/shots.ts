import {isPlaceholder,narratorSays,timelineDuration,words,type Project} from './project.ts';

type Shot=Project['timeline'][number];
const plan=[
 {id:'scene',role:'setup',label:'The scene'},
 {id:'process',role:'process',label:'Service in progress'},
 {id:'result',role:'result',label:'Finished result'}
] as const;
const reaction=1.5; // Quiet left after the last line. The policy's minimum is only the least a finished film may have.
const tail=1; // Given when the closing card has to grow. The checks accept .6, so a shorter hold someone chose is kept.
const round=(n:number)=>Math.round(n*100)/100;
const startOf=(timeline:Shot[],id:string)=>{let at=0;for(const s of timeline){if(s.id===id)return at;at+=s.duration;}return undefined;};

// The shot list made here, rather than one arranged by hand.
export function isPlanned(p:Project):boolean{
 const close=p.timeline.at(-1)!,shots=p.timeline.slice(0,-1);
 return !!p.creative&&close.kind==='card'&&!isPlaceholder(close)&&(!shots.length||shots.length===plan.length&&plan.every((x,i)=>x.id===shots[i]!.id&&x.role===shots[i]!.role));
}
export const plannedLength=(p:Project,shot:Shot):number=>isPlanned(p)?p.creative!.coverage.find(c=>c.role===shot.role)?.duration??4:shot.duration;

function moveNarrator(p:Project,to:number):void{
 const by=to-p.policy.voiceStart;p.policy.voiceStart=to;
 if(by)for(const c of p.script.captions)if(c.kind==='narration'){c.start=round(Math.max(0,c.start+by));c.end=round(Math.max(.01,c.end+by));}
}
// Puts in new shot lengths. The narrator and music stay at the same place in the shot each starts on.
export function setTimeline(p:Project,timeline:Shot[]):void{
 const moved=(t:number)=>{
  let at=0;
  for(const s of p.timeline){
   if(t<at+s.duration-.005){const start=startOf(timeline,s.id);return start===undefined||Math.abs(start-at)<.005?t:round(start+t-at);}
   at+=s.duration;
  }
  return round(t+timeline.reduce((n,s)=>n+s.duration,0)-at);
 };
 const voice=moved(p.policy.voiceStart),music=p.music&&moved(p.music.start);
 p.timeline=timeline;moveNarrator(p,voice);if(p.music)p.music.start=music!;
}

function writeNarratorCaptions(p:Project,length:number):void{
 if(narratorSays(p,p.script.closingCopy))return;
 const parts=p.script.closingCopy.trim().split(/(?<=[.!?])\s+/).filter(Boolean),letters=parts.reduce((n,s)=>n+s.length,0);
 let at=p.policy.voiceStart;
 p.script.captions=[...p.script.captions.filter(c=>c.kind!=='narration'),...parts.map(text=>{const start=at;at+=length*text.length/letters;return {kind:'narration' as const,text,start:round(start),end:round(at),estimated:true as const};})];
}

// Builds the film from the chosen idea and what it must show. A shot with footage keeps it. One without is a card, so it can never pass as footage.
export function planShots(p:Project):void{
 if(!isPlanned(p))return;
 const c=p.creative!,chosen=c.concepts.find(x=>x.id===c.selectedId),first=p.timeline.length===1;
 const lastLine=p.script.lines.reduce((end,l)=>Math.max(end,l.end),0),quiet=Math.max(p.policy.minReactionSeconds,reaction),recorded=!!p.voice.recordingAsset;
 const shots=plan.map(({id,role,label}):Shot=>{
  const purpose=role==='setup'?chosen?.firstFrame.trim()||chosen?.premise.trim()||'Choose an idea and write its lines on Ideas & service.':c.coverage.find(s=>s.role===role)?.description.trim()||'Not written yet. Say what to show on Ideas & service.';
  const held=p.timeline.find(s=>s.id===id),shot:Shot={id,label,role,kind:'card',sourceStart:0,duration:4,audioUntil:0,spoken:false,speed:1,...held,purpose,voicePlaceholder:role==='result'&&!recorded};
  if(isPlaceholder(shot))shot.duration=role==='setup'?p.script.lines.length?round(lastLine+quiet):6:plannedLength(p,shot);
  return shot;
 });
 const close:Shot={...p.timeline.at(-1)!,purpose:'The business name, one action and where to go.',voicePlaceholder:!recorded};
 setTimeline(p,[...shots,close]);
 if(first){
  moveNarrator(p,round(startOf(p.timeline,'result')!));
  p.preview.animaticNote='The shots come from your chosen idea and what the film must show. A shot with no footage yet plays as a labelled placeholder card.';
 }
 const soonest=round(lastLine+p.policy.minReactionSeconds+.01);
 if(p.policy.voiceStart<soonest)moveNarrator(p,soonest);
 const length=p.voice.recordingDuration??words(p.script.closingCopy)/p.policy.maxNarrationWpm*60;
 writeNarratorCaptions(p,length);
 const short=p.policy.voiceStart+length+tail-timelineDuration(p);
 if(short>tail-.6)close.duration=Math.ceil((close.duration+short)*10)/10;
 close.duration=Math.max(close.duration,p.policy.minEndcardSeconds);
}
