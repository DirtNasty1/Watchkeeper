'use strict';
// The game exports partial snapshots. Replace each confirmed inventory as
// a whole (including an empty one). Unknown containers retain saved data.
(function(root){
 const number=Number.isFinite;
 const count=n=>Number.isSafeInteger(n)&&n>=0&&n<1e9;
 const playerBox=id=>/^BP_Inventory_PlayerBox(?:_Large|_Small)?_C-?\d{1,20}$/.test(id);
 function boxNumber(id){
  const parts=/_C_?(-?)(\d{1,20})$/.exec(id);
  return parts?parts[1]+parts[2].slice(-5):id.slice(-5);
 }
 const title=id=>id.replace(/^DA_(?:(?:Material|Part|ItemLoot|Item|Consumable)_)?/,'')
  .replaceAll('_',' ').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').trim()||id;
 function contents(input){
  if(!Array.isArray(input)||input.length>16384)return null;
  const items=new Map();
  for(const row of input){
   if(typeof row?.id!=='string'||!/^DA_[\w-]{1,200}$/.test(row.id)||!count(row.count))return null;
   if(!row.count)continue;
   const item=items.get(row.id)||{id:row.id,name:title(row.id),count:0};
   item.count+=row.count;
   if(!count(item.count))return null;
   items.set(row.id,item);
  }
  return [...items.values()].sort((a,b)=>a.id.localeCompare(b.id));
 }
 function metrics(row,items){
  const usedSlots=count(row?.usedSlots)&&row.usedSlots>=items.length?row.usedSlots:items.length?null:0;
  const maxSlots=usedSlots!==null&&count(row?.maxSlots)&&row.maxSlots>0&&row.maxSlots>=usedSlots?row.maxSlots:null;
  const weight=number(row?.weight)&&row.weight>=0?row.weight:null;
  const maxWeight=weight!==null&&number(row?.maxWeight)&&row.maxWeight>0?row.maxWeight:null;
  return {live:true,usedSlots,maxSlots,weight,maxWeight};
 }
 function merge(saved,snapshot,savedBoat,pose){
  const {boxKey}=root.Deck;
  const frame=root.Deck.inventoryFrame(snapshot,pose);
  const classify=inventory=>root.Deck.classify(inventory,savedBoat,frame);
  if(!snapshot)return classify(saved);
  const backpack=contents(snapshot.backpack);
  const pack=backpack?metrics(snapshot.pack,backpack):saved?.pack;
  const rows=new Map((saved?.boxes||[]).map(b=>[boxKey(b.id),b]));
  let any=false;
  if(Array.isArray(snapshot.boxes)&&snapshot.boxes.length<=2048)for(const row of snapshot.boxes){
   const id=boxKey(row?.id);
   if(!playerBox(id))continue;
   const old=rows.get(id);
   const items=contents(row.items);
   if(!items||old?.live)continue;
   const positioned=number(row.x)&&number(row.y)&&Math.abs(row.x)<20000&&Math.abs(row.y)<20000;
   const name=(typeof row.name==='string'&&row.name.replace(/[\x00-\x1f\x7f-\x9f<>\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,110))||old?.name||
    ((id.includes('_Large')?'Large box #':id.includes('_Small')?'Small box #':'Storage box #')+boxNumber(id));
   // Before Beta 6, both a loose box and one attached to shore reported
   // false. Only reconsider an older reading with independent save evidence.
   const legacyLoose=snapshot.storageVersion==null&&row.aboard===false&&old?.loose===true&&!!frame;
   const parent=boxKey(row.parentBox);
   const loose=row.loose===true||legacyLoose;
   const aboard=typeof row.aboard==='boolean'&&!legacyLoose?row.aboard:
    loose||parent?null:old?.aboard??null;
   rows.set(id,{id:old?.id||id,name,items,aboard,
    ...(loose?{loose:true}:{}),...(playerBox(parent)?{parentBox:parent}:{}),
    x:positioned?row.x:old?.x,y:positioned?row.y:old?.y,z:positioned?row.z:old?.z,
    ...(aboard===true&&old?.shipLocal&&!parent?{shipLocal:old.shipLocal}:{}),
    livePosition:positioned,...metrics(row,items)});
   any=true;
  }
  if(!any&&!backpack)return classify(saved);
  const names=new Map();
  for(const b of rows.values())names.set(b.name,(names.get(b.name)||0)+1);
  const boxes=[...rows.values()].map(b=>names.get(b.name)>1?{...b,name:b.name+' #'+boxNumber(b.id)}:b);
  return classify({boxes,pack,backpack:backpack||saved?.backpack||null});
 }
 function capacity(row){
  if(number(row?.maxWeight)&&row.maxWeight>0&&number(row.weight)&&row.weight>=0){
   const pct=100*row.weight/row.maxWeight;
   return {label:Math.round(pct)+'% by weight',pct:Math.min(100,pct)};
  }
  if(!count(row?.usedSlots))return {label:'Capacity unknown',pct:null};
  if(count(row.maxSlots)&&row.maxSlots>0&&row.usedSlots<=row.maxSlots)
   return {label:row.usedSlots+' / '+row.maxSlots+' slots',pct:100*row.usedSlots/row.maxSlots};
  return {label:row.usedSlots+(row.usedSlots===1?' slot used':' slots used'),pct:null};
 }
 function fresh(raw,live,now){
  return live?.session&&raw?.session===live.session&&number(raw.at)&&Math.abs(now-raw.at*1000)<8000?raw:null;
 }
 // This estimate is only for the dashboard, never for container ownership.
 // Express the player's offset in boat coordinates and leave a margin at
 // the edge of the deck so small waves don't flip the panel repeatedly.
 function nearDeck(p,b,yaw,stay){
  if(!p||!b)return false;
  const dx=(p.x-b.x)*100,dy=(p.y-b.y)*100,pad=stay?1.5:0;
  if(number(b.z)&&number(p.z)&&(p.z-b.z < -5-pad||p.z-b.z>11+pad))return false;
  if(!number(yaw))return Math.hypot(dx,dy)<12+pad;
  const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return Math.abs(dx*c+dy*s)<16+pad&&Math.abs(dy*c-dx*s)<6.7+pad;
 }
 function mode(pref,live,saved,manifest,reading,previous,now){
  const session=live?.session??null;
  const current=previous?.session===session?previous:null;
  const wrap=(name,basis)=>({name,basis,session});
  if(['sailing','aboard','explore'].includes(pref))return wrap(pref,'Manual');
  if(reading?.runner)return wrap('explore',reading.direct?'Auto':'Estimated');
  const p=live?.player||saved?.player,b=live?live.boat:saved?.boat,v=live?.vessel;
  if(!p)return wrap('sailing','Auto');
  if(b&&(v?.driving===true||(reading?.auto&&reading.driving&&typeof v?.driving!=='boolean')))return wrap('sailing',v?.driving?'Auto':'Estimated');
  const certain=!!b&&typeof manifest?.aboard==='boolean';
  const near=!!b&&(certain?manifest.aboard:nearDeck(p,b,v?.yaw??b.yaw,current?.name==='aboard'));
  const name=near?'aboard':'explore';
  const basis=!live?'Saved estimate':certain?'Auto':'Estimated';
  if(!live||!current||current.name===name||current.basis==='Manual'||certain||current.name==='sailing')return wrap(name,basis);
  const since=current.pending===name?current.since:now;
  return now-since>=1100?wrap(name,basis):{...current,pending:name,since};
 }
 root.Dashboard={merge,capacity,fresh,mode,nearDeck};
})(typeof window==='object'?window:globalThis);
