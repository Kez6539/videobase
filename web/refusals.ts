import {exactVoiceIdentityFindings,filmNames,filmProblems,projectSchema,stageHash,timelineDuration,type Project,type Stage} from '../src/project.ts';
import {films,isCurrent} from './films.ts';

const watchedShare=.8;
const progress=(verb:string,seconds:number,needed:number)=>`You have ${verb} ${Math.floor(seconds)} of the ${Math.ceil(needed)} seconds needed, at normal speed with the sound on.`;

export function reviewTextRefusal(reviewer:string,note:string):string|undefined{
  const missing=[reviewer.length<2?'your name':'',note.length<5?'a note saying what works or what to change':''].filter(Boolean);
  return missing.length?`Add ${missing.join(' and ')}.`:undefined;
}

// Shown before submitting and checked again on submit, so the page never promises an approval it then refuses.
// "opened" says whether the file with that fingerprint was chosen from this computer. A linked film never counts, because the page cannot check it.
export async function approvalRefusal(p:Project,stage:Stage,heard:(label:string)=>number,opened:(sha256:string)=>boolean):Promise<string|undefined>{
  if(stage==='voice'){
    if(!p.voice.recordingAsset||!p.voice.recordingUrl)return 'There is no recording of the closing script to approve yet. A reference preview does not count.';
    if(exactVoiceIdentityFindings(p).length)return 'This advert needs the exact selected narrator. The current recording is not confirmed as that voice, so it cannot be approved.';
    if(!p.voice.recordingDuration)return 'The recording has no length saved with it, so listening cannot be checked. Attach the recording again.';
    const seconds=heard('Business-specific voice recording'),needed=p.voice.recordingDuration*watchedShare;
    if(seconds<needed)return `Listen to the business recording on Voice & script first. ${progress('heard',seconds,needed)}`;
  }
  if(stage==='animatic'){
    const edit=await stageHash(p,'animatic'),film=films(p,stage,edit)[0];
    if(!film)return 'There is no timing study to approve yet.';
    if(!film.record||!isCurrent(film,edit))return `The timing study ${film.record||film.link?.fault?'belongs to an earlier edit':'cannot be confirmed as the current edit'}. Render it again and import the updated project before approving it.`;
    if(!opened(film.record.sha256))return `Choose the ${film.name} on The pacing study first, so the page can check it and play it.`;
    const seconds=heard('Pacing study'),needed=timelineDuration(p)*watchedShare;
    if(seconds<needed)return `Watch the film on The pacing study first. ${progress('watched',seconds,needed)}`;
  }
  if(stage==='spend'&&(!p.generation?.enabled||p.policy.maxCredits===0))return 'There is no priced generation request, so spend cannot be approved.';
  if(stage==='final'){
    const artifacts=p.delivery?.artifacts??[];
    if(!artifacts.length)return 'There are no finished films to approve yet.';
    const problems=await filmProblems(p);
    if(problems.length)return `${problems.join(' ')} Then import the updated project before approving it.`;
    const unchecked=artifacts.filter(a=>!opened(a.sha256));
    if(unchecked.length)return `Choose the ${unchecked.map(a=>filmNames[a.profile]+' film').join(' and the ')} below first, so the page can check ${unchecked.length===1?'it and play it':'them and play them'}.`;
    const needed=timelineDuration(p)*watchedShare;
    const left=artifacts.map(a=>({profile:a.profile,seconds:heard('Final candidate: '+a.profile)})).filter(a=>a.seconds<needed);
    if(left.length)return `Watch the finished film${left.length===1?'':'s'} below first, at normal speed with the sound on. Watched so far: ${left.map(a=>`${a.profile} ${Math.floor(a.seconds)} of ${Math.ceil(needed)} seconds`).join(', ')}.`;
  }
  return undefined;
}

const briefLabels:Record<string,string>={audience:'Audience',problem:'Specific problem',promise:'Supported service promise',action:'One action for the viewer'};
export function briefRefusal(next:Project):string|undefined{
  const issues=projectSchema.safeParse(next).error?.issues;
  if(!issues&&next.brief.proof.every(c=>c.claim))return undefined;
  const fields=[...new Set((issues??[]).filter(i=>i.path[0]==='brief').map(i=>briefLabels[String(i.path[1])]).filter(Boolean))];
  const reasons=[fields.length?`Fill in: ${fields.join(', ')}.`:'',...next.brief.proof.flatMap((c,i)=>[c.claim?'':`Write the claim that ${c.source} supports, or clear that address.`,issues?.some(x=>x.path[1]==='proof'&&x.path[2]===i)?`Give ${c.claim?`“${c.claim}”`:'the claim'} a public source address starting https://, with no access key in it.`:''])].filter(Boolean);
  return reasons.join(' ')||'Another part of this advert is not valid, so the brief cannot be saved. Check the character lines on Ideas & service.';
}

export function storyRefusal(hold:string,entry:string):string|undefined{
  const outside=(value:string,min:number,max:number)=>!value.trim()||!(Number(value)>=min&&Number(value)<=max);
  return [outside(hold,4.4,15)?'Set the closing card hold to 4.4 to 15 seconds.':'',outside(entry,0,60)?'Set the narrator entry to 0 to 60 seconds.':''].filter(Boolean).join(' ')||undefined;
}
