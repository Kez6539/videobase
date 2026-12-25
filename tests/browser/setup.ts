import {after,before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer,type ViteDevServer} from 'vite';
import {chromium,type Browser,type BrowserContextOptions,type Page} from 'playwright-core';

export const taxi='defined-detail-taxi',steps=['creative','reference','voice','edit','review'];
export const example=(name:string)=>JSON.parse(readFileSync(new URL(`../../examples/${name}.json`,import.meta.url),'utf8'));
export const other=example('defined-detail-colour').id as string;
const shots=process.env['SCREENSHOTS'];
let server:ViteDevServer,browser:Browser;
export let url:string;

before(async()=>{
  server=await createServer({logLevel:'error',server:{port:0,host:'127.0.0.1',watch:null}});
  await server.listen();url=server.resolvedUrls!.local[0]!;
  browser=await chromium.launch(process.env['CHROME_PATH']?{executablePath:process.env['CHROME_PATH']}:{channel:'chrome'});
  // The first load compiles the page, so do it once before the tests share the server.
  await (await open(1440)).context().close();
});
after(async()=>{await browser?.close();await server?.close();});

export async function open(width:number,hash='',options:BrowserContextOptions={}):Promise<Page>{
  const context=await browser.newContext({viewport:{width,height:width>800?900:844},...options});
  context.setDefaultTimeout(60000);
  await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  const page=await context.newPage();
  await page.goto(url+hash);await page.waitForSelector('main');
  return page;
}
export const at=(page:Page,project:string,step:string)=>page.waitForFunction(([p,s])=>(location.hash===`#${p}/${s}`||s==='review'&&location.hash.startsWith(`#${p}/review/`))&&document.querySelector('nav .active')?.getAttribute('data-tab')===s&&(document.querySelector('#projectSelect') as HTMLSelectElement).value===p,[project,step] as const);
export const go=async(page:Page,project:string,step:string)=>{await page.click(`[data-tab=${step}]`);await at(page,project,step);};
export const pick=async(page:Page,project:string,step:string)=>{await page.selectOption('#projectSelect',project);await at(page,project,step);};
export const picture=async(page:Page,name:string,width:number)=>{if(shots)await page.screenshot({path:`${shots}-${name}-${width}.png`});};
export const fits=async(page:Page)=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'the page scrolls sideways');
