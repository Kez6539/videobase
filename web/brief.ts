import {unwritten} from '../src/creative.ts';
import type {Project} from '../src/project.ts';

const briefBoxes=[['audience','briefAudience'],['problem','briefProblem'],['promise','briefPromise'],['action','briefAction'],['tone','briefTone']] as const;
const brandBoxes=[['headline','brandHeadline'],['cta','brandCta'],['destination','brandDestination']] as const;
const ideaBoxes=['serviceTruth','audienceRecognition'] as const;

// What each box in the brief shows, by its id. There is always one empty pair for another claim.
export function briefFields(p:Project):Record<string,string>{
  const shown=(text:string)=>unwritten(text)?'':text;
  return Object.fromEntries([
    ...briefBoxes.map(([key,id])=>[id,shown(p.brief[key])]),
    ...brandBoxes.map(([key,id])=>[id,shown(p.brand[key])]),
    ...ideaBoxes.map(id=>[id,p.creative?.[id]??'']),
    ...[...p.brief.proof,{claim:'',source:''}].flatMap((c,i)=>[['briefClaim-'+i,c.claim],['briefSource-'+i,c.source]])
  ]) as Record<string,string>;
}

// A box left empty that was never written stays unwritten, so a brief can be saved in parts.
export function editBrief(p:Project,typed:(id:string)=>string):Project{
  const next=structuredClone(p);
  const words=(id:string,before:string)=>{const text=typed(id).trim();return !text&&unwritten(before)?before:text;};
  for(const [key,id] of briefBoxes)next.brief[key]=words(id,p.brief[key]);
  for(const [key,id] of brandBoxes)next.brand[key]=words(id,p.brand[key]);
  if(next.creative)for(const id of ideaBoxes)next.creative[id]=typed(id).trim();
  next.brief.proof=[...p.brief.proof,undefined].map((_,i)=>({claim:typed('briefClaim-'+i).trim(),source:typed('briefSource-'+i).trim()})).filter(c=>c.claim||c.source);
  return next;
}
