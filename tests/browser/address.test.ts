import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer,type ViteDevServer} from 'vite';
import {chromium,type Browser,type Page} from 'playwright-core';

const taxi='defined-detail-taxi',steps=['creative','reference','voice','edit','review'];
const example=(name:string)=>JSON.parse(readFileSync(new URL(`../../examples/${name}.json`,import.meta.url),'utf8'));
const other=example('defined-detail-colour').id as string;
const shots=process.env['SCREENSHOTS'];
let server:ViteDevServer,browser:Browser,url:string;

before(async()=>{
  server=await createServer({logLevel:'error',server:{port:0,host:'127.0.0.1',watch:null}});
  await server.listen();url=server.resolvedUrls!.local[0]!;
  browser=await chromium.launch(process.env['CHROME_PATH']?{executablePath:process.env['CHROME_PATH']}:{channel:'chrome'});
  // The first load compiles the page, so do it once before the tests share the server.
  await (await open(1440)).context().close();
});
after(async()=>{await browser?.close();await server?.close();});

async function open(width:number,hash=''):Promise<Page>{
  const context=await browser.newContext({viewport:{width,height:width>800?900:844}});
  context.setDefaultTimeout(15000);
  await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  const page=await context.newPage();
  await page.goto(url+hash);await page.waitForSelector('main');
  return page;
}
const at=(page:Page,project:string,step:string)=>page.waitForFunction(([p,s])=>location.hash===`#${p}/${s}`&&document.querySelector('nav .active')?.getAttribute('data-tab')===s&&(document.querySelector('#projectSelect') as HTMLSelectElement).value===p,[project,step] as const);
const go=async(page:Page,project:string,step:string)=>{await page.click(`[data-tab=${step}]`);await at(page,project,step);};
const pick=async(page:Page,project:string,step:string)=>{await page.selectOption('#projectSelect',project);await at(page,project,step);};
const picture=async(page:Page,name:string,width:number)=>{if(shots)await page.screenshot({path:`${shots}-${name}-${width}.png`});};
const fits=async(page:Page)=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'the page scrolls sideways');
const title='#title-taxi';
// Plain text, because the test compiler adds a helper that the page does not have.
const refuseSaves=(page:Page)=>page.evaluate(`{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage)throw new DOMException('full','QuotaExceededError');set.call(this,k,v);};window.unblock=()=>{Storage.prototype.setItem=set;};}`);

