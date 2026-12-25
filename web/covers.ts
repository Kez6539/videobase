import {films} from './films.ts';
import {approvalRefusal} from './refusals.ts';
import {reviewStatus,stages,type Project,type Stage} from '../src/project.ts';

const e=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const part=(label:string,text:string|undefined)=>text?.trim()?`<h4>${label}</h4><p>${e(text)}</p>`:'';

// Ready means there is something to judge, and nothing but watching or listening stands in the way of an approval.
async function isReady(p:Project,stage:Stage):Promise<boolean>{
  if(stage==='script')return !!(p.script.lines.length||p.script.displayCopy?.length||p.script.closingCopy.trim());
  return !await approvalRefusal(p,stage,()=>Infinity,()=>true);
}
// The first stage waiting for a decision. With none waiting, the last one there is something to look at.
export async function openingStage(p:Project):Promise<Stage>{
  // A rejected advert is only kept for its films.
  if(p.status==='rejected'&&films(p,'final','').length)return 'final';
  let last:Stage='brief';
  for(const stage of stages){
    if(!await isReady(p,stage))continue;
    if(['pending','stale'].includes(await reviewStatus(p,stage)))return stage;
    last=stage;
  }
  return last;
}
export function briefWords(p:Project):string{
  const {brief,brand,creative}=p,idea=creative?.concepts.find(c=>c.id===creative.selectedId);
  return part('Audience',brief.audience)+part('Specific problem',brief.problem)+part('The situation the audience recognises',creative?.audienceRecognition)+part('The service, shown truthfully',creative?.serviceTruth)+part('Supported service promise',brief.promise)+part('One action for the viewer',brief.action)+part('Tone',brief.tone)+
    (brief.proof.length?`<h4>Claims and their sources</h4>${brief.proof.map(c=>`<p>${e(c.claim)} <a href="${e(c.source)}" target="_blank" rel="noopener">Source ↗</a></p>`).join('')}`:'')+
    part('Closing card',[brand.headline,brand.cta,brand.destination].filter(Boolean).join(' / '))+
    (idea?part('Selected idea',[idea.title,idea.punchline].filter(Boolean).join(': '))+part('Why this idea',creative!.selectionReason):'')+
    (creative?.coverage??[]).map(c=>part(c.role==='process'?'Service in progress':'Visible finished result',c.description)).join('');
}
export function spokenLines(p:Project):string{
  return (p.script.format==='caption-led'?(p.script.displayCopy??[]).map(c=>`<div class="script-line"><span>Display / ${c.start.toFixed(2)} to ${c.end.toFixed(2)}s</span><blockquote>${e(c.text)}</blockquote></div>`).join(''):'')+
    p.script.lines.map(l=>`<div class="script-line"><span>${e(l.speaker)} / ${l.start.toFixed(2)}–${l.end.toFixed(2)}s${l.estimated?' / Estimated, check against the take':''}</span><blockquote>${e(l.text)}</blockquote><p>${e(l.performance)}</p></div>`).join('');
}
export function scriptWords(p:Project):string{
  return (spokenLines(p)||'<p class="pending-note">No character lines yet.</p>')+(p.script.closingCopy.trim()?part('The closing words',p.script.closingCopy):'<p class="pending-note">The closing words are not written yet.</p>')+part('Delivery direction',p.script.closingDelivery);
}
export function spendWords(p:Project):string{
  const g=p.generation;
  return g?part('What would be generated',g.arguments.promptText)+part('Quoted price',`${g.quote.credits} credits, checked ${new Date(g.quote.checkedAt).toLocaleString('en-GB',{dateStyle:'long',timeStyle:'short'})}`):'<p class="pending-note">There is no priced generation request to look at.</p>';
}
