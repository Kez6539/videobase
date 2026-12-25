export type PlaybackRange={start:number;end:number};
// The player and the page keep slightly different time.
const clockSlack=.25;
// Counts a stretch only if that much time really passed while it played.
export function recordPlayback(ranges:PlaybackRange[],start:number,end:number,duration:number,elapsed:number):PlaybackRange[]{
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>elapsed+clockSlack)return ranges;
 const next=[...ranges,{start:Math.max(0,start),end:Math.min(duration,end)}].filter(x=>x.end>x.start).sort((a,b)=>a.start-b.start);
 const merged:PlaybackRange[]=[];
 for(const range of next){const last=merged.at(-1);if(last&&range.start<=last.end+.02)last.end=Math.max(last.end,range.end);else merged.push({...range});}
 return merged;
}
export function playedSeconds(ranges:PlaybackRange[]):number{return ranges.reduce((n,r)=>n+r.end-r.start,0);}
// Reports each stretch played at normal speed, with the sound on, on a visible page. Any interruption starts the measuring again.
// The signal ends with the page, so a player no longer shown can be cleared from memory.
export function watchPlayback(m:HTMLMediaElement,signal:AbortSignal,played:(start:number,end:number,elapsed:number)=>void):void{
 let from:number|undefined,at=0;
 const counts=()=>!m.seeking&&!m.muted&&m.volume>0&&m.playbackRate===1&&document.visibilityState==='visible';
 const restart=()=>{from=counts()&&!m.paused?m.currentTime:undefined;at=performance.now();};
 const measure=()=>{if(from!==undefined&&counts())played(from,m.currentTime,(performance.now()-at)/1000);restart();};
 for(const type of ['timeupdate','pause'])m.addEventListener(type,measure);
 for(const type of ['play','seeking','seeked','volumechange','ratechange'])m.addEventListener(type,restart);
 document.addEventListener('visibilitychange',restart,{signal});
}
