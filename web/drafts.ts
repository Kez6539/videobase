import {canonical,projectSchema,type Project} from '../src/project.ts';

export const storeKey='videobase.projects.v1';
type Store=Pick<Storage,'getItem'|'setItem'>;

export function loadDrafts(store:Store):{projects:Project[];unreadable:unknown[]}{
  const projects:Project[]=[],unreadable:unknown[]=[];
  let text:string|null=null;
  try{text=store.getItem(storeKey);}catch{/* Storage is blocked. The first save reports it. */}
  if(!text)return {projects,unreadable};
  let saved:unknown;
  try{saved=JSON.parse(text);}catch{saved=text;}
  for(const record of Array.isArray(saved)?saved:[saved]){
    const parsed=projectSchema.safeParse(record);
    if(parsed.success)projects.push(parsed.data);else unreadable.push(record);
  }
  return {projects,unreadable};
}

// Unreadable records are written back beside the good ones, so a save never drops them.
export function trackSaves(store:Store,projects:Project[],unreadable:unknown[]){
  const lastGood=new Map(projects.map(p=>[p.id,JSON.stringify(p)]));
  let problem:'full'|'blocked'|undefined;
  return {
    save():boolean{
      const next=new Map<string,string>();
      for(const p of projects){
        const text=JSON.stringify(p);
        const keep=projectSchema.safeParse(JSON.parse(text)).success?text:lastGood.get(p.id);
        if(keep)next.set(p.id,keep);
      }
      try{store.setItem(storeKey,'['+[...next.values(),...unreadable.map(r=>JSON.stringify(r))].join(',')+']');}
      catch(error){problem=error instanceof DOMException&&error.name==='SecurityError'?'blocked':'full';return false;}
      problem=undefined;
      for(const [id,text] of next)lastGood.set(id,text);
      return true;
    },
    unsaved:():Project[]=>projects.filter(p=>JSON.stringify(p)!==lastGood.get(p.id)),
    problem:()=>problem
  };
}

export function newProjectId(name:string,projects:Project[],now=Date.now()):string{
  const base=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'advert';
  let id:string;
  do id=base+'-'+(now++).toString(36);while(projects.some(p=>p.id===id));
  return id;
}

export function importedCopy(loaded:Project,projects:Project[]):Project{
  let name=loaded.name+' (imported)';
  for(let n=2;projects.some(p=>p.name===name);n++)name=`${loaded.name} (imported ${n})`;
  return {...loaded,id:newProjectId(loaded.id,projects),name};
}

const parts:Partial<Record<keyof Project,string>>={name:'name',status:'status',brief:'brief',brand:'closing card',creative:'ideas',script:'script',voice:'voice',assets:'media files',timeline:'edit timing',policy:'timing and credit limits',music:'music',generation:'generation request',authorization:'authorisation',reviews:'review decisions',delivery:'finished files',comparison:'comparison notes',preview:'previews'};
export function changedParts(mine:Project,file:Project):string[]{
  return (Object.keys(parts) as (keyof Project)[]).filter(k=>canonical(mine[k])!==canonical(file[k])).map(k=>parts[k]!);
}
