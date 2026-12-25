import {execFile} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import raw from '../examples/defined-detail.json' with {type:'json'};
import {closingCopy} from '../src/creative.ts';
import {saveConcept} from '../src/dialogue.ts';
import {projectSchema,type Project} from '../src/project.ts';
import {planShots} from '../src/shots.ts';
import {newDraft} from '../web/drafts.ts';
import {ffmpeg} from './tiny.ts';

export const rows=[{speaker:'Ann',text:'Whose are these?'},{speaker:'Bob',text:'That one is still ringing.'}];
export const idea={title:'The drawer',firstFrame:'A desk drawer that will not shut',premise:'Two colleagues find forty phones',punchline:'That one is still ringing.',serviceConnection:'Nobody is keeping track',visualPayoff:'One tidy bill',risk:'The drawer looks staged'};
// A made-up phone broker, written the way the ideas page saves it.
export function broker():Project{
 const p=newDraft(projectSchema.parse(raw),'Signal Yard','Business mobiles',[]),c=p.creative!,x=c.concepts[0]!;
 Object.assign(p.brief,{audience:'Office managers with ten phones',problem:'Nobody knows who has which phone',promise:'One bill for every business phone',action:'Ask for a quote',proof:[{claim:'Signal Yard puts every phone on one bill.',source:'https://signalyard.example/billing'}]});
 Object.assign(p.brand,{headline:'One bill. Every phone.',cta:'Ask for a quote',destination:'signalyard.example'});
 Object.assign(c,{audienceRecognition:'A drawer of old phones nobody will own up to',continuity:'The same grey desk',selectedId:x.id,selectionReason:'Every office has the drawer'});x.recommendation='develop';
 saveConcept(p,x.id,idea,rows);planShots(p);
 c.coverage=[{id:'process',role:'process',description:'Phones sorted and labelled',duration:4,reference:'The same grey desk'},{id:'result',role:'result',description:'One page on a clear desk',duration:4,reference:'The same grey desk'}];
 c.spokenClose.action='Ask for a quote';p.script.closingCopy=closingCopy(c);planShots(p);
 return projectSchema.parse(p);
}
// Coloured clips with a tone for the voices. They stand in for filmed footage and a recorded read.
export async function clips(root:string):Promise<void>{
 const make=(...args:string[])=>promisify(execFile)(ffmpeg,['-v','error','-y','-threads','1',...args],{encoding:'buffer'});
 const picture=(colour:string,seconds:number)=>['-f','lavfi','-i',`color=c=${colour}:s=108x192:r=30:d=${seconds}`],tone=(seconds:number)=>['-f','lavfi','-i',`sine=f=220:d=${seconds}`],at=(name:string)=>path.join(root,name);
 await Promise.all([
  make(...picture('blue',8),...tone(8),at('scene.mp4')),make(...picture('navy',9),...tone(9),at('new-scene.mp4')),make(...picture('blue',4),...tone(4),at('short-scene.mp4')),
  make(...picture('blue',8),at('silent.mp4')),make(...picture('green',6),at('process.mp4')),make(...picture('orange',3),at('result.mp4')),
  make(...tone(6),at('read.wav')),make(...picture('green',2),...tone(6),at('long-sound.mkv')),make(...picture('green',2),'-metadata','comment=Rendered by VideoBase',at('copied-draft.mp4')),
  make(...picture('green',3),'-c:v','libvpx','-deadline','realtime','-cpu-used','8','-f','webm','pipe:1').then(r=>writeFile(at('no-length.webm'),r.stdout)),make(...picture('red',1),'-frames:v','1',at('still.png'))
 ]);
}
