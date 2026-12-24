import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {silentLines,type Finding,type Project,type Sound} from './project.ts';

const rate=8000,channels=2;
const quiet=32; // About -60 dBFS, well below speech and most room tone.

export async function measureSound(file:string):Promise<Sound>{
 const run=promisify(execFile);
 const {stdout:streams}=await run(process.env['FFPROBE_PATH']??'ffprobe',['-v','error','-select_streams','a:0','-show_entries','stream=index','-of','csv=p=0',file],{windowsHide:true});
 if(!streams.trim())return {seconds:0,audible:()=>false};
 // Gaps and a late start are filled with silence, so a sample's place is its time in the file.
 const {stdout}=await run(process.env['FFMPEG_PATH']??'ffmpeg',['-v','error','-i',file,'-map','0:a:0','-af',`aresample=${rate}:async=1:first_pts=0`,'-ac',String(channels),'-f','s16le','-'],{encoding:'buffer',maxBuffer:Infinity,windowsHide:true});
 const audible=(from:number,to:number)=>{
  const last=Math.min(Math.ceil(to*rate)*channels,Math.floor(stdout.length/2));
  for(let i=Math.floor(from*rate)*channels;i<last;i++)if(Math.abs(stdout.readInt16LE(i*2))>quiet)return true;
  return false;
 };
 const seconds=stdout.length/2/channels/rate;
 return {seconds:audible(0,seconds)?seconds:0,audible};
}

// Checks the filmed sound itself. candidateCoverage checks the plan.
export async function sourceSoundFindings(p:Project,files:Record<string,string>):Promise<Finding[]>{
 const sounds:Record<string,Sound>={};
 for(const {spoken,kind,assetId} of p.timeline)if(spoken&&kind==='video'&&assetId&&files[assetId])sounds[assetId]??=await measureSound(files[assetId]);
 const lines=silentLines(p,sounds);if(!lines)return [];
 const takes=Object.entries(sounds).map(([id,s])=>id+(s.seconds?' has '+s.seconds.toFixed(2)+' seconds of sound':' has no sound')).join(', ');
 return [{code:'source-silent',level:'block',message:'The filmed sound does not cover the conversation. Silent: '+lines+'. In the files, '+takes+'. Use a complete take, or correct the shot’s start (sourceStart) or the line times.'}];
}
