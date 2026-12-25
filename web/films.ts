import {filmNames,type Project,type Stage} from '../src/project.ts';

type FilmRecord={profile:'reels'|'feed';sha256:string;inputHash?:string|undefined;path?:string|undefined};
// A film shown for review: the rendered file on record, and any address the page can only play.
export type Film={id:'pacing'|'reels'|'feed';label:string;name:string;record?:FilmRecord|undefined;link?:{url:string;fault:'earlier'|'other'|undefined}|undefined};

export function films(p:Project,stage:Stage,edit:string):Film[]{
  if(stage==='animatic'){
    const {animaticFile:record,animaticUrl:url,animaticInputHash:linked}=p.preview;
    if(!record&&!url)return [];
    return [{id:'pacing',label:'Pacing study',name:record?`${filmNames[record.profile]} draft`:'pacing study',record,link:url?{url,fault:linked&&linked!==edit?'earlier':undefined}:undefined}];
  }
  if(stage!=='final')return [];
  return (['reels','feed'] as const).flatMap(profile=>{
    const record=p.delivery?.artifacts.find(a=>a.profile===profile),linked=p.preview.candidates?.find(c=>c.profile===profile);
    if(!record&&!linked)return [];
    const fault=!record||!linked?undefined:linked.sha256!==record.sha256?'other':record.inputHash&&record.inputHash!==edit?'earlier':undefined;
    return [{id:profile,label:'Final candidate: '+profile,name:`${filmNames[profile]} film`,record,link:linked&&{url:linked.url,fault}}];
  });
}
export const isCurrent=(film:Film,edit:string):boolean=>film.record?.inputHash===edit;
// What the page can truthfully say about the film on screen, and what to do next.
export function filmNote(film:Film,edit:string,opened:boolean):string{
  const {name,record,link}=film,current=isCurrent(film,edit);
  if(opened)return current?`Checked. This is the ${name} rendered from the current edit.`:`This ${name} is from an earlier edit. Render it again and import the updated project.`;
  const next=current?`Choose the ${name} on this computer to check it and watch it here.`:'Render it again and import the updated project.';
  if(!link)return current?next:`The ${name} ${record?.inputHash?'is from an earlier edit':'has no record of its edit'}. ${next}`;
  return (link.fault==='earlier'?'The linked film is an older one, from an earlier edit. ':link.fault==='other'?`The linked film is not the ${name} last rendered. `:'The linked film cannot be confirmed as the current edit. ')+next;
}
export function wrongFile(film:Film,others:Film[],sha256:string):string|undefined{
  if(film.record?.sha256===sha256)return undefined;
  const other=others.find(f=>f.record?.sha256===sha256);
  return other?`That is the ${other.name}. Choose the ${film.name} here.`:`That file is not the ${film.name} on record. It may be an older render or a changed copy. Choose the file from the latest render.`;
}
