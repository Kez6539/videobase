import {emptyCreative,neutralVoice} from '../src/creative.ts';
import {canonical,projectSchema,type Project} from '../src/project.ts';
import {planShots} from '../src/shots.ts';

export const storeKey='videobase.projects.v2';
// The version before this one wipes its whole store if one advert has anything new in it. Only read it, so going back is safe.
export const earlierKey='videobase.projects.v1';
type Store=Pick<Storage,'getItem'|'setItem'>;

function readStore(store:Store,key:string):{projects:Project[];unreadable:unknown[]}|undefined{
  const projects:Project[]=[],unreadable:unknown[]=[];
  let text:string|null=null;
  try{text=store.getItem(key);}catch{/* Storage is blocked. The first save reports it. */}
  if(!text)return undefined;
  let saved:unknown;
  try{saved=JSON.parse(text);}catch{saved=text;}
  for(const record of Array.isArray(saved)?saved:[saved]){
    const parsed=projectSchema.safeParse(record);
    if(parsed.success)projects.push(parsed.data);else unreadable.push(record);
  }
  return {projects,unreadable};
}
export function loadDrafts(store:Store):{projects:Project[];unreadable:unknown[]}{
  const now=readStore(store,storeKey),earlier=readStore(store,earlierKey);
  if(!now)return earlier??{projects:[],unreadable:[]};
  // An older tab, or a spell back on the earlier version, may have added an advert there since.
  const held=new Set([...now.projects,...now.unreadable].map(r=>(r as {id?:unknown}|null)?.id));
  return {projects:[...now.projects,...(earlier?.projects??[]).filter(p=>!held.has(p.id))],unreadable:now.unreadable};
}

// Unreadable records are written back beside the good ones, so a save never drops them.
// Another tab may have saved since this one opened, so each save also keeps what that tab wrote.
export function trackSaves(store:Store,projects:Project[],unreadable:unknown[]){
  const stored=()=>loadDrafts(store).projects.map(p=>[p.id,JSON.stringify(p)] as const);
  const lastGood=new Map(projects.map(p=>[p.id,JSON.stringify(p)]));
  const seen=new Map([...lastGood,...stored()]);
  let problem:'full'|'blocked'|undefined,kept:string|undefined;
  return {
    save():boolean{
      const next=new Map<string,string>(),newer=new Map<string,string>(),arrived:Project[]=[];
      let copy:Project|undefined;
      for(const [id,text] of stored())if(text!==seen.get(id))newer.set(id,text);
      for(const p of projects){
        const text=JSON.stringify(p),valid=projectSchema.safeParse(JSON.parse(text)).success;
        const theirs=newer.get(p.id);
        if(theirs&&(!valid||text===lastGood.get(p.id))){next.set(p.id,theirs);continue;}
        newer.delete(p.id);
        const keep=valid?text:lastGood.get(p.id);
        if(keep)next.set(p.id,keep);
        if(theirs)arrived.push(copy=importedCopy(JSON.parse(theirs) as Project,[...projects,...arrived],'other tab'));
      }
      for(const [id,text] of newer)if(!next.has(id))arrived.push(JSON.parse(text) as Project);
      for(const p of arrived){newer.delete(p.id);next.set(p.id,JSON.stringify(p));}
      kept=undefined;
      try{store.setItem(storeKey,'['+[...next.values(),...unreadable.map(r=>JSON.stringify(r))].join(',')+']');}
      catch(error){problem=error instanceof DOMException&&error.name==='SecurityError'?'blocked':'full';return false;}
      problem=undefined;kept=copy?.name;projects.push(...arrived);
      // An advert left in "newer" is still open here in its older form. A later edit to it then keeps both.
      for(const [id,text] of next)if(!newer.has(id))lastGood.set(id,text);
      for(const [id,text] of stored())if(!newer.has(id))seen.set(id,text);
      return true;
    },
    // Brings in what another tab saved, except over an advert with work of its own here. Returns what changed.
    refresh(busy:(id:string)=>boolean):string[]{
      const changed:string[]=[];
      for(const [id,text] of stored()){
        if(text===seen.get(id))continue;
        const at=projects.findIndex(p=>p.id===id);
        if(at>=0&&(busy(id)||JSON.stringify(projects[at])!==lastGood.get(id)))continue;
        projects[at<0?projects.length:at]=JSON.parse(text) as Project;
        lastGood.set(id,text);seen.set(id,text);changed.push(id);
      }
      return changed;
    },
    unsaved:():Project[]=>projects.filter(p=>JSON.stringify(p)!==lastGood.get(p.id)),
    problem:()=>problem,
    kept:()=>kept
  };
}

