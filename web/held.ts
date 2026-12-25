const key='videobase.unsaved.v1';

// Words typed but not saved, kept by advert and field for this browser tab.
export function holdWords(store:Pick<Storage,'getItem'|'setItem'>){
  let held=new Map<string,string>(),stored=true;
  try{held=new Map(JSON.parse(store.getItem(key)??'[]') as [string,string][]);}catch{/* Blocked or damaged. Start with nothing held. */}
  return {
    get:(project:string,field:string)=>held.get(`${project}/${field}`),
    set(project:string,field:string,words:string|undefined):void{
      const at=`${project}/${field}`;
      if(held.get(at)===words)return;
      if(words===undefined)held.delete(at);else held.set(at,words);
      try{store.setItem(key,JSON.stringify([...held]));stored=true;}catch{stored=false;}
    },
    any:(project:string)=>[...held.keys()].some(k=>k.startsWith(project+'/')),
    // True when a refresh would lose words, because the browser would not store them.
    atRisk:()=>!stored&&held.size>0
  };
}
