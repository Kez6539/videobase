import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {at,example,fits,go,open,other,pick,picture,taxi} from './setup.ts';

const run=promisify(execFile),cli=fileURLToPath(new URL('../../src/cli.ts',import.meta.url)),tsx=import.meta.resolve('tsx');
const adam=example(taxi).voice.voiceId as string,record='https://example.com/read-record.json';
const flags=(method:string,voice=adam)=>['--method',method,'--voice-id',voice,'--record',record];
const wanted=/This advert needs the exact selected narrator/,listen=/Listen to the business recording/;
const cases=[
  ['missing',[],/Voice not confirmed\. There is no evidence/,wanted],
  ['recreated',flags('reference-recreation'),/Recreated voice\. .*not the original recording/,wanted],
  ['different',flags('library','another-voice'),/Different voice\. .*not the chosen narrator/,wanted],
  ['matching',flags('library'),/Matches the chosen narrator\./,listen]
] as const;
const files=new Map<string,string>();let dir:string;

// Real audio, measured by the real ffprobe, attached with the real command.
before(async()=>{
  dir=await mkdtemp(path.join(tmpdir(),'videobase-voice-page-'));
  const command=(...args:string[])=>run(process.execPath,['--import',tsx,cli,...args],{cwd:dir});
  for(const [name,pitch] of [['one','300'],['two','400']] as const)await run('ffmpeg',['-v','error','-f','lavfi','-i',`sine=${pitch}:d=6`,path.join(dir,name+'.wav')]);
  await Promise.all([...cases.map(([state,evidence])=>[state,evidence] as const),['replaced',flags('library')] as const].map(async([state,evidence])=>{
    const p=example(taxi),file=path.join(dir,state+'.json');p.id=`voice-${state}-x1`;p.name=`Voice ${state}`;
    await writeFile(file,JSON.stringify(p));await command('attach-voice',file,'one.wav','https://example.com/read.wav',...evidence);
    if(state==='replaced')await command('import-asset',file,'brand-voice','two.wav');
    files.set(state,await readFile(file,'utf8'));
  }));
});
after(()=>rm(dir,{recursive:true,force:true}));

describe('whose voice the recording is',{concurrency:2},()=>{for(const width of [1440,390])test(`${width} wide`,async()=>{
  const page=await open(width,'',{hasTouch:width<800});await at(page,taxi,'creative');
  const load=async(state:string)=>{
    const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
    await (await chooser).setFiles({name:state+'.json',mimeType:'application/json',buffer:Buffer.from(files.get(state)!)});
    await page.waitForFunction(id=>location.hash.startsWith(`#${id}/`),`voice-${state}-x1`);await go(page,`voice-${state}-x1`,'voice');
  };
  await go(page,taxi,'voice');assert.match(await page.innerText('main'),/Business-specific recording: not recorded/);assert.equal(await page.locator('#recordingIdentity').count(),0);
  for(const [state,evidence,says,refusal] of cases){
    await load(state);const note=page.locator('#recordingIdentity');
    assert.match(await note.innerText(),says);assert.match(await note.innerText(),/is not a listening approval/);assert.doesNotMatch(await page.innerText('main'),/Actual recording for/);
    const link=page.getByRole('link',{name:'Open the supporting record'});assert.equal(await link.count(),evidence.length?1:0);
    if(evidence.length){assert.equal(await link.getAttribute('href'),record);assert.ok((await link.boundingBox())!.height>=24);}
    await fits(page);await note.scrollIntoViewIfNeeded();await picture(page,'voice-'+state,width);
    await go(page,`voice-${state}-x1`,'review');await page.selectOption('#reviewStage','voice');await page.selectOption('#reviewDecision','approved');
    await page.waitForFunction(()=>document.querySelector('#reviewNeeds')?.textContent);assert.match(await page.innerText('#reviewNeeds'),refusal);
    await page.fill('#reviewer','Test reviewer');await page.fill('#reviewNote','Sounds right to me.');await page.click('#reviewForm .primary');
    await page.waitForSelector('#reviewReason:not([hidden])');assert.equal(await page.locator('.history article').count(),0,'evidence was taken as an approval');
  }
  await page.goBack();await at(page,'voice-matching-x1','voice');await page.reload();await at(page,'voice-matching-x1','voice');assert.match(await page.innerText('#recordingIdentity'),/Matches the chosen narrator/);
  await load('replaced');assert.match(await page.innerText('main'),/The recording file was replaced\. Attach it again/);assert.equal(await page.locator('#recordingIdentity').count(),0);await picture(page,'voice-replaced',width);
  await pick(page,other,'voice');assert.match(await page.innerText('#recordingIdentity'),/Recreated voice/);
  await page.context().close();
});});
