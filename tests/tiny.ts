import {execFile,spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import raw from '../examples/defined-detail.json' with {type:'json'};
import {digest,projectSchema} from '../src/project.ts';
import {fileDigest,saveJson} from '../src/io.ts';

const cli=fileURLToPath(new URL('../src/cli.ts',import.meta.url)),tsx=import.meta.resolve('tsx');
export const ffmpeg=process.env['FFMPEG_PATH']??'ffmpeg';
export const canRender=[ffmpeg,process.env['FFPROBE_PATH']??'ffprobe'].every(program=>spawnSync(program,['-version']).status===0);
export const vb=(root:string,command:string,...args:string[]):Promise<{code:number;stdout:string;stderr:string}>=>promisify(execFile)(process.execPath,['--import',tsx,cli,command,'project.json',...args],{cwd:root}).then(r=>({code:0,...r}),(e:{code:number;stdout:string;stderr:string})=>e);
// A two-second advert with made-up media, ready to render.
export async function tinyAdvert(root:string):Promise<void>{
 const ff=(...args:string[])=>promisify(execFile)(ffmpeg,['-v','error','-y',...args]);
 await ff('-f','lavfi','-i','color=c=blue:s=108x192:r=30:d=1',path.join(root,'shot.mp4'));
 await ff('-f','lavfi','-i','sine=f=220:d=0.8',path.join(root,'voice.wav'));
 const p=projectSchema.parse(structuredClone(raw));
 const asset=async(id:string,file:string,kind:'video'|'audio')=>({id,path:file,kind,sha256:fileDigest(await readFile(path.join(root,file)))});
 p.id='tiny';p.assets=[await asset('shot','shot.mp4','video'),await asset('voice','voice.wav','audio')];
 delete p.brand.logo;delete p.brand.sceneLogo;delete p.brand.fontAsset;
 const shot={...p.timeline[0]!,id:'shot',kind:'video' as const,assetId:'shot',sourceStart:0,duration:1,audioUntil:0,spoken:false};delete shot.framing;
 p.timeline=[shot,{...shot,id:'close',kind:'card',duration:1}];
 p.script={...p.script,format:'caption-led',lines:[],displayCopy:[{text:'Hello',start:0,end:.5}],captions:[{kind:'display',text:'Hello',start:0,end:.5},{kind:'narration',text:p.script.closingCopy,start:.5,end:1.3}]};
 Object.assign(p.policy,{minEndcardSeconds:1,maxNarrationWpm:9999,minReactionSeconds:0,voiceStart:.5});
 Object.assign(p.voice,{recordingAsset:'voice',recordingDuration:.8,recordingScriptHash:await digest(p.script.closingCopy)});
 p.authorization={mode:'agent-directed-development',instruction:'Test fixture only.',at:'2026-01-01T00:00:00.000Z',grantedBy:'user'};
 await saveJson(path.join(root,'project.json'),projectSchema.parse(p));
}
