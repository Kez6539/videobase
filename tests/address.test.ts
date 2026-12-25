import test from 'node:test';
import assert from 'node:assert/strict';
import {address,readAddress} from '../web/address.ts';
import {holdWords} from '../web/held.ts';

test('an address names a project and a step, and an unknown step opens the first one',()=>{
  assert.deepEqual(readAddress(address('taxi-1','review')),{project:'taxi-1',step:'review'});
  assert.deepEqual(readAddress(address('taxi-1','review','voice')),{project:'taxi-1',step:'review',stage:'voice'});
  for(const hash of ['#taxi-1/review/nonsense','#taxi-1/edit/voice'])assert.equal(readAddress(hash).stage,undefined);
  assert.deepEqual(readAddress(''),{project:'',step:'creative'});
  assert.deepEqual(readAddress('#taxi-1'),{project:'taxi-1',step:'creative'});
  assert.deepEqual(readAddress('#taxi-1/nonsense'),{project:'taxi-1',step:'creative'});
});

function tab(start?:string){let text=start??null;return {getItem:()=>text,setItem:(_:string,v:string)=>{text=v;}};}

test('held words come back in the same tab, for their own project only, until cleared',()=>{
  const store=tab();holdWords(store).set('a','title','Late taxi');
  const again=holdWords(store);
  assert.equal(again.get('a','title'),'Late taxi');assert.equal(again.get('b','title'),undefined);
  again.set('a','title',undefined);assert.equal(holdWords(store).get('a','title'),undefined);
});

test('a browser that will not store words still holds them and says they are at risk',()=>{
  const held=holdWords({getItem:()=>{throw new Error('blocked');},setItem:()=>{throw new Error('blocked');}});
  assert.equal(held.atRisk(),false);held.set('a','title','Late taxi');
  assert.equal(held.get('a','title'),'Late taxi');assert.equal(held.atRisk(),true);
  held.set('a','title',undefined);assert.equal(held.atRisk(),false);
  assert.equal(holdWords(tab('not json')).get('a','title'),undefined);
});
