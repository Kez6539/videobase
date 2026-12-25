import {spokenEnd,type Creative} from './creative.ts';
import {words,type Project} from './project.ts';

type Line=Project['script']['lines'][number];
type Row={speaker:string;text:string};
type Concept=Creative['concepts'][number];
const conceptFields=['title','firstFrame','premise','punchline','serviceConnection','visualPayoff','risk'] as const;
export type ConceptEdit=Pick<Concept,typeof conceptFields[number]>;

const pause=.65;
const opening=.5;
const unwritten='Natural conversational delivery; leave the planned beat.';
const key=(l:Row)=>(l.speaker.trim()+': '+l.text.trim()).trim();
const sameWords=(a:Row[],b:Row[])=>a.length===b.length&&a.every((l,i)=>key(l)===key(b[i]!));
const round=(n:number)=>Math.round(n*100)/100;

// For each row, the old line it still is, or -1. The longest run of lines in their
// old order is kept, so a repeated line is matched by its place.
function kept(old:Row[],rows:Row[]):number[]{
 const best=Array.from({length:old.length+1},()=>new Array<number>(rows.length+1).fill(0));
 for(let i=old.length-1;i>=0;i--)for(let j=rows.length-1;j>=0;j--)
  best[i]![j]=key(old[i]!)===key(rows[j]!)?best[i+1]![j+1]!+1:Math.max(best[i+1]![j]!,best[i]![j+1]!);
 const from=rows.map(()=>-1);
 for(let i=0,j=0;i<old.length&&j<rows.length;){
  if(key(old[i]!)===key(rows[j]!))from[j++]=i++;
  else if(best[i+1]![j]!>=best[i]![j+1]!)i++;
  else j++;
 }
 return from;
}

// Kept lines are returned untouched. New, changed and moved lines get an estimated time
// between them and before sceneEnd, at a pace no faster than maxWpm. One that cannot fit
// overlaps the next line or passes sceneEnd, which creativeAudit reports.
export function retime(old:Line[],rows:Row[],maxWpm:number,sceneEnd?:number):Line[]{
 const from=kept(old,rows);const spare=old.filter((_,i)=>!from.includes(i));const out:Line[]=[];
 for(let j=0;j<rows.length;){
  if(from[j]!>=0){out.push(old[from[j]!]!);j++;continue;}
  let stop=j;while(stop<rows.length&&(from[stop]!<0||old[from[stop]!]!.estimated))stop++;
  const limit=stop<rows.length?old[from[stop]!]!.start:sceneEnd;
  const after=Math.max(-1,...from.slice(0,j))+1;
  const replaced=from.includes(after)?undefined:old[after];
  const floor=out.at(-1)?.end??0;
  const start=replaced?Math.max(floor,replaced.start):floor;
  const lead=replaced?0:out.length?pause:opening;
  const run=rows.slice(j,stop).map((row,k)=>{
   const count=words(row.text);const quick=Math.max(.3,count/(maxWpm*.95)*60);
   const same=from[j+k]!>=0?old[from[j+k]!]!:undefined;
   const at=same?-1:spare.findIndex(l=>key(l)===key(row));
   const source=same??(at>=0?spare.splice(at,1)[0]:undefined);
   return {row,quick,easy:Math.max(1.2,count/2.2,quick),performance:source?.performance??unwritten};
  });
  const quick=run.reduce((n,l)=>n+l.quick,0);
  const easy=run.reduce((n,l)=>n+l.easy,0)+lead+pause*(run.length-1)+(limit===undefined?0:pause);
  const ease=limit===undefined?1:Math.min(1,Math.max(0,(limit-start-quick)/(easy-quick)));
  let at=start+lead*ease;
  for(const l of run){
   const end=at+l.quick+(l.easy-l.quick)*ease;
   out.push({speaker:l.row.speaker,text:l.row.text,performance:l.performance,start:round(at),end:round(end),estimated:true});
   at=end+pause*ease;
  }
  j=stop;
 }
 return out;
}

// Fits estimated lines into a take that ends before they do. Times someone has set are left alone.
export function fitLines(p:Project,seconds:number):boolean{
 const old=p.script.lines;
 if(!old.some(l=>l.end>seconds)||!old.every(l=>l.estimated))return false;
 const lines=retime([],old,p.policy.maxSpokenWpm,seconds).map((l,i)=>({...l,performance:old[i]!.performance}));
 p.script.lines=lines;
 p.script.captions=[...lines.map(l=>({kind:'dialogue' as const,text:l.text,start:l.start,end:l.end})),...p.script.captions.filter(c=>c.kind!=='dialogue')];
 const chosen=p.creative?.concepts.find(x=>x.id===p.creative!.selectedId);
 if(chosen&&sameWords(chosen.dialogue,lines))chosen.dialogue=structuredClone(lines);
 return true;
}

function retimeScript(p:Project,rows:Row[]):void{
 const old=p.script.lines;const lines=retime(old,rows,p.policy.maxSpokenWpm,spokenEnd(p.timeline));
 const holds=new Map<Line,Project['script']['captions']>(old.map(l=>[l,[]]));
 for(const cue of p.script.captions.filter(c=>c.kind==='dialogue')){
  const shared=(l:Line)=>Math.min(l.end,cue.end)-Math.max(l.start,cue.start);
  const said=old.filter(l=>l.text.includes(cue.text));
  const owner=(said.length?said:old).reduce<Line|undefined>((a,l)=>a&&shared(a)>=shared(l)?a:l,undefined);
  if(owner)holds.get(owner)!.push(cue);
 }
 p.script.captions=[...lines.flatMap(l=>holds.get(l)??[{kind:'dialogue' as const,text:l.text,start:l.start,end:l.end}]),...p.script.captions.filter(c=>c.kind!=='dialogue')];
 p.script.lines=structuredClone(lines);p.script.format=lines.length?'dialogue':'caption-led';
}

export function saveConcept(p:Project,id:string,edit:ConceptEdit,rows:Row[]):{linesChanged:boolean;scriptChanged:boolean;estimated:number}{
 const c=p.creative!;const x=c.concepts.find(x=>x.id===id)!;const selected=c.selectedId===id;
 const scriptChanged=selected&&!sameWords(p.script.lines,rows);
 const linesChanged=scriptChanged||!sameWords(x.dialogue,rows);
 if(selected){
  // A blank story can only be filled in here: the pacing page no longer has boxes for it.
  if(edit.premise!==x.premise||!p.script.premise.trim())p.script.premise=edit.premise;
  if(edit.serviceConnection!==x.serviceConnection||!p.script.whyFunny.trim())p.script.whyFunny=edit.serviceConnection;
  if(scriptChanged)retimeScript(p,rows);
 }
 if(!sameWords(x.dialogue,rows))x.dialogue=retime(x.dialogue,rows,p.policy.maxSpokenWpm,spokenEnd(p.timeline));
 for(const field of conceptFields)x[field]=edit[field];
 return {linesChanged,scriptChanged,estimated:(selected?p.script.lines:x.dialogue).filter(l=>l.estimated).length};
}
