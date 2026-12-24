import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import type {Page} from 'playwright-core';
import {at,example,fits,open,other,picture,steps,taxi} from './setup.ts';

const controls=[...steps.map(s=>`[data-tab=${s}]`),'#projectSelect','#newProject','#importProject'];
const names={worded:'Harbour Bakery / wedding cakes for the whole of the north east coast / second cut',unbroken:'W'.repeat(80)};
const file=(kind:keyof typeof names,brief={})=>{const project=example(taxi);return {name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...project,brief:{...project.brief,...brief},id:`long-name-${kind}`,name:names[kind]}))};};

// Everything in the top area is on screen without scrolling, uncovered, uncut and big enough to press.
async function reachable(page:Page,width:number):Promise<void>{
  for(const control of controls){
    const seen=await page.$eval(control,el=>{
      const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,hit:el===hit||el.contains(hit),cut:el.tagName==='BUTTON'&&el.scrollWidth>el.clientWidth};
    });
    const where=`${control} ${JSON.stringify(seen)}`;
    assert.ok(seen.height>=(width<=850?44:24),`too small to press: ${where}`);
    assert.ok(seen.left>=0&&seen.right<=width&&seen.top>=0&&seen.bottom<=page.viewportSize()!.height,`off the screen: ${where}`);
    assert.ok(seen.hit,`covered: ${where}`);assert.ok(!seen.cut,`words cut: ${where}`);
  }
  await fits(page);
}

describe('top area',{concurrency:3},()=>{
  test('a wide but short screen, such as a large phone on its side, scrolls to every control',async()=>{
    const page=await open(932,`#${taxi}/review`,{hasTouch:true,viewport:{width:932,height:430}});await at(page,taxi,'review');
    for(const control of controls){
      await page.locator(control).scrollIntoViewIfNeeded();
      assert.ok(await page.$eval(control,el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),`${control} cannot be reached`);
    }
    await picture(page,'short',932);
    await page.context().close();
  });

  for(const width of [320,390,600,601,700,701,800,850,1000,1440])describe(`${width} wide`,()=>{
  test('every step, the project list and both actions are in reach by touch',async()=>{
    const page=await open(width,`#${taxi}/review`,{hasTouch:true});await at(page,taxi,'review');
    await picture(page,'top-area',width);
    await reachable(page,width);
    for(const step of steps){await page.tap(`[data-tab=${step}]`);await at(page,taxi,step);await reachable(page,width);}
    await page.tap('#projectSelect');assert.equal(await page.evaluate(()=>document.activeElement?.id),'projectSelect');await page.keyboard.press('Escape');
    await page.selectOption('#projectSelect',other);await at(page,other,'review');
    await page.tap('#newProject');assert.ok(await page.isVisible('#newDialog'));await fits(page);
    await page.tap('#cancelNew');assert.ok(await page.isHidden('#newDialog'));
    const load=async(kind:keyof typeof names,brief={})=>{const chooser=page.waitForEvent('filechooser');await page.tap('#importProject');await (await chooser).setFiles(file(kind,brief));};
    for(const kind of ['worded','unbroken'] as const){
      await load(kind);await page.waitForFunction(n=>document.querySelector('h1')?.textContent===n,names[kind]);
      await reachable(page,width);await picture(page,`long-name-${kind}`,width);
    }
    await load('unbroken',{product:'Changed'});await page.waitForSelector('#importDialog[open]');await fits(page);
    await page.tap('#importCancel');await page.tap('#newProject');await page.fill('#newName',names.unbroken);await page.fill('#newProduct','M'.repeat(100));
    await page.tap('#newForm [type=submit]');await page.waitForFunction(()=>location.hash.endsWith('/creative'));await reachable(page,width);
    await page.context().close();
  });

  test('the keyboard reaches them in order and works each one',async()=>{
    const page=await open(width);await at(page,taxi,'creative');
    // Listen early: a key press is too quick for a listener added beside it.
    const chooser=page.waitForEvent('filechooser');
    await page.focus('.wordmark');
    for(const control of controls){
      await page.keyboard.press('Tab');
      assert.ok(await page.$eval(control,el=>el===document.activeElement),`Tab did not reach ${control}`);
      assert.notEqual(await page.$eval(control,el=>getComputedStyle(el).outlineStyle),'none');
    }
    await picture(page,'keyboard',width);
    await page.keyboard.press('Enter');await chooser;
    await page.focus('#newProject');await page.keyboard.press('Enter');assert.ok(await page.isVisible('#newDialog'));
    await page.keyboard.press('Escape');assert.ok(await page.isHidden('#newDialog'));
    await page.focus('[data-tab=review]');await page.keyboard.press('Enter');await at(page,taxi,'review');
    await page.focus('#projectSelect');const before=await page.inputValue('#projectSelect');
    await page.keyboard.press('ArrowDown');await page.waitForFunction(b=>(document.querySelector('#projectSelect') as HTMLSelectElement).value!==b,before);
    await page.context().close();
  });
  });
});