export function newProjectId(name:string,projects:Project[],now=Date.now()):string{
  const base=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'advert';
  let id:string;
  do id=base+'-'+(now++).toString(36);while(projects.some(p=>p.id===id));
  return id;
}

const previewNote='Existing library preview. Listen for tone only. It does not read this advert’s words.';

// The supplied advert's narrator and voice notes belong to that business. Another business keeps only what it chose or wrote.
export function ownVoice(p:Project,supplied:Project):void{
  if(p.brief.business===supplied.brief.business||p.voice.recordingAsset)return;
  const {voice}=p,from=supplied.voice;
  if(voice.direction===from.direction)voice.direction=neutralVoice;
  // A copied narrator still has its preview, unselected. A file that names one without a preview, or requires that exact voice, chose it.
  const copied=!voice.requireExactSelectedVoice&&voice.auditions.some(a=>a.voiceId===from.voiceId)&&!voice.auditions.some(a=>a.selected);
  if(copied&&voice.voiceId===from.voiceId){voice.referenceName='';voice.voiceId='';delete voice.referenceUrl;}
  for(const a of voice.auditions)if(from.auditions.some(b=>b.script===a.script))a.script=previewNote;
}

export function newDraft(supplied:Project,name:string,product:string,projects:Project[]):Project{
  const next=structuredClone(supplied);
  next.id=newProjectId(name,projects);next.name=name;next.status='development';
  next.brief={...next.brief,business:name,product,audience:'[Write the audience]',problem:'[Write the specific problem]',promise:'[Write the supported service promise]',action:'[Choose one action]',proof:[],avoid:['Speeding up speech to fit an arbitrary duration','Invented prices, guarantees or testimonials','Treating a successful file encode as creative approval']};
  next.brand={name,headline:'[Write the closing line]',background:'#171917',accent:'#768b53',ink:'#ffffff',cta:'[Choose one action]',destination:'[Add the destination]'};
  next.script={premise:'',whyFunny:'',lines:[],captions:[],closingCopy:'',closingDelivery:'',pronunciation:{}};
  next.voice={referenceName:'',voiceId:'',direction:neutralVoice,auditions:next.voice.auditions.map(a=>({...a,script:previewNote,selected:false}))};
  next.assets=[];
  next.timeline=[{id:'close',label:'Closing card',kind:'card',sourceStart:0,duration:5,audioUntil:0,spoken:false,speed:1,purpose:'',voicePlaceholder:true}];
  next.creative=emptyCreative(name,product);planShots(next);
  delete next.authorization;next.reviews=[];next.delivery=null;next.generation=null;next.policy.maxCredits=0;
  next.preview.animaticUrl='';delete next.preview.animaticInputHash;delete next.preview.animaticFile;delete next.preview.candidates;
  return next;
}

// A draft from before new businesses had a shot list holds only its closing card.
export function addShotList(p:Project):void{if(p.timeline.length===1&&p.status==='development')planShots(p);}

export function importedCopy(loaded:Project,projects:Project[],label='imported'):Project{
  let name=`${loaded.name} (${label})`;
  for(let n=2;projects.some(p=>p.name===name);n++)name=`${loaded.name} (${label} ${n})`;
  return {...loaded,id:newProjectId(loaded.id,projects),name};
}

const parts:Partial<Record<keyof Project,string>>={name:'name',status:'status',brief:'brief',brand:'closing card',creative:'ideas',script:'script',voice:'voice',assets:'media files',timeline:'edit timing',policy:'timing and credit limits',music:'music',generation:'generation request',authorization:'authorisation',reviews:'review decisions',delivery:'finished files',comparison:'comparison notes',preview:'previews'};
export function changedParts(mine:Project,file:Project):string[]{
  return (Object.keys(parts) as (keyof Project)[]).filter(k=>canonical(mine[k])!==canonical(file[k])).map(k=>parts[k]!);
}
