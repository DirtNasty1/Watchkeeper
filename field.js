// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

function makeField({icon,esc,distTag,questRow}){
 const paths={
  pack:'M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M5 14v-4q0-4 4-4h6q4 0 4 4v4M3 20v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM8 17h8m-7-7h6',
  Dock:'M12 8v13m-5-10h10M2 14q2 7 10 7t10-7m-20 0 4 1m16-1-4 1M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  Habitat:'M1 19h22M2 19v-3a10 10 0 0 1 20 0v3M4 10l5 3h6l5-3M9 13l3-7 3 7M9 13l-2 6m8-6 2 6',
  Seed:'M12 22v-6Q12 6 22 6q0 10-10 10ZM12 16Q12 4 2 4q0 11 10 12Z',
  Fuel:'M3 21h11M5 21V4h8v17M5 10h8m0 3h3q1 0 1 2v2a2 2 0 0 0 4 0V9l-4-4M21 9h-3V6',
  Grave:'M4 21h16M6 21V10a6 6 0 0 1 12 0v11M9 11h6m-3-3v7'
 };
 const symbol=k=>paths[k]?`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.55" aria-hidden="true"><path d="${paths[k]}"/></svg>`:icon(k==='Beacon'?'signal':'pin');
 const normalize=v=>v.toLowerCase().normalize('NFKD').replace(/\p{Mark}/gu,'').replaceAll('aluminium','aluminum');
 // Shared by the two Helm backpacks, never written into the inventory snapshot.
 const names=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
 const byName=(a,b)=>names.compare(a.name,b.name);
 const orders={
  name:['Name ↑',byName],
  reverse:['Name ↓',(a,b)=>byName(b,a)],
  most:['Quantity ↓',(a,b)=>b.count-a.count||byName(a,b)],
  least:['Quantity ↑',(a,b)=>a.count-b.count||byName(a,b)]
 };
 let query='',order='name',stock;
 function words(){
  return normalize(query).trim().split(/\s+/);
 }
 const matches=(name,terms)=>terms.every(term=>name.includes(term));
 function stockRows(){
  if(!stock?.length)return `<p>${stock?'Backpack empty':'Waiting for backpack data'}</p>`;
  const filter=words();
  let hits=0;
  const rows=stock.slice().sort(orders[order][1]).map(item=>{
   const name=normalize(item.name);
   const found=matches(name,filter);
   if(found)hits++;
   return `<div class="fieldStock" data-item-name="${esc(name)}"${found?'':' hidden'}>${ItemIcons.render(item.name)}<span>${esc(item.name)}</span><b>${item.count.toLocaleString('en-US')}</b></div>`;
  }).join('');
  return rows+`<p class="fieldMiss" role="status"${hits?' hidden':''}>No matching items</p>`;
 }
 function pack({inventory}){
  const data=inventory?.pack;
  stock=inventory?.backpack;
  const source=stock?(data?.live?'Live':'Saved'):'';
  const {label,pct}=Dashboard.capacity(data);
  const slots=Number.isSafeInteger(data?.usedSlots)&&label.includes('weight')?
   data.usedSlots+(data.usedSlots===1?' slot':' slots')+' · ':'';
  const options=Object.entries(orders).map(([key,[name]])=>
   `<option value="${key}"${key===order?' selected':''}>${name}</option>`).join('');
  return `<div class="panel fieldPanel packPanel">
   <div class="between"><h2>${symbol('pack')}Backpack <em class="fieldSource ${data?.live?'mint':''}">${source}</em></h2><button class="sectionlink" data-cargo="carried">View all ${icon('arrow')}</button></div>
   ${stock?`<div class="fieldPackTools">
    <div class="fieldCapacity">${slots}${label}${pct===null?'':`<div class="track ${pct>=90?'gold':'mint'}"><div style="width:${pct}%"></div></div>`}</div>
    <select id="packSort" aria-label="Sort backpack" title="Sort backpack">${options}</select>
   </div>`:''}
   <label class="fieldSearch">${icon('search')}<input id="packSearch" type="search" aria-label="Search backpack" placeholder="Search backpack" autocomplete="off" value="${esc(query)}"></label>
   <div class="stockScroll" id="packRows">${stockRows()}</div></div>`;
 }
 function nearby({local}){
  return `<div class="panel fieldPanel nearPanel"><h2>${icon('pin')}Nearby locations</h2>
   ${local?.length?local.map(p=>`<button data-place="${esc(p.name)}">${symbol(p.cat)}<span>${esc(p.name)}</span>${distTag(p)}</button>`).join(''):
   `<p>${local?'No nearby locations match your map layers.':'Waiting for your position.'}</p>`}</div>`;
 }
 function quests({active,pinned,showPinned,trackedId}){
  const rank=q=>trackedId!=null&&q.id===trackedId?2:pinned.has(q.id)?1:0;
  const rows=active.filter(q=>!showPinned||!pinned.has(q.id)).sort((a,b)=>rank(b)-rank(a)).map(q=>{
   const row=questRow(q,true),priority=rank(q);
   return priority?`<div class="fieldPriority" role="group" aria-label="${priority===2?'Tracked':'Pinned'} quest">${row}</div>`:row;
  });
  return `<div class="panel fieldPanel activePanel">
   <div class="between"><h2>${icon('flag')}Active quests</h2><button class="sectionlink" data-tab="quests">View all ${icon('arrow')}</button></div>
   <div class="fieldQuests">${rows.join('')||`<p>${active.length?'All quests pinned.':'No active quests found. Open Quests to browse the guides.'}</p>`}</div></div>`;
 }
 // Search in place. The dashboard also regenerates these rows from the latest
 // live manifest, so keep the query in memory while switching modes or polling.
 function filter(){
  const list=document.querySelector('#packRows');
  if(!list)return;
  const terms=words();
  let count=0;
  for(const el of list.querySelectorAll('[data-item-name]')){
   el.hidden=!matches(el.dataset.itemName,terms);
   if(!el.hidden)count++;
  }
  const miss=list.querySelector('.fieldMiss');
  if(miss)miss.hidden=count>0;
  list.scrollTop=0;
 }
 function bind(){
  document.addEventListener('change',e=>{
   if(e.target.id!=='packSort'||!Object.hasOwn(orders,e.target.value))return;
   order=e.target.value;
   const list=document.querySelector('#packRows');
   if(list){list.innerHTML=stockRows();list.scrollTop=0}
  });
  document.addEventListener('input',e=>{
   if(e.target.id!=='packSearch')return;
   query=e.target.value;
   filter();
  });
  document.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||e.target.id!=='packSearch'||e.isComposing)return;
   e.preventDefault();
   e.stopImmediatePropagation();
   if(!query){e.target.blur();return}
   e.target.value=query='';
   filter();
  },true);
 }
 return {pack,nearby,quests,bind};
}