describe('addresses and unsaved words',{concurrency:2},()=>{for(const width of [1440,390])describe(`${width} wide`,{concurrency:3},()=>{
  test('every step has an address that refresh and a copied link keep',async()=>{
    const page=await open(width);await at(page,taxi,'creative');
    for(const step of steps){
      await go(page,taxi,step);
      await page.reload();await at(page,taxi,step);
    }
    await pick(page,other,'review');
    const copied=await open(width,new URL(page.url()).hash);
    await at(copied,other,'review');await fits(copied);
    await copied.context().close();await page.context().close();
  });

  test('Back and Forward follow steps and projects, then Back leaves',async()=>{
    const page=await open(width);await at(page,taxi,'creative');
    await go(page,taxi,'voice');await go(page,taxi,'voice');await pick(page,other,'voice');await go(page,other,'review');
    await page.goBack();await at(page,other,'voice');
    await page.goBack();await at(page,taxi,'voice');
    await page.goBack();await at(page,taxi,'creative');
    await page.goForward();await at(page,taxi,'voice');
    await page.goForward();await at(page,other,'voice');
    await page.goForward();await at(page,other,'review');
    await page.click('.wordmark');await at(page,other,'creative');
    await page.goBack();await at(page,other,'review');
    await page.evaluate(()=>{for(let i=0;i<3;i++)history.back();});
    await at(page,taxi,'creative');
    await page.goBack();assert.equal(page.url(),'about:blank');
    await page.context().close();
  });

  test('an address without a real step opens the ideas',async()=>{
    const page=await open(width,`#${other}/nonsense`);await at(page,other,'creative');
    await page.context().close();
  });

  test('a draft from another device is explained and opens once imported',async()=>{
    const page=await open(width,'#harbour-bakery-x1/review');
    const main=page.locator('main');
    assert.match(await main.innerText(),/not in this browser/);assert.match(await main.innerText(),/harbour-bakery-x1/);
    assert.equal(await page.locator('h1').innerText(),'Draft not found');
    assert.equal(await page.locator('#exportTop').count(),0);
    assert.equal(await page.inputValue('#projectSelect'),'');
    await fits(page);await picture(page,'unknown-project',width);
    await page.reload();await page.waitForSelector('#importMissing');
    await page.click(`main a[href="#${other}/review"]`);await at(page,other,'review');
    await page.goBack();await page.waitForSelector('#importMissing');
    const chooser=page.waitForEvent('filechooser');await page.click('#importMissing');
    await (await chooser).setFiles({name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...example('defined-detail-taxi'),id:'harbour-bakery-x1',name:'Harbour Bakery'}))});
    await at(page,'harbour-bakery-x1','review');assert.equal(await page.locator('h1').innerText(),'Harbour Bakery');
    await page.reload();await at(page,'harbour-bakery-x1','review');
    await page.context().close();
  });

  test('a link to a draft made in another tab opens in a tab that was already open',async()=>{
    const first=await open(width);const second=await first.context().newPage();
    await second.goto(url);await second.click('#newProject');
    await second.fill('#newName','Harbour Bakery');await second.fill('#newProduct','Wedding cakes');await second.click('#newForm .primary');
    await second.waitForFunction(()=>location.hash.startsWith('#harbour-bakery-'));
    const hash=new URL(second.url()).hash;
    await first.evaluate(h=>{location.hash=h;},hash);
    await first.waitForFunction(()=>document.querySelector('h1')?.textContent==='Harbour Bakery');
    await first.context().close();
  });

  test('unsaved words survive a step change and refresh, and stay with their project',async()=>{
    const page=await open(width);await at(page,taxi,'creative');
    const saved=await page.inputValue(title);
    await page.click(`.concept-card:has(${title}) summary`);
    await page.fill(title,'The very late taxi');
    const note=page.locator(`.concept-editor:has(${title}) .not-saved`);
    assert.match(await note.innerText(),/^Not saved yet/);
    await go(page,taxi,'voice');await page.goBack();await at(page,taxi,'creative');
    assert.equal(await page.inputValue(title),'The very late taxi');assert.ok(await page.isVisible(title));assert.ok(await note.isVisible());
    await note.scrollIntoViewIfNeeded();await fits(page);await picture(page,'not-saved-yet',width);
    await page.reload();await at(page,taxi,'creative');assert.equal(await page.inputValue(title),'The very late taxi');

    // Saving a different form on the same page keeps it.
    await page.fill('[id^=selectionReason]','A clear reason');await page.click('#saveSelectionReason');
    await page.waitForFunction(()=>document.querySelector('#messages')?.textContent?.includes('reason saved'));
    assert.equal(await page.inputValue(title),'The very late taxi');

    await page.dispatchEvent(`.concept-editor:has(${title}) [data-save-concept]`,'click');
    await page.waitForFunction(()=>document.querySelector('#messages')?.textContent?.includes('Concept saved'));
    assert.equal(await page.inputValue(title),'The very late taxi');assert.ok(await note.isHidden());

    await page.click(`.concept-card:has(${title}) summary`);await page.fill(title,'Changed again');
    page.once('dialog',d=>void d.dismiss());await note.getByRole('button').click();assert.equal(await page.inputValue(title),'Changed again');
    page.once('dialog',d=>void d.accept());await note.getByRole('button').click();
    assert.equal(await page.inputValue(title),'The very late taxi');assert.ok(await note.isHidden());
    await page.reload();await at(page,taxi,'creative');assert.equal(await page.inputValue(title),'The very late taxi');
    assert.notEqual(saved,'The very late taxi');
    await page.context().close();
  });

  test('a save the browser refuses keeps the words through a refresh, until a retry works',async()=>{
    const page=await open(width,`#${taxi}/voice`);await at(page,taxi,'voice');
    page.on('dialog',d=>void d.accept());
    const words='Slow and warm ';
    await refuseSaves(page);await page.fill('#voiceDirection',words);await page.click('#saveVoice');await page.waitForSelector('#retrySave');
    await page.reload();await at(page,taxi,'voice');
    assert.equal(await page.inputValue('#voiceDirection'),words);assert.ok(await page.isVisible('.not-saved'));
    await refuseSaves(page);await page.click('#saveVoice');await page.waitForSelector('#retrySave');
    await page.evaluate('unblock()');await page.click('#retrySave');
    await page.waitForSelector('#retrySave',{state:'detached'});await page.reload();await at(page,taxi,'voice');
    assert.equal(await page.inputValue('#voiceDirection'),words);assert.ok(await page.isHidden('.not-saved'));
    await page.context().close();
  });

  test('a refused save keeps its words through a refresh when another field is typed in',async()=>{
    const page=await open(width,`#${taxi}/voice`);await at(page,taxi,'voice');
    page.on('dialog',d=>void d.accept());
    await refuseSaves(page);
    await page.fill('#voiceDirection','Slow and warm ');await page.click('#saveVoice');await page.waitForSelector('#retrySave');
    await page.locator('#closingDelivery').pressSequentially('x');
    await page.reload();await at(page,taxi,'voice');
    assert.equal(await page.inputValue('#voiceDirection'),'Slow and warm ');
    await page.context().close();
  });

  test('a refused review clears the form, comes back after a refresh and is recorded once',async()=>{
    const page=await open(width,`#${taxi}/review`);await at(page,taxi,'review');
    page.on('dialog',d=>void d.accept());
    await refuseSaves(page);
    await page.fill('#reviewer','Sam');await page.fill('#reviewNote','The close is too short');
    await page.click('#reviewForm .primary');await page.waitForSelector('#retrySave');
    await page.waitForFunction(()=>document.querySelector('#reviewReason')?.textContent?.includes('could not save'));
    assert.equal(await page.inputValue('#reviewNote'),'');assert.equal(await page.locator('.history article').count(),1);
    await page.reload();await at(page,taxi,'review');
    assert.equal(await page.locator('.history article').count(),0);
    assert.equal(await page.inputValue('#reviewNote'),'The close is too short');assert.ok(await page.isVisible('.not-saved'));
    await page.click('#reviewForm .primary');await page.waitForSelector('#reviewReason.saved');
    await page.reload();await at(page,taxi,'review');
    assert.equal(await page.locator('.history article').count(),1);
    assert.equal(await page.inputValue('#reviewNote'),'');assert.ok(await page.isHidden('.not-saved'));
    await page.context().close();
  });

  test('a story typed for one idea does not appear under another',async()=>{
    const page=await open(width,`#${taxi}/edit`);await at(page,taxi,'edit');
    const premise='[id^=scriptPremise]';
    await page.click('.brief-editor summary');await page.fill(premise,'Only true of the taxi');
    await go(page,taxi,'creative');
    await page.locator('[data-develop]:not([disabled]):text("Develop this idea")').first().click();
    await page.waitForFunction(()=>document.querySelector('#messages')?.textContent?.includes('Concept selected'));
    await go(page,taxi,'edit');
    assert.notEqual(await page.inputValue(premise),'Only true of the taxi');
    await page.click('.brief-editor summary');await page.fill(premise,'The other story');await page.click('#saveStory');
    await page.waitForSelector('#storyReason.saved');await page.reload();await at(page,taxi,'edit');
    assert.equal(await page.inputValue(premise),'The other story');
    await page.context().close();
  });

  test('a link with one very long name still fits the page',async()=>{
    const page=await open(width,'#'+'a'.repeat(300)+'/review');
    await fits(page);await page.context().close();
  });

  test('a reason typed for one idea does not become the reason for another',async()=>{
    const page=await open(width);await at(page,taxi,'creative');
    const reason='[id^=selectionReason]';
    await page.fill(reason,'Only true of the taxi');
    await page.locator('[data-develop]:not([disabled]):text("Develop this idea")').first().click();
    await page.waitForFunction(()=>document.querySelector('#messages')?.textContent?.includes('Concept selected'));
    assert.equal(await page.inputValue(reason),'');
    await page.click('[data-develop=taxi]');
    await page.waitForFunction(()=>document.querySelector('.concept-card.chosen [data-develop=taxi]'));
    assert.equal(await page.inputValue(reason),'Only true of the taxi');
    await page.context().close();
  });

  test('every form keeps its words for its own project only',async()=>{
    const page=await open(width);await at(page,taxi,'creative');
    const read=()=>page.$$eval('main [data-form] :is(textarea,input,select)',all=>all.map(x=>[x.id,(x as HTMLInputElement).value] as const));
    const type=()=>page.$$eval('main [data-form] :is(textarea,input)',all=>{for(const x of all as HTMLInputElement[]){x.value=x.type==='number'?'7':x.type==='url'?'https://example.com/typed':'Typed '+x.id;x.dispatchEvent(new Event('input',{bubbles:true}));}});
    for(const step of steps){
      await pick(page,other,await page.evaluate(()=>location.hash.split('/')[1]!));await go(page,other,step);
      const untouched=await read();
      await pick(page,taxi,step);await type();const typed=await read();
      assert.ok(typed.length>0);
      // Type and leave in the same instant, while the next page is still being prepared.
      await page.evaluate(([p])=>{const s=document.querySelector('#projectSelect') as HTMLSelectElement;s.value=p!;s.dispatchEvent(new Event('change'));const f=document.querySelector('main [data-form] textarea') as HTMLTextAreaElement;f.value+=' late';f.dispatchEvent(new Event('input',{bubbles:true}));},[other]);
      await at(page,other,step);assert.deepEqual(await read(),untouched,`${step} leaked into another project`);
      assert.equal(await page.locator('.not-saved:visible').count(),0);
      await pick(page,taxi,step);await page.reload();await at(page,taxi,step);
      const back=await read(),late=typed.findIndex(([id])=>back.find(([b])=>b===id)?.[1].endsWith(' late'));
      assert.ok(late>=0,`${step} lost the last words typed`);
      assert.deepEqual(back.map(([id,v])=>[id,v.replace(/ late$/,'')]),typed.map(([id,v])=>[id,v]),`${step} lost words`);
    }
    assert.equal(await page.evaluate(()=>localStorage.getItem('videobase.projects.v1')),null);
    await page.context().close();
  });
});});
