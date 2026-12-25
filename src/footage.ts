import {execFile} from 'node:child_process';
import {mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fitLines} from './dialogue.ts';
import {fileDigest,saveJson} from './io.ts';
import {dialogueHash,isPlaceholder,projectSchema,type Project} from './project.ts';
import {isPlanned,plannedLength,planShots,setTimeline} from './shots.ts';
import {measureSound} from './sound.ts';

// Written into every rendered film, so a copy of one is known wherever it was saved.
export const renderMark='Rendered by VideoBase';
type Probe={streams?:Array<{index:number;duration?:string;disposition?:{attached_pic?:number}}>;packets?:Array<{pts_time?:string;duration_time?:string}>;format?:{tags?:{comment?:string}}};

// The length of the moving picture. A still or a sound file with cover art has none.
async function pictureIn(file:string):Promise<{seconds:number;rendered:boolean}>{
 const probe=async(...args:string[]):Promise<Probe>=>JSON.parse((await promisify(execFile)(process.env['FFPROBE_PATH']??'ffprobe',['-v','error',...args,'-of','json',file],{maxBuffer:Infinity,windowsHide:true}).catch(()=>({stdout:'{}'}))).stdout);
 const {streams=[],format}=await probe('-select_streams','v','-show_entries','stream=index,duration:stream_disposition=attached_pic:format_tags=comment');
 const picture=streams.find(s=>!s.disposition?.attached_pic),rendered=format?.tags?.comment===renderMark;
 if(!picture||picture.duration)return {seconds:Number(picture?.duration)||0,rendered};
 // Mkv and webm give no length for the picture alone, and the sound may run on after it.
 const {packets=[]}=await probe('-select_streams',String(picture.index),'-show_entries','packet=pts_time,duration_time');
 return {seconds:packets.reduce((end,k)=>Math.max(end,(Number(k.pts_time)||0)+(Number(k.duration_time)||0)),0),rendered};
}

export async function attachShot(root:string,p:Project,shotId:string,source:string,sameWords=false):Promise<{project:Project;said:string}>{
 const shot=p.timeline.find(s=>s.id===shotId),takes=p.timeline.filter(s=>s.kind!=='card'||isPlaceholder(s));
 if(!shot||!takes.includes(shot))throw Error((shot?'The closing card is made from the brief, so it takes no footage.':'There is no shot called '+shotId+'.')+' '+(takes.length?'Shots that take footage: '+takes.map(s=>s.id+' ('+s.label+')').join(', ')+'.':'Import the project into the workbench and save its idea to build the shot list.'));
 const file=await realpath(source).catch(()=>{throw Error('There is no file at '+source);}),renders=await realpath(path.join(root,'.videobase','renders')).catch(()=>undefined);
 const ext=path.extname(file).toLowerCase(),picture=['.mp4','.mov','.m4v','.webm','.mkv'].includes(ext)?await pictureIn(file):undefined,seconds=Math.floor((picture?.seconds??0)*100)/100;
 if(picture?.rendered||renders&&file.startsWith(renders+path.sep))throw Error('That file was rendered from an advert, so it is not footage. Use the filmed clip.');
 if(seconds<1)throw Error('Use a filmed clip of at least one second: mp4, mov, m4v, webm or mkv. A photograph or sound file is not footage.');
 const spoken=shot.spoken||shot.role==='setup'&&(isPlanned(p)||p.script.format!=='caption-led');
 if(spoken&&!p.script.lines.length)throw Error('Write the character lines before adding the scene, so it can be recorded against them.');
 if(spoken&&!(await measureSound(file)).seconds)throw Error('This take has no sound, so nobody would be heard speaking. Use the take with its sound.');
 const bytes=await readFile(file),sha256=fileDigest(bytes),scriptHash=spoken?await dialogueHash(p):undefined;
 // Kept beside the clips, because a newer take replaces the asset that held it.
 const linesFile=path.join(root,'.videobase','assets',p.id,`lines-${sha256.slice(0,16)}.json`);
 const filmedFor=p.assets.find(a=>a.sha256===sha256&&a.scriptHash)?.scriptHash??await readFile(linesFile,'utf8').then(text=>(JSON.parse(text) as {scriptHash:string}).scriptHash,()=>undefined);
 if(spoken&&!sameWords&&filmedFor&&filmedFor!==scriptHash)throw Error('This take was filmed for earlier lines, and they have changed since. Film the scene again, or change the lines back. If the take does say the lines as they are now, add --same-words.');
 const assetId='shot-'+shotId,held=p.assets.find(a=>a.id===shot.assetId),same=shot.kind==='video'&&held?.sha256===sha256;
 const relative=same?held.path:`.videobase/assets/${p.id}/${shotId}-${sha256.slice(0,16)}${ext}`;
 const next=structuredClone(p),said:string[]=[];
 // The same file again keeps the trims and crops already set for it.
 if(!same){
  const duration=spoken?seconds:Math.floor(Math.min(plannedLength(p,shot),seconds/shot.speed)*100)/100;
  const {framing,...rest}=shot;
  setTimeline(next,next.timeline.map(s=>s.id===shotId?{...rest,kind:'video',assetId,sourceStart:0,duration,audioUntil:spoken?duration:0,spoken}:s));
  const used=new Set([...next.timeline.map(s=>s.assetId),p.voice.recordingAsset,p.music?.assetId,p.brand.fontAsset,...p.assets.filter(a=>a.path===p.brand.logo).map(a=>a.id)]);
  next.assets=[...next.assets.filter(a=>a.id!==assetId&&(a.id!==held?.id||used.has(a.id))),{id:assetId,path:relative,sha256,kind:'video',scriptHash}];
  if(framing)said.push('The old crops were for another clip, so the whole picture is shown.');
  if(spoken&&fitLines(next,seconds))said.push('The estimated line times ran past the end of this take, so they were moved to fit it. An earlier script approval needs giving again.');
  planShots(next);
 }else if(spoken)next.assets=next.assets.map(a=>a.id===held!.id?{...a,scriptHash}:a);
 const project=projectSchema.parse(JSON.parse(JSON.stringify(next))); // A saved project must open again.
 await mkdir(path.join(root,path.dirname(relative)),{recursive:true});await writeFile(path.join(root,relative),bytes);
 if(spoken)await saveJson(linesFile,{scriptHash});
 const placed=project.timeline.find(s=>s.id===shotId)!,left=project.timeline.filter(isPlaceholder);
 return {project,said:[
  `${shot.label}: ${path.basename(source)} is ${seconds.toFixed(2)} seconds long and the film uses ${placed.duration.toFixed(2)}.`+(spoken?'':' Its own sound is off.'),
  ...(spoken?['Recorded as filmed for these lines. Listen that it says them:',...p.script.lines.map(l=>'  '+l.speaker+': '+l.text)]:[]),
  ...said,
  left.length?'Still placeholders: '+left.map(s=>s.id+' ('+s.label+')').join(', ')+'.':'Every shot has footage. Render the drafts again and watch them.'
 ].join('\n')};
}
