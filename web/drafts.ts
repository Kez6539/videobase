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

export function importedCopy(loaded:Project,projects:Project[],label='imported'):Project{
  let name=`${loaded.name} (${label})`;
  for(let n=2;projects.some(p=>p.name===name);n++)name=`${loaded.name} (${label} ${n})`;
  return {...loaded,id:newProjectId(loaded.id,projects),name};
}

const parts:Partial<Record<keyof Project,string>>={name:'name',status:'status',brief:'brief',brand:'closing card',creative:'ideas',script:'script',voice:'voice',assets:'media files',timeline:'edit timing',policy:'timing and credit limits',music:'music',generation:'generation request',authorization:'authorisation',reviews:'review decisions',delivery:'finished files',comparison:'comparison notes',preview:'previews'};
export function changedParts(mine:Project,file:Project):string[]{
  return (Object.keys(parts) as (keyof Project)[]).filter(k=>canonical(mine[k])!==canonical(file[k])).map(k=>parts[k]!);
}
