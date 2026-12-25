import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {Page} from 'playwright-core';
import {at,example,fits,go,open,pick,picture,steps,taxi} from './setup.ts';

const row=(id:string)=>`#idea-${id}`;
const isOpen=(page:Page,selector:string)=>page.$eval(selector,el=>(el as HTMLDetailsElement).open);
const load=async(page:Page,project:Record<string,unknown>)=>{
  const chooser=page.waitForEvent('filechooser');await page.click('#importProject');
  await (await chooser).setFiles({name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  await at(page,project['id'] as string,'creative');
};
const onScreen=(page:Page,selector:string)=>page.$eval(selector,el=>{const r=el.getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=innerHeight;});

// Everything a person can see that is too small to read, too faint, or too short to tap.
// Plain text, because the test compiler adds a helper that the page does not have.
const faults=(page:Page)=>page.evaluate<string[]>(`(()=>{
  const out=[],rgb=s=>{const m=s.match(/[\\d.]+/g).map(Number);return m.length<4?[...m,1]:m;};
  const light=c=>{const f=c.map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;});return .2126*f[0]+.7152*f[1]+.0722*f[2];};
  const over=(top,under)=>under.map((v,i)=>v*(1-top[3])+top[i]*top[3]);
  const behind=el=>{const layers=[];for(let n=el;n;n=n.parentElement){const c=rgb(getComputedStyle(n).backgroundColor);layers.unshift(c);if(c[3]===1)break;}return layers.reduce((under,top)=>over(top,under),[255,255,255]);};
  const check=(el,words)=>{
    if(!el.checkVisibility({visibilityProperty:true}))return;
    const style=getComputedStyle(el),back=behind(el),[a,b]=[light(over(rgb(style.color),back)),light(back)],ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    if(parseFloat(style.fontSize)<14)out.push('small '+style.fontSize+': '+words.trim().slice(0,40));
    if(ratio<4.5&&!el.closest(':disabled'))out.push('faint '+ratio.toFixed(2)+': '+words.trim().slice(0,40));
  };
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(walk.nextNode()){const n=walk.currentNode;if(n.data.trim()&&n.parentElement.tagName!=='OPTION')check(n.parentElement,n.data);}
  for(const el of document.querySelectorAll('button,summary,select,input,textarea,a,audio')){
    if(!el.checkVisibility({visibilityProperty:true}))continue;
    if(el.matches('select,input,textarea'))check(el,el.value||el.id);
    if(el.getBoundingClientRect().height<43.9)out.push('short '+el.getBoundingClientRect().height+': '+(el.innerText||el.id||el.tagName).slice(0,40));
  }
  return out;
})()`);

describe('ideas page',{concurrency:3},()=>{for(const width of [1440,390])describe(`${width} wide`,()=>{
  const phone=width<800;

  test('the chosen idea is first and open, the rest fold to a title and punchline',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    const {concepts,rejectedLessons}=example(taxi).creative as {concepts:{id:string;title:string;punchline:string;serviceConnection:string}[];rejectedLessons:{name:string}[]};
    const chosen=page.locator('.concept-card.chosen');
    assert.match(await chosen.innerText(),/The taxi[\s\S]*just had it cleaned/);
    assert.ok(await page.evaluate(()=>!!(document.querySelector('.concept-card.chosen')!.compareDocumentPosition(document.querySelector('.idea')!)&Node.DOCUMENT_POSITION_FOLLOWING)));
    assert.equal(await page.locator('.idea').count(),concepts.length-1);assert.equal(await page.locator('.idea[open]').count(),0);
    for(const x of concepts.slice(1)){const words=await page.innerText(row(x.id));assert.ok(words.includes(x.title)&&words.includes(x.punchline));assert.ok(!words.includes(x.serviceConnection));}
    const height=await page.evaluate(()=>document.documentElement.scrollHeight);
    assert.ok(height<(phone?3200:2000),`still ${height} pixels tall`);
    await fits(page);await picture(page,'ideas',width);

    await page.click(`${row('mirror')}>summary`);assert.ok(await isOpen(page,row('mirror')));
    await page.click(`${row('lost-property')}>summary`);
    assert.ok(await isOpen(page,row('lost-property')));assert.ok(!await isOpen(page,row('mirror')),'two ideas are open');
    await page.click(`${row('garden')}>summary`);assert.equal(await page.locator(`${row('garden')} [data-develop]`).count(),0,'a rejected idea can be chosen');
    await page.click(`${row('garden')}>summary`);assert.equal(await page.locator('.idea[open]').count(),0);

    await page.click('#takes>summary');assert.equal(await page.locator('#takes video:visible').count(),2);
    await page.click('#lessons>summary');
    for(const lesson of rejectedLessons)assert.ok((await page.innerText('#lessons')).includes(lesson.name));
    await page.context().close();
  });

  test('choosing another idea brings it to the top and asks why, where you can see it',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    await page.click(`${row('mirror')}>summary`);await page.click('[data-develop=mirror]');
    await page.waitForSelector('#ideaAnswer.saved');
    assert.match(await page.innerText('.concept-card.chosen h3'),/The mirror/);assert.ok(await onScreen(page,'#ideaAnswer'));
    assert.equal(await page.locator(row('taxi')).count(),1);
    assert.ok(await page.isVisible('.concept-card.chosen .need'),'the missing reason is not marked beside the reason');
    await page.fill('[id^=selectionReason]','It is quicker to understand');await page.click('#saveSelectionReason');
    await page.waitForFunction(()=>document.querySelector('#ideaAnswer')?.textContent?.includes('reason saved'));
    assert.ok(await onScreen(page,'#ideaAnswer'));assert.equal(await page.locator('.concept-card.chosen .need').count(),0);
    await page.reload();await at(page,taxi,'creative');assert.match(await page.innerText('.concept-card.chosen h3'),/The mirror/);
    await page.context().close();
  });

  test('saving a folded idea answers beside the button and leaves it open',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    await page.click(`${row('mirror')}>summary`);await page.click('#writing-mirror>summary');
    await page.fill('#title-mirror','The wing mirror');await page.click('[data-save-concept=mirror]');
    await page.waitForSelector('#saved-mirror.saved');
    assert.ok(await isOpen(page,row('mirror')));assert.ok(await isOpen(page,'#writing-mirror'));assert.ok(await onScreen(page,'#saved-mirror'));
    assert.match(await page.innerText(`${row('mirror')}>summary`),/The wing mirror/);
    await page.fill('#title-mirror','');await page.click('[data-save-concept=mirror]');
    await page.waitForFunction(()=>document.querySelector('#idea-mirror>summary b')?.textContent==='Untitled idea');
    await page.context().close();
  });

  test('an idea with unsaved words says so when it is folded',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    for(const id of ['mirror','lost-property']){await page.click(`${row(id)}>summary`);await page.click(`#writing-${id}>summary`);await page.fill(`#title-${id}`,'Changed '+id);}
    await page.reload();await at(page,taxi,'creative');
    assert.equal(await page.locator('.idea[open]').count(),1);
    const mark=(id:string)=>page.$eval(`${row(id)}>summary`,el=>getComputedStyle(el,'::after').content);
    const folded=await isOpen(page,row('mirror'))?'lost-property':'mirror';
    assert.match(await mark(folded),/Not saved yet/);assert.equal(await mark('blue-allegedly'),'none');
    assert.equal(await page.inputValue(`#title-${folded}`),'Changed '+folded);
    await page.context().close();
  });

  test('a save answers in view when another idea holds unsaved words',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    for(const id of ['lost-property','mirror']){await page.click(`${row(id)}>summary`);await page.click(`#writing-${id}>summary`);await page.fill(`#title-${id}`,'Changed '+id);}
    await page.click(`${row('lost-property')}>summary`);await page.click('[data-save-concept=lost-property]');
    await page.waitForSelector('#saved-lost-property.saved',{state:'attached'});
    assert.ok(await isOpen(page,row('lost-property')),'the saved idea was folded');assert.ok(await onScreen(page,'#saved-lost-property'));
    assert.equal(await page.inputValue('#title-mirror'),'Changed mirror');
    await page.context().close();
  });

  test('the film plan can be finished in two saves',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    const p=example(taxi);p.id='two-saves-x1';p.name='Two saves';p.creative.continuity='';p.creative.coverage=[];
    await load(page,p);
    await page.click('#film>summary');await page.fill('#coverage-process','Foam rinse');await page.fill('#coverage-result','Clean car');await page.click('#saveCoverage');
    await page.waitForSelector('#filmAnswer.saved');
    await page.fill('#creativeContinuity','Same blue car');await page.click('#saveCoverage');
    await page.waitForFunction(()=>!document.querySelector('#film>summary .tag'));
    await page.fill('#creativeContinuity','Same red car');await page.click('#saveCoverage');
    await page.waitForFunction(()=>(document.querySelector('#creativeContinuity') as HTMLTextAreaElement).defaultValue==='Same red car');
    const file=page.waitForEvent('download');await page.click('#exportPromptPack');
    const pack=readFileSync(await (await file).path(),'utf8');assert.ok(pack.includes('Same red car')&&!pack.includes('Same blue car'),'the directions name the old car');
    await page.context().close();
  });

  test('what is unfinished is marked beside its part and stops the export',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    assert.ok(await page.isEnabled('#exportPromptPack'));assert.equal(await page.locator('.need').count(),0);
    const p=example(taxi);p.id='unfinished-x1';p.name='Unfinished';p.creative.continuity='';p.creative.audienceRecognition='';p.creative.spokenClose.action='';p.creative.concepts[0].visualPayoff='';
    await load(page,p);
    assert.ok(await page.isDisabled('#exportPromptPack'));assert.match(await page.innerText('.export'),/to finish/);
    assert.match(await page.innerText('.concept-card.chosen .need'),/visible service payoff/);
    assert.match(await page.innerText('#brief>summary'),/1 to finish/);assert.ok(await isOpen(page,'#brief'));assert.match(await page.innerText('#film>summary'),/1 to finish/);assert.match(await page.innerText('#close>summary'),/2 to finish/);
    await page.click('#film>summary');assert.equal(await page.locator('#film .need:visible').count(),1);await picture(page,'unfinished',width);
    await page.fill('#audienceRecognition','A first dirty drive');await page.click('#saveBrief');await page.waitForSelector('#briefReason.saved');assert.ok(await onScreen(page,'#briefReason'));assert.equal(await page.locator('#brief .need').count(),0);
    await page.fill('#creativeContinuity','Same blue car');await page.click('#saveCoverage');
    await page.waitForSelector('#filmAnswer.saved');assert.ok(await onScreen(page,'#filmAnswer'));assert.equal(await page.locator('#film .need').count(),0);
    await page.click('#close>summary');await page.fill('#closeAction','Book a detail');await page.click('#saveCreativeClose');
    await page.waitForSelector('#closeAnswer.saved');assert.equal(await page.locator('#close .need').count(),0);
    await page.click('#writing-taxi>summary');await page.fill('#visualPayoff-taxi','A clean car');await page.click('[data-save-concept=taxi]');
    await page.waitForSelector('#saved-taxi.saved');assert.equal(await page.locator('.need').count(),0);
    const file=page.waitForEvent('download');await page.click('#exportPromptPack');assert.match((await file).suggestedFilename(),/filming-directions/);
    await page.context().close();
  });

  test('a new business goes from its brief to filming directions without a file',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    const fill=async(words:Record<string,string>)=>{for(const [id,text] of Object.entries(words))await page.fill('#'+id,text);};
    await page.click('#newProject');await fill({newName:'Signal Yard',newProduct:'Business mobiles'});await page.click('#newForm .primary');
    await page.waitForSelector(row('idea-5'),{state:'attached'});
    assert.equal(await page.locator('.idea').count(),5);assert.equal(await page.locator('.idea[open]').count(),0);assert.ok(await isOpen(page,'#brief'));
    assert.equal(await page.inputValue('#briefAudience'),'');assert.equal(await page.inputValue('#serviceTruth'),'Business mobiles');
    assert.deepEqual(await faults(page),[]);await fits(page);await picture(page,'new-business',width);

    await fill({briefAudience:'Office managers with ten phones','briefSource-0':'signalyard.example'});await page.click('#saveBrief');
    await page.waitForSelector('#briefReason:not(.saved)');assert.match(await page.innerText('#briefReason'),/https:\/\//);assert.ok(await onScreen(page,'#briefReason'));
    await page.fill('#briefSource-0','');await page.click('#saveBrief');await page.waitForSelector('#briefReason.saved');
    assert.ok(!(await page.innerText('#brief .need')).includes('audience'));
    await fill({briefProblem:'Nobody knows who has which phone',audienceRecognition:'A drawer of old phones nobody will own up to',briefPromise:'One bill for every business phone',briefAction:'Ask for a quote',brandHeadline:'One bill. Every phone.',brandCta:'Ask for a quote',brandDestination:'signalyard.example','briefClaim-0':'Signal Yard puts every phone on one bill.','briefSource-0':'https://signalyard.example/billing'});
    await page.click('#saveBrief');await page.waitForFunction(()=>!document.querySelector('#brief>summary .tag'));
    assert.ok(await onScreen(page,'#briefReason'));await picture(page,'brief-saved',width);
    assert.ok(await isOpen(page,row('idea-1')),'the first idea is not offered after the brief');

    await page.click('[data-develop=idea-1]');await page.waitForSelector('#ideaAnswer.saved');
    if(!await page.isVisible('#title-idea-1'))await page.click('#writing-idea-1>summary');
    await fill({'title-idea-1':'The drawer','firstFrame-idea-1':'A desk drawer that will not shut','premise-idea-1':'Two colleagues find forty phones','punchline-idea-1':'That one is still ringing.','serviceConnection-idea-1':'Nobody is keeping track','visualPayoff-idea-1':'One tidy bill','risk-idea-1':'The drawer looks staged','dialogue-idea-1':'Ann: Whose are these?\nBob: That one is still ringing.'});
    await page.click('[data-save-concept=idea-1]');await page.waitForSelector('#saved-idea-1.saved');
    await page.fill('#selectionReason-idea-1','Every office has the drawer');await page.click('#saveSelectionReason');await page.waitForFunction(()=>document.querySelector('#ideaAnswer')?.textContent?.includes('reason saved'));
    await page.click('#film>summary');await fill({creativeContinuity:'The same grey desk','coverage-process':'Phones sorted and labelled','coverage-result':'One page on a clear desk'});await page.click('#saveCoverage');await page.waitForSelector('#filmAnswer.saved');
    await page.click('#close>summary');await page.fill('#closeAction','Ask for a quote');await page.click('#saveCreativeClose');await page.waitForSelector('#closeAnswer.saved');
    const marks=await page.locator('.need').allTextContents();assert.equal(marks.length,1);assert.match(marks[0]!,/^Estimated timing/);await page.reload();await page.waitForSelector('#exportPromptPack:enabled');assert.ok(!await isOpen(page,'#brief'));await picture(page,'ready',width);
    const file=page.waitForEvent('download');await page.click('#exportPromptPack');
    const text=readFileSync(await (await file).path(),'utf8'),pack=JSON.parse(text);
    assert.equal(pack.business,'Signal Yard');assert.equal(pack.assembly.cta,'Ask for a quote');assert.equal(pack.assembly.destination,'signalyard.example');assert.match(pack.scene,/That one is still ringing/);
    assert.equal(pack.coverage.length,2);assert.doesNotMatch(text,/\[[A-Z]/,'an unwritten prompt is in the directions');
    await page.click('#directions>summary');await page.locator('#directions').scrollIntoViewIfNeeded();await picture(page,'directions',width);
    await go(page,await page.inputValue('#projectSelect'),'voice');
    const direction=await page.inputValue('#voiceDirection'),previews=(await page.locator('.voice-card').allInnerTexts()).join('\n');
    await page.locator('#voiceDirection').scrollIntoViewIfNeeded();await picture(page,'voice',width);await fits(page);
    assert.equal(await page.locator('.voice-card.selected').count(),0);
    for(const words of [text,direction,previews])assert.deepEqual(words.match(/\b(cars?|water|reflections|clean\w*|Defined Detail)\b/gi)??[],[],'another business is in the directions or voice notes');
    await page.click('[data-voice=adam]');await page.waitForSelector('.voice-card.selected');assert.equal(await page.inputValue('#voiceDirection'),direction);
    await go(page,await page.inputValue('#projectSelect'),'creative');const again=page.waitForEvent('download');await page.click('#exportPromptPack');
    assert.match(JSON.parse(readFileSync(await (await again).path(),'utf8')).voice.referenceName,/Adam/);
    await page.context().close();
  });

  test('a draft saved or exported with another business in its voice notes opens put right',async()=>{
    const old=(id:string)=>{const p=example('defined-detail');p.id=id;p.name=p.brief.business='Signal Yard';for(const a of p.voice.auditions)a.selected=false;return p;};
    const page=await open(width);await page.evaluate(p=>localStorage.setItem('videobase.projects.v1',JSON.stringify([p])),old('signal-yard'));
    await page.reload();await pick(page,'signal-yard','creative');
    const notes=async()=>[await page.inputValue('#voiceDirection'),...await page.locator('.voice-card').allInnerTexts()].join();
    await go(page,'signal-yard','voice');assert.doesNotMatch(await notes(),/Defined Detail/);
    await go(page,'signal-yard','creative');await load(page,old('signal-two'));
    await go(page,'signal-two','voice');assert.doesNotMatch(await notes(),/Defined Detail/);
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('videobase.projects.v2')!).filter((p:{id:string})=>p.id.startsWith('signal')).map((p:{voice:{voiceId:string}})=>p.voice.voiceId));
    assert.deepEqual(saved,['','']);
    await page.context().close();
  });

  test('changing the tone keeps both sources, and the brief has left The reference',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    const p=example(taxi);p.id='two-sources-x1';p.name='Two sources';p.brief.proof.push({claim:'Open six days a week.',source:'https://example.com/hours'});
    await load(page,p);assert.ok(!await isOpen(page,'#brief'));
    const stored=()=>page.evaluate(()=>(JSON.parse(localStorage.getItem('videobase.projects.v2')!) as {id:string;brief:{tone:string;proof:unknown}}[]).find(x=>x.id==='two-sources-x1')!.brief);
    await page.click('#brief>summary');await picture(page,'two-sources',width);await page.fill('#briefTone','Warmer');
    await page.reload();await at(page,p.id,'creative');assert.equal(await page.inputValue('#briefTone'),'Warmer','unsaved words were lost');assert.ok(await isOpen(page,'#brief'));
    await page.click('#saveBrief');await page.waitForSelector('#briefReason.saved');
    assert.equal((await stored()).tone,'Warmer');assert.deepEqual((await stored()).proof,p.brief.proof);
    await page.fill('#briefClaim-1','');await page.click('#saveBrief');await page.waitForSelector('#briefReason:not(.saved)');assert.deepEqual((await stored()).proof,p.brief.proof);
    await page.fill('#briefSource-1','');await page.click('#saveBrief');await page.waitForSelector('#briefReason.saved');assert.deepEqual((await stored()).proof,p.brief.proof.slice(0,1));
    await go(page,p.id,'reference');assert.equal(await page.locator('main textarea').count(),0);await picture(page,'reference',width);
    await page.goBack();await at(page,p.id,'creative');
    page.on('dialog',d=>void d.accept());await page.click('#brief>summary');await page.fill('#briefTone','Colder');await page.click('#brief .not-saved button');assert.equal(await page.inputValue('#briefTone'),'Warmer');
    const old=example('defined-detail');old.id='no-ideas-x1';await load(page,old);
    await page.click('#brief>summary');assert.equal(await page.locator('#serviceTruth').count(),0);await page.fill('#briefTone','Calm');await page.click('#saveBrief');await page.waitForSelector('#briefReason.saved');
    await page.click('#startCreative');await page.waitForSelector(row('idea-5'),{state:'attached'});
    await page.context().close();
  });

  test('replacing an advert with a file does not put an unsaved claim beside the source in the file',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    const p=example(taxi);p.id='replaced-x1';p.name='Replaced';await load(page,p);
    await page.click('#brief>summary');await page.fill('#briefClaim-0','Typed over');
    p.brief.proof=[{claim:'From the file.',source:'https://example.com/file'}];await load(page,p);await page.click('#importReplace');
    await page.waitForFunction(()=>(document.querySelector('#briefSource-0') as HTMLInputElement).value==='https://example.com/file');
    assert.equal(await page.inputValue('#briefClaim-0'),'From the file.');
    await page.context().close();
  });

  test('every step can be read and pressed',async()=>{
    const page=await open(width,'',{hasTouch:phone});await at(page,taxi,'creative');
    for(const step of steps){
      if(step!=='creative')await go(page,taxi,step);
      const folds=page.locator('main details');
      assert.deepEqual(await faults(page),[],step);
      for(let i=0;i<await folds.count();i++){
        await folds.nth(i).evaluate(el=>{for(let d:Element|null|undefined=el;d;d=d.parentElement?.closest('details'))(d as HTMLDetailsElement).open=true;});
        assert.deepEqual(await faults(page),[],`${step}, fold ${i+1}`);
      }
      await fits(page);
    }
    await page.click('#newProject');assert.deepEqual(await faults(page),[],'new business');
    await page.context().close();
  });
});});
