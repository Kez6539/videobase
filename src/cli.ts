import {creativeAudit,promptPack} from './creative.ts';
import path from 'node:path';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {parseArgs,promisify} from 'node:util';
import {projectSchema,reviewSchema,https,recordingIdentity,fitNarratorCaptions,recordingMethods,stageHash,reviewStatus,sortReceipt,stages,audit,generationBlockers,timelineDuration,filmProblems,type Stage} from './project.ts';
import {loadProject,saveJson,fileDigest,verifyAssets} from './io.ts';
import {reserveRequest,recordTask} from './spend.ts';
import {digest} from './project.ts';
import {attachShot} from './footage.ts';
import {planShots} from './shots.ts';
import {execFile} from 'node:child_process';

async function main():Promise<void>{
  const [command,file,...args]=process.argv.slice(2);
  if(!command||command==='help'){console.log(`VideoBase (no generation calls)\n\n  npm run vb -- creative-audit examples/defined-detail-colour.json\n  npm run vb -- prompt-pack examples/defined-detail-colour.json\n  npm run vb -- audit examples/defined-detail.json\n  npm run vb -- plan examples/defined-detail.json\n  npm run vb -- review-hashes examples/defined-detail.json\n  npm run vb -- import-review examples/defined-detail.json review.json\n  npm run vb -- import-asset examples/defined-detail.json asset-id path/to/file\n  npm run vb -- attach-shot examples/your-project.json scene|process|result path/to/clip.mp4 [--same-words]\n  npm run vb -- attach-voice examples/your-project.json recording.mp3 https://host/recording.mp3 [--method library|existing-recording|reference-recreation|human-recording --voice-id ID --record https://host/record.json]\n  npm run vb -- verify-assets examples/defined-detail.json\n  npm run vb -- render examples/defined-detail.json reels|feed draft|candidate\n  npm run vb -- release examples/your-project.json\n  npm run vb -- reserve examples/defined-detail.json\n  npm run vb -- record-task <request-id> <provider-task-id> [actual-credits]\n\nFFMPEG_PATH and FFPROBE_PATH may point to installed executables.\nMedia, ledgers and renders stay in ignored .videobase/.`);return;}
  if(command==='record-task'){if(!file||!args[0])throw Error('Missing request/task id');await recordTask(process.cwd(),file,args[0],args[1]===undefined?undefined:Number(args[1]));console.log('Task receipt recorded.');return;}
  if(!file)throw Error('A project JSON file is required');const p=await loadProject(file);
  if(command==='creative-audit'){console.log(JSON.stringify(creativeAudit(p),null,2));return;}
  if(command==='prompt-pack'){console.log(JSON.stringify(promptPack(p),null,2));return;}
  if(command==='audit'){console.log(JSON.stringify({id:p.id,duration:timelineDuration(p),findings:await audit(p),generationBlockers:await generationBlockers(p)},null,2));return;}
  if(command==='plan'){let start=0;console.log(JSON.stringify({project:p.name,timeline:p.timeline.map(s=>{const item={...s,start,end:start+s.duration};start+=s.duration;return item;}),duration:start,creditsRequested:p.generation?.quote.credits??0,paidCallsMade:0},null,2));return;}
  if(command==='review-hashes'){for(const stage of stages)console.log(stage,await stageHash(p,stage),await reviewStatus(p,stage));return;}
  if(command==='import-review'){
    if(!args[0])throw Error('Missing review receipt');const bundle=JSON.parse(await readFile(args[0],'utf8')) as {projectId?:unknown;reviews?:unknown};if(bundle.projectId!==p.id)throw Error('Review receipt belongs to a different project');
    if(!Array.isArray(bundle.reviews)||!bundle.reviews.length)throw Error('No review decisions');
    const reviews=bundle.reviews.map(r=>reviewSchema.parse(r));if(reviews.some(r=>Date.parse(r.at)>Date.now()+60_000))throw Error('Review date is in the future');
    const {added,skipped,current,missed}=await sortReceipt(p,reviews);
    const list=skipped.map(({review:r,reason})=>`\n  ${r.stage}, ${r.decision}, ${r.at}: ${reason}`).join('');
    const revised='If the advert was revised in the browser, use Export project there and import the receipt into that file.';
    if(!current)throw Error('Nothing in this receipt is current for this project file, so nothing was imported.'+list+'\n'+revised);
    if(added.length)await saveJson(file,projectSchema.parse({...p,reviews:[...p.reviews,...added]}));
    console.log(added.length?`Imported ${added.length} review decision${added.length===1?'':'s'}, bound to these exact inputs:${added.map(r=>`\n  ${r.stage}, ${r.decision}, ${r.at}`).join('')}`:'Nothing new to import.'+(missed.length?'':' The project already has the current decisions in this receipt.'));
    if(skipped.length)console.log(`Skipped ${skipped.length}:${list}`);
    if(missed.length)console.log(`The newest decision on ${missed.join(' and ')} is not in this project file. ${revised}`);
    return;
  }
  if(command==='import-asset'){
    const [assetId,source]=args;if(!assetId||!source)throw Error('Asset id and source file are required');const asset=p.assets.find(a=>a.id===assetId);if(!asset)throw Error('This project has no asset called '+assetId+'. To add filmed footage, use attach-shot.');
    const target=path.resolve(asset.path);const root=path.resolve('.videobase','assets');if(!target.startsWith(root+path.sep))throw Error('Imported assets must be inside .videobase/assets/');await mkdir(path.dirname(target),{recursive:true});await copyFile(source,target);const before=asset.sha256;asset.sha256=fileDigest(await readFile(target));
    const newVoice=assetId===p.voice.recordingAsset&&asset.sha256!==before;
    if(newVoice){delete p.voice.recordingProvenance;delete p.voice.recordingUrl;delete p.voice.recordingDuration;delete p.voice.recordingScriptHash;}
    const newTake=!!asset.scriptHash&&asset.sha256!==before;if(newTake)delete asset.scriptHash;
    await saveJson(file,p);console.log('Imported '+assetId+'. Earlier reviews affected by its contents are stale.'+(newVoice?' The preview, length and voice evidence belonged to the old recording, so they were removed. Use attach-voice to add them for this one.':'')+(newTake?' It is a different take, so the record of the lines it was filmed for was removed. Use attach-shot to add it to its shot.':''));return;
  }
  if(command==='attach-shot'){
    const {positionals:[shot,source,...extra],values}=parseArgs({args,allowPositionals:true,options:{'same-words':{type:'boolean'}}});
    if(!shot||!source||extra.length)throw Error('Give the shot and one file, with quotes round a file name with spaces: attach-shot '+file+' '+(shot??'scene')+' clip.mp4');
    const {project,said}=await attachShot(process.cwd(),p,shot,source,values['same-words']);await saveJson(file,project);console.log(said);return;
  }
  if(command==='attach-voice'){
    const {positionals:[source,url,...extra],values}=parseArgs({args,allowPositionals:true,options:{method:{type:'string'},'voice-id':{type:'string'},record:{type:'string'}}});
    if(!source||!url)throw Error('Supply the recording file and its public HTTPS preview URL');
    if(extra.length)throw Error(`Not understood: ${extra.join(' ')}. Give the evidence with --method, --voice-id and --record, and put quotes round a file name with spaces`);
    const method=recordingMethods.find(m=>m===values.method),voiceId=values['voice-id']?.trim(),record=values.record;
    if(Object.keys(values).length){
      if(!method)throw Error('Say how the recording was made with --method: library, existing-recording, reference-recreation or human-recording');
      if(!voiceId&&method!=='human-recording')throw Error('Give the ID of the voice with --voice-id');
      if(!https.safeParse(record).success)throw Error('Link the supporting record with --record: a public https:// address with no access key in it');
    }
    const bytes=await readFile(source);const sha256=fileDigest(bytes);const ext=path.extname(source).toLowerCase();if(!['.mp3','.wav','.m4a','.aac','.ogg'].includes(ext))throw Error('Use an audio recording');
    const {stdout}=await promisify(execFile)(process.env['FFPROBE_PATH']??'ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',path.resolve(source)],{windowsHide:true});const duration=Number(stdout.trim());if(!Number.isFinite(duration)||duration<=0)throw Error('Could not measure the voice recording');
    const relative=`.videobase/assets/${p.id}/voice-${sha256.slice(0,16)}${ext}`;
    const held=p.assets.find(a=>a.id===p.voice.recordingAsset)?.sha256===sha256?p.voice.recordingProvenance:undefined;
    const recordingProvenance=method?{...(held?.method===method&&(held.referenceVoiceId??voiceId)===voiceId?held:{}),method,referenceVoiceId:voiceId,reportUrl:record,recordingSHA256:sha256}:held;
    const next=projectSchema.parse({...p,assets:[...p.assets.filter(a=>a.id!=='brand-voice'),{id:'brand-voice',path:relative,sha256,kind:'audio'}],voice:{...p.voice,recordingProvenance,recordingAsset:'brand-voice',recordingUrl:url,recordingDuration:duration,recordingScriptHash:await digest(p.script.closingCopy)}});
    const sameRecording=p.voice.recordingDuration!==undefined&&p.assets.find(a=>a.id===p.voice.recordingAsset)?.sha256===sha256;
    planShots(next);
    const moved=fitNarratorCaptions(next,sameRecording),scriptApproved=moved>0&&await reviewStatus(p,'script')==='approved';
    const checked=projectSchema.parse(next); // A saved project must open again.
    await mkdir(path.dirname(relative),{recursive:true});await copyFile(source,relative);await saveJson(file,checked);const {label,text}=recordingIdentity(next);console.log(`Recording attached and timed.\n${label}. ${text}\n${moved?`Moved ${moved} narrator caption${moved===1?'':'s'} to fit its ${duration.toFixed(1)} seconds. The times are estimated, so check them against the recording.${scriptApproved?' The script needs approving again, because its captions changed.':''}\n`:''}It still needs a listening review.`);return;
  }
  if(command==='verify-assets'){console.log(await verifyAssets(process.cwd(),p));return;}
  if(command==='render'){const profile=args[0]??'reels';const mode=args[1]??'draft';if(!['reels','feed'].includes(profile)||!['draft','candidate'].includes(mode))throw Error('Use reels|feed and draft|candidate');const {render}=await import('./render.ts');const result=await render(process.cwd(),p,profile as 'reels'|'feed',mode as 'draft'|'candidate');
    // Rendering takes minutes. Read the project again so an edit or the other film saved meanwhile is kept.
    const latest=await loadProject(file);const film={profile:profile as 'reels'|'feed',path:path.relative(process.cwd(),result.file).replaceAll('\\','/'),sha256:result.sha256,inputHash:result.inputHash};if(mode==='draft'){latest.preview.animaticFile=film;await saveJson(file,latest);}if(mode==='candidate'){const artifacts=(latest.delivery?.artifacts??[]).filter(a=>a.profile!==profile);artifacts.push(film);latest.delivery={artifacts,technicalChecks:['full-decode','dimensions','duration','audio-48khz']};await saveJson(file,latest);}console.log(JSON.stringify(result,null,2));if(mode==='candidate'){const left=await filmProblems(latest);if(left.length)console.error('Not ready to release. '+left.join(' '));}return;}
  if(command==='release'){const {release}=await import('./render.ts');console.log(await release(process.cwd(),p));return;}
  if(command==='reserve'){console.log(JSON.stringify(await reserveRequest(process.cwd(),p),null,2));return;}
  throw Error('Unknown command: '+command);
}
main().catch((error:unknown)=>{console.error(error instanceof Error?error.message:String(error));process.exitCode=1;});
