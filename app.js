'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const paths={
 human:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21v-2a8 5 0 0 1 16 0v2',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
 remove:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12h10',
 reset:'M4 11a8 8 0 1 1 1 6M4 4v7h7',
 themes:'M10 3h4l.7 2.2 1.6.9 2.3-.5 2 3.4-1.6 1.8v2.4l1.6 1.8-2 3.4-2.3-.5-1.6.9L14 21h-4l-.7-2.2-1.6-.9-2.3.5-2-3.4L5 13.2v-2.4L3.4 9l2-3.4 2.3.5 1.6-.9ZM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 0 1 6.6 0Z',
 monitor:'M3 4h18v13H3zM12 17v4m-4 0h8',
 play:'M6 4.5v15l13-7.5Z',
 feedback:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2ZM7 9h10M7 13h6',
 bug:'M6 13a6 6 0 0 1 12 0v2a6 6 0 0 1-12 0ZM9 8V6a3 3 0 1 1 6 0v2M6 12H2m20 0h-4M8 9 4 6m12 3 4-3M6 16l-4 3m16-3 4 3M12 13v8',
 idea:'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM10 21h4M12 17v-6m-2-2 2 2 2-2',
 copy:'M9 9h11v12H9zM5 15H3V3h11v2',
 external:'M14 3h7v7M21 3 11 13M10 5H4v15h15v-6',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 refresh:'M3 10a9 9 0 0 1 15-5l3 3M21 3v5h-5M21 14a9 9 0 0 1-15 5l-3-3M3 21v-5h5',
 layout:'M3 4h18v16H3zM13 4v16m0-8h8',
 undo:'M9 5l-5 5 5 5M4 10h10a6 6 0 0 1 0 12h-1',
 grip:'M8 5h.5M8 12h.5M8 19h.5M15 5h.5M15 12h.5M15 19h.5',
 resize:'M4 20L20 4M12 20l8-8M20 19v1',
 box:'M2 7l10-5 10 5v10l-10 5-10-5ZM2 7l10 5 10-5M12 12v10M7 4.5l10 5',
 north:'M12 2 22 21 12 16 2 21Z',bell:'M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
 chart:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16m6-14v16',book:'M4 4a2 2 0 0 1 2-2h14v20H6a2 2 0 0 1-2-2ZM4 19q0-2 3-2h13M9 7h7m-7 4h5',
 flag:'M5 22V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',down:'M6 9l6 6 6-6',full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 wave:'M2 6q2-3 5 0t5 0 5 0 5 0M2 12q2-3 5 0t5 0 5 0 5 0M2 18q2-3 5 0t5 0 5 0 5 0',
 focus:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-8-11v5m0 12v5M1 12h5m12 0h5m-9 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',fit:'M9 3v6H3m12-6v6h6m0 6h-6v6M3 15h6v6',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3v.1',
 arrow:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',close:'M6 6l12 12M18 6 6 18',
 battery:'M2 6h17v12H2Zm20 4v4M12 8l-3 4h4l-3 4',drop:'M18.5 15a6.5 6.5 0 1 1-13 0C5.5 11 12 2 12 2s6.5 9 6.5 13Z',
 check:'M4 12l5 5L20 6',boat:'M3 13l9-3 9 3-3 6H6ZM6 12V6h12v6M12 6V2M3 22h18',
 runner:'M7 3h10v18H7ZM7 8h10M7 12h10M4 4v2m0 3v2m0 3v2m0 3v2M20 4v2m0 3v2m0 3v2m0 3v2',
 compass:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7 17l3-7 7-3-3 7Z',route:'M3 11 21 3l-7 18-3-8Z',
 tick:'M20 7a9 9 0 1 1-5-4M7 11l5 5 10-12',save:'M4 3h13l4 4v14H3V3ZM7 3v6h8V3M7 21v-8h10v8',warn:'M12 3 2 21h20ZM12 10v4m0 3v.1',
 signal:'M5 5Q-2 12 5 19M19 5q7 7 0 14M8 8q-4 4 0 8M16 8q4 4 0 8M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
};
const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]||paths.pin}"/></svg>`;
$$('i[data-i]').forEach(n=>n.outerHTML=icon(n.dataset.i));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const set=(key,value)=>{try{localStorage.setItem('wk1.'+key,JSON.stringify(value))}catch{toast('Storage unavailable. Notes will only last this session.')}};
function get(key,fallback){try{return JSON.parse(localStorage.getItem('wk1.'+key))??fallback}catch{return fallback}}
let timer;function toast(text){clearTimeout(timer);$('#toast').textContent=text;$('#toast').hidden=false;timer=setTimeout(()=>$('#toast').hidden=true,3200)}
const colors={Dock:'#87d9ee',Beacon:'#7ccff5',Facility:'#b6d5ee',Fuel:'#edac79',Grave:'#9ca5c7',Seed:'#97dfb6',Habitat:'#b3adeb',Node:'#7496ad',Cave:'#9fb5c5',Tower:'#9bcede',Gyro:'#97bbc5',Settlement:'#edd2ad',Pin:'#fb9ecb'};
const fixed=PORTS.map(([name,x,y,cat,hint])=>({name,x,y,cat,hint,color:colors[cat]}));
const key=s=>s.replace(/[^A-Za-z0-9]/g,'').toLowerCase();
// CU5_5 is the shared update prefix on WayofFluids and Memory_for_Aaron.
// Keep other numbers intact, e.g. the relay number or a numbered title.
function questName(id,legacy=false){
 const prefix=legacy?/^(?:(?:main|new|cu\d+)_)+/i:/^(?:(?:main|new|cu5_5|cu\d+)_)+/i;
 const name=id.replace(/^DA_Quest_/i,'').replace(prefix,'').replace(/_Quest$/i,'')
  .replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2');
 // Only split known glued words. A blanket 'of' rule would break 'Proof'.
 return legacy?name:name.replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').replace(/\b(Way|Council)of(?= [A-Z])/g,'$1 of');
}
const aliases={echointheruins:'echoesinthegrave',echoesintheruins:'echoesinthegrave',seedofthefuture:'seedsofthefuture',nextstepofevolution:'thenextstepofevolution',earthisthecradleofhumanity:'earthisthecradleofhumanitybutwecannotstay',councilofhumans:'thecouncilofhumanity',habitatcommittee:'seatsofcare',sharkquest:'omeganursery'};
// Display names from the in-game quest list. Preserve generated names for older notes.
const questTitles=new Map([
 ['DA_Quest_BuildFromScan','Scan and Build'],
 ['DA_Quest_CU5_5_WayofFluids','MOSES Field Reserve Program']
]);
const guideFor=id=>{let k=key(questTitles.get(id)||questName(id));return MISSIONS.find(m=>key(m[0])===(aliases[k]||k))};
let data=null,live=null,state=null,slot=null,preferred=get('slot',''),paused=get('paused',false),problem='',offline=false,saveError='';
let book=get('notes',{pins:[],marks:{},steps:{},target:'',qnotes:{}}),options=get('options',{reveal:true,labels:true,quests:true,trail:true,cleared:true}),hide=new Set(get('hide',['Node','Gyro']));
let ports=[],journal=[],active=[],trail=[],tab='chart',selection='',detail='',qFilter='active',logFilter='notes',adding=false,pendingPin=null,first=true,popup='',pageQuery='',lastTag='',failedSave=null;

let readingNow=null,gameQuests=null,gameQKey='',discoveries=[],cargoPoint=null;
let inventory=null,manifest=null,lastInventory,manifestKey='',panelView=null,storageRequest=null;
let locator=null,inventoryPose=null;
let viewMode=get('dashboard','auto');
let theme=get('theme','helm')==='classic'?'classic':'helm';
document.body.dataset.theme=theme;
function themePicker(){
 const choices=[
  ['helm','Dark Helm','Wide sailing instruments, a deck plan and searchable inventory.'],
  ['classic','Classic','The original map and sidebar with your earlier layouts.']
 ];
 modal('Dashboard theme',`<div class="themeChoices">${choices.map(([id,name,description])=>
  `<button class="themeChoice" data-theme-choice="${id}" aria-pressed="${theme===id}">
   <span class="themePreview" aria-hidden="true"><i></i><i></i><i></i></span>
   <span><strong>${name}</strong><small>${description}</small></span>
   ${theme===id?icon('check'):''}</button>`).join('')}</div>
  <p>Each theme remembers its own layouts. Pins, notes and tracking settings are shared.</p>`);
}
function chooseTheme(id){
 if(id!=='classic'&&id!=='helm'||layout.editing)return;
 $('#dialog').close();
 if(theme===id)return;
 set('theme',id);theme=id;document.body.dataset.theme=theme;
 layout.clear();$('#rail').scrollTop=0;render();
 chart.resize();
}
// The pose stream can keep running while a new save is unreadable. Don't
// join its inventory or quest data to the last successful snapshot.
function currentSnapshot(){
 return !slot||(!problem&&lastTag===state?.slots?.[0]?.tag);
}
let cargoContext=null, cargoScans=null;
function currentCargoSample(session,created){
 if(!session||!currentSnapshot())return null;
 // A missed poll or a paused feed clears live position. Keep the scan
 // cutoff for this bridge session so an old sample cannot reappear.
 if(cargoScans?.session!==session)cargoScans={session};
 if(created!=null){
  if(cargoScans.created!=null&&created!==cargoScans.created)cargoScans.ignoreThrough=cargoScans.lastScan;
  cargoScans.created=created;
 }
 const sample=Dashboard.fresh(state?.inventory,live,Date.now());
 if(!sample||(cargoScans.ignoreThrough!=null&&sample.at<=cargoScans.ignoreThrough))return null;
 cargoScans.lastScan=sample.at;
 return sample;
}
function updateManifest(){
 const prev=cargoContext,session=live?.session,following=!preferred;
 const sameSession=prev&&prev.session===session&&prev.following&&following;
 const created=data?.createdAt;
 const different=prev?.created!=null&&created!=null&&prev.created!==created;
 const fresh=currentCargoSample(session,created);
 // Keep the closest available boat pose with the slow cargo sample.
 if(!fresh)inventoryPose=null;
 else if(fresh.at!==manifest?.at||fresh.session!==manifest?.session||!inventoryPose)inventoryPose=live;
 manifest=fresh;
 // A barge can pull away from a stationary loose box between scans.
 const frame=Deck.inventoryFrame(fresh,inventoryPose);
 const key=fresh?JSON.stringify([fresh.session,fresh.backpack,fresh.pack,fresh.boxes,
  fresh.storageVersion,frame?.boat,frame?.vessel?.yaw]):'';
 const unchanged=prev&&lastInventory===data?.inventory&&prev.slot===slot?.id;
 if(unchanged&&key===manifestKey&&prev.session===session&&prev.following===following&&
    prev.current===currentSnapshot())return false;
 manifestKey=key;lastInventory=data?.inventory;
 const ids=unchanged?prev.ids:new Set((lastInventory?.boxes||[]).map(b=>Deck.boxKey(b.id)).filter(Boolean));
 const related=sameSession&&!different&&(unchanged||Dashboard.overlap(prev.ids,ids));
 // Keep only identity evidence across a missed scan, never old live counts.
 // A replacement save must contain a box we actually saw in this session.
 const anchors=related&&session?new Set([...prev.anchors].filter(id=>ids.has(id))):new Set();
 const conflict=related&&prev.match===false&&(unchanged||anchors.size>0);
 const match=conflict?false:anchors.size?true:undefined;
 inventory=Dashboard.merge(lastInventory,fresh,data?.boat,inventoryPose,currentSnapshot()?match:undefined,anchors);
 inventory=Deck.labelPositions(inventory,data,live,manifest,inventoryPose);
 if(fresh&&inventory?.boxMatch!=null)for(const box of inventory.boxes){
  const id=Deck.boxKey(box.id);
  if(box.live&&ids.has(id))anchors.add(id);
 }
 // Some saves omit CreationTime. Keep the last known value only while
 // the same session and matching actors link successive snapshots.
 cargoContext={session,slot:slot?.id,following,created:created??(unchanged||related?prev.created:null),ids,anchors,
  current:currentSnapshot(),match:inventory?.boxMatch??match};
 // Follow Latest across a manual save/autosave rotation, even without the
 // mod. A deliberate slot change or a new session must not move a course.
 const id=Deck.boxKey(book.cargoId);
 // A failed poll may temporarily hide the session. Keep only the binding,
 // and require a positive match before resuming this paused course.
 const pending=prev?.pending;
 if(pending&&following&&!different&&pending.id===id&&pending.source===book.cargoSource&&
    (!session||pending.session===session)&&ids.has(id))cargoContext.pending=pending;
 if(id&&slot&&ids.has(id)&&currentSnapshot()&&book.cargoSource!==slot.id&&compatibleCourse()){
  const saved=(related&&prev.ids.has(id)&&book.cargoSource===prev.slot)||
   (cargoContext.pending&&inventory?.boxMatch===true);
  const fromLive=session&&inventory?.boxMatch===true&&book.cargoSource==='live/'+session;
  if(saved&&inventory?.boxMatch===false){
   // The latest save changed while the live boxes disagreed. Keep the
   // original binding until a scan resolves the mismatch.
   cargoContext.pending={id,source:book.cargoSource,session};
  }else if(saved||fromLive){
   bindCourse(book.cargoId);persist();
  }
 }
 return true;
}
let navMode=get('navMode','auto'), pinned=new Set(get('pinned',[]));
let limits={diesel:200,battery:600,sound:false,...get('limits',{})};
let reserveFilters=get('reserveFilters',{});
let showVesselReserves=get('vesselReserves',false)===true,storedView=null;
let previousAlert={},lastFlush=0,dirtyHistory=false,context;
trail=get('trail2',[]);
if(!Array.isArray(trail))trail=[];
function flushTrail(){if(dirtyHistory){set('trail2',trail);dirtyHistory=false;lastFlush=Date.now()}}
addEventListener('pagehide',flushTrail);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)flushTrail();
 else if(window.watchkeeperReady)void poll(); // Refresh immediately after a minimized dashboard returns.
});
function navigation(){
 if(readingNow)return readingNow.nav;
 return navMode==='boat'&&boat()?boat():player();
}
function piloting(){return readingNow?.driving??(navMode==='boat'&&!!boat())}
function ingest(){
 const change=live?.at!==readingNow?.at||live?.session!==readingNow?.session;
 if(!live){readingNow=null;flushTrail()}
 else if(change){
  readingNow=Helm.sample(live,readingNow,navMode);
  if(options.record!==false&&Helm.addPoint(trail,readingNow)){
   dirtyHistory=true;
   if(Date.now()-lastFlush>12000||trail.at(-1).break)flushTrail()
  }
 }
 const rows=Helm.quests(currentSnapshot()?live?.quests:null), sig=rows?JSON.stringify(rows):'';
 gameQuests=rows;
 const changed=sig!==gameQKey;gameQKey=sig;
 const old=panelView;
 panelView=Dashboard.mode(viewMode,live,data,manifest,readingNow,panelView,Date.now());
 const transition=old?.name!==panelView.name;
 if(transition&&!selection&&!detail&&!layout.editing)$('#rail').scrollTop=0;
 return changed||transition||old?.basis!==panelView.basis;
}
// A pre-Beta 12 mark may use the box label, with a suffix for duplicate names.
function restoreBoxMark(point){
 const key=placeKey(point);
 if(book.marks[key])return;
 const suffix=id=>{
  const match=/_C_?(-?)(\d{1,20})$/.exec(id);
  return match?' #'+match[1]+match[2].slice(-5):'';
 };
 for(const label of new Set([point.name+suffix(point.boxId),point.name])){
  if(!Object.hasOwn(book.marks,label))continue;
  const matches=inventory.boxes.filter(b=>{
   const title='Box · '+b.name;
   return title===label||title+suffix(b.id)===label;
  });
  if(matches.length!==1)continue;
  book.marks[key]=book.marks[label];
  delete book.marks[label];
  persist();
  break;
 }
}
function cargoMarker(box){
 if(!box||!Number.isFinite(box.x)||!Number.isFinite(box.y))return null;
 return {x:box.x,y:box.y,boxId:box.id,name:'Box · '+box.name,cat:'Storage',color:'#80c9fa',hint:box.livePosition?'Live box location from the current game.':'Last saved position. Boxes aboard a moving vessel may have moved.'};
}
function boxById(id,source=inventory){
 const key=Deck.boxKey(id);
 return source?.boxes?.find(b=>Deck.boxKey(b.id)===key);
}
function refreshLocator(){
 if(!locator)return;
 const box=boxById(locator.id);
 const model=Deck.model(locator.id,inventory,data,live,manifest,inventoryPose);
 $('#deckTitle').textContent=box?.name||'Container unavailable';
 const body=Deck.render(model,locator.item,esc);
 const el=$('#deckBody');
 if(el._last!==body){el.innerHTML=body;el._last=body}
 $('#deckChart').hidden=!cargoMarker(box);
}
function focusBox(box,item=null){
 if(!box)return;
 if(box.aboard===true){
  locator={id:box.id,item};
  closePop();refreshLocator();
  $('#deckBack').textContent=tab==='storage'?'Back to storage':'Back to dashboard';
  $('#locator').showModal();$('#locator').scrollTop=0;
  return;
 }
 focusWorldBox(box);
}
function focusWorldBox(box){
 cargoPoint=cargoMarker(box);
 if(!cargoPoint)return;
 restoreBoxMark(cargoPoint);
 showPlace(placeKey(cargoPoint),false);
 chart.center(cargoPoint,Math.max(36,chart.view().zoom));
}
function taskText(t){return (t.name||'Objective '+(t.index+1))+' · '+t.value+(t.goal?' / '+t.goal:'')}
function counters(q){
 return q.tasks.length?`<div class="objectives">${q.tasks.map(t=>`<div>${esc(taskText(t))}</div>`).join('')}</div>`:'';
}
function pinControl(q){
 if(!q?.id||!isActive(q))return '';
 const on=pinned.has(q.id);
 return `<button data-qpin="${esc(q.id)}" aria-pressed="${on}" class="secondary pinquest ${on?'on':''}">${icon('pin')}${on?'Unpin quest':'Pin to chart'}</button>`;
}
function pinnedPanel(){
 const rows=active.filter(q=>pinned.has(q.id));
 if(!rows.length)return '';
 return `<div class="panel pinned"><div class="between"><h3 class="row mint">${icon('pin')} Pinned quests</h3><span class="eyebrow">${gameQuests?'Live':'Saved'}</span></div>${rows.map(q=>`<div class="pinblock"><button data-quest="${esc(q.name)}" class="between"><strong>${esc(q.name)}</strong>${distTag(destination(q))}</button>${counters(q)||`<small>${esc(destination(q)?.name||'In progress')}</small>`}</div>`).join('')}</div>`
}
function audioAlert(){
 try{
  context??=new AudioContext();
  if(context.state==='suspended')context.resume().catch(()=>{});
  const osc=context.createOscillator(),gain=context.createGain(),t=context.currentTime;
  osc.frequency.setValueAtTime(550,t);osc.frequency.setValueAtTime(440,t+.15);
  gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.065,t+.02);gain.gain.exponentialRampToValueAtTime(.0001,t+.53);
  osc.connect(gain);gain.connect(context.destination);osc.start(t);osc.stop(t+.55)
 }catch{toast('Could not play alert sound.')}
}
function tankStatus(){
 const levels=Helm.tanks(data,live);
 const names=['diesel','battery'];
 const total=names.filter(k=>levels[k].fresh).length, notice=[];
 const meters=names.map((k,i)=>{
  const {fresh,val,max,grid}=levels[k],unit=i?'kWh':'L',factor=i?1000:1;
  const title=i?'Battery':'Diesel';
  const low=val!=null&&limits[k]>0&&val<=limits[k];
  if(low&&fresh&&!previousAlert[k]){
   previousAlert[k]=true;
   notice.push(title)
  }
  if(fresh&&val>limits[k]*1.05)previousAlert[k]=false;
  if(theme==='helm'||showVesselReserves)return '';
  const badge=val==null?'Missing':grid?'Grid':fresh?(live.vessel[k+'Scope']==='vessel'?'Boat':'Main'):'Saved';
  return `<div class="reading">${meter(i?'battery':'drop',title,val==null?null:val/factor,max==null?null:max/factor,unit,low,badge)}
   ${low?`<button class="notice" data-action="${i?'alerts':'fuel'}">${icon('warn')}<span>${fresh?'Low':'Last save · Low'} ${title.toLowerCase()}</span><span style="margin-left:auto">${i?'Alerts':'Find fuel'}</span>${icon('arrow')}</button>`:''}</div>`
 }).join('');
 if(notice.length){
  toast('Low '+notice.join(' and ').toLowerCase());
  if(limits.sound)audioAlert()
 }
 if(theme==='helm'){instruments.update(instrumentState());return}
 const label=total===2?'Live':total===1?'Mixed':slot?'Last save':'No data';
 const panel=$('#tanks');
 if(!panel)return;
 const stored=vesselStored();
 const header=instruments.vesselHeader(label,!!stored,true);
 if(stored)return instruments.paint(panel,header+stored);
 instruments.paint(panel,`${header}<img class="hero" src="ship.svg" alt="">${meters}
  ${!slot&&!total?`<button class="secondary gap" data-action="sync">${icon('signal')}Check connection</button>`:''}`);
}
function alertMenu(){
 modal('Vessel alerts',`<p class="gap">Show a warning at or below these amounts. Enter zero to turn a warning off. Sound plays once when a live value crosses the threshold.</p>
 <form id="limitForm"><div class="alertrow"><label>Diesel in litres<input type="number" id="dieselMin" class="box" min="0" max="1000000" step="0.1" value="${limits.diesel}" required></label>
 <label>Battery in kWh<input type="number" id="batteryMin" class="box" min="0" max="1000000" step="0.001" value="${limits.battery/1000}" required></label></div>
 <div class="between"><label class="layer"><input type="checkbox" id="chime" ${limits.sound?'checked':''}>Play a sound</label><button class="sectionlink" type="button" data-action="testSound">Test sound</button></div>
 <p class="gap">Grid includes connected modules. Main covers the original tank or battery. Boat uses the total the vessel reports. Saved readings come from the last save.</p>
 <button class="primary gap" type="submit">Save alerts</button></form>`);
 $('#limitForm').onsubmit=e=>{
  e.preventDefault();limits={diesel:$('#dieselMin').valueAsNumber,battery:Math.round($('#batteryMin').valueAsNumber*1000),sound:$('#chime').checked};
  if(limits.sound&&!context)try{context=new AudioContext()}catch{}
  set('limits',limits);previousAlert={};$('#dialog').close();tankStatus()
 }
}
function navMenu(){
 modal('Navigation',`<p class="gap0">Auto follows you on foot, at the helm or driving the Surface Runner.</p>
 <div class="seg gap">${[['auto','Auto'],['player','Player'],['boat','Boat'],['runner','8×8']].map(([k,t])=>`<button data-nav="${k}" class="${navMode===k?'on':''}">${t}</button>`).join('')}</div>
 <p class="gap">If Auto misses the truck, select 8×8 to estimate speed and course from live player movement. Switch back to Auto when you get out. Automatic detection needs the Beta 5 live tracking mod or later.</p>
 <label class="layer gap"><input type="checkbox" data-option="headingUp" ${options.headingUp?'checked':''}>Rotate chart with heading</label>
 <label class="layer"><input type="checkbox" data-option="record" ${options.record!==false?'checked':''}>Record local travel history</label>
 <label class="layer"><input type="checkbox" data-option="trail" ${options.trail?'checked':''}>Show trail on chart</label>
 <button class="sectionlink gap" data-action="history">Travel history ${icon('arrow')}</button>`)
}
let steerAngle=null,steerIcon=null;
function steering(t,p){
 steerAngle=null;steerIcon=null;
 const panel=$('#steer');panel.hidden=!t||!p;
 if(panel.hidden)return;
 const r=Helm.route(p,t,readingNow?.smooth);
 let cue='Via gate';
 if(r)cue=r.arrived?'Arrived':r.turn==null?'Bearing '+degrees(r.to):Math.abs(r.turn)<4?'On course':(r.turn>0?'Right ':'Left ')+Math.round(Math.abs(r.turn))+'°';
 panel.innerHTML=`<span class="course-arrow" style="transform:rotate(${r?.turn||0}deg)">${icon(r?.arrived?'tick':r?.turn==null?'flag':'north')}</span><div><b>${esc(cue)}</b> <span>${r?lengthText(r.meters):''}</span><small>${esc(t.name)}</small></div><div class="course-eta">${reading('ETA',Helm.eta(r?.seconds))}</div>`;
 if(Number.isFinite(r?.turn)){
  steerAngle=r.turn;steerIcon=panel.querySelector('.course-arrow');
 }
}
function localTrail(){
 const runs=Helm.summary(trail),sum=runs.reduce((n,g)=>n+g.meters,0);
 return `<div class="between gap2"><p>${lengthText(sum)} tracked locally across play sessions. Select a segment to see its endpoint.</p><button class="secondary" data-action="erase" ${trail.length?'':'disabled'}>Clear history</button></div>
 <div class="list gap">${runs.reverse().map(g=>`<button class="entry" data-endpoint="${g.end.x},${g.end.y}"><span class="tile">${icon(g.end.runner?'runner':g.end.boat?'boat':'route')}</span><span><h3>${esc(stamp(g.start))}</h3><small>${g.end.runner?'8×8':g.end.boat?'Boat':'Player'} · ${strXY(g.end)}</small></span><strong class="mono">${lengthText(g.meters)}</strong>${icon('arrow')}</button>`).join('')}<p class="blank" hidden>No matching travel segments.</p></div>`;
}

// Older builds showed the internal Shark Quest title before matching its guide.
if(book.qnotes['Shark Quest']){
 const existing=book.qnotes['Omega Nursery'];
 book.qnotes['Omega Nursery']=[...new Set([existing,book.qnotes['Shark Quest']].filter(Boolean))].join('\n\n');
 delete book.qnotes['Shark Quest'];
}
const persist=()=>set('notes',book);
const placeKey=Helm.placeKey;
// The old logbook used labels as keys. Reserve every old key before moving
// anything, even when a player named a pin "pin:1". Save the changes together.
function initPinIds(){
 const used=new Set([book.target,...Object.keys(book.marks)]);
 for(const p of book.pins)used.add(p.id||p.name);
 let n=Number.isSafeInteger(book.nextPinId)&&book.nextPinId>0?book.nextPinId:1;
 const nextId=()=>{
  let id;
  do{
   id='pin:'+n;
   n=n===Number.MAX_SAFE_INTEGER?1:n+1;
  }while(used.has(id));
  used.add(id);
  book.nextPinId=n;
  return id;
 };
 let changed=false;
 for(const p of book.pins){
  if(p.id)continue;
  p.id=nextId();
  if(Object.hasOwn(book.marks,p.name)){
   book.marks[p.id]=book.marks[p.name];
   delete book.marks[p.name];
  }
  if(!book.cargoId&&book.target===p.name)book.target=p.id;
  changed=true;
 }
 if(changed)persist();
 return nextId;
}
const newPinId=initPinIds();
const player=()=>live?.player||data?.player,boat=()=>live?live.boat:data?.boat;
const site=s=>ports.find(p=>placeKey(p)===s);
// An unrelated slot can lack a tracked box or reuse its name. Suspend that
// route until its source returns. Explicitly setting another course replaces it.
function cargoSource(id){
 // Bind a box that has never been saved to the current session. A subsequent
 // partial scan can unload it without proving that it was removed.
 if(slot&&inventory?.boxMatch!==false&&(!manifest||!id||boxById(id,data?.inventory||null)))return slot.id;
 return live?.session?'live/'+live.session:null;
}
const courseWorld=()=>data?.createdAt??cargoContext?.created;
function bindCourse(id){
 if(cargoContext)delete cargoContext.pending;
 delete book.cargoCreated;
 if(!id){delete book.cargoSource;return}
 book.cargoSource=cargoSource(id);
 const created=courseWorld();
 if(slot&&book.cargoSource===slot.id&&Number.isFinite(created))book.cargoCreated=created;
}
function compatibleCourse(){
 const created=courseWorld();
 return book.cargoCreated==null||created==null||book.cargoCreated===created;
}
const cargoRouteHere=()=>compatibleCourse()&&(!book.cargoSource||book.cargoSource===cargoSource()||
 (manifest&&book.cargoSource==='live/'+manifest.session));
const target=()=>book.cargoId?(cargoRouteHere()?ports.find(p=>p.boxId===book.cargoId):null):site(book.target);
const strXY=p=>p?`${+p.x.toFixed(2)}, ${+p.y.toFixed(2)}`:'—';
const meters=(p,a=navigation())=>p&&a?100*Math.hypot(p.x-a.x,p.y-a.y):Infinity;
const across=(p,a=navigation())=>!!(p&&a&&(p.y<-500)!==(a.y<-500));
const lengthText=n=>!Number.isFinite(n)?'—':n<1000?Math.round(n)+' m':(n/1000).toFixed(1)+' km';
const distance=p=>across(p)?'Via gate':lengthText(meters(p));
const degrees=n=>String((Math.round(n)%360+360)%360).padStart(3,'0')+'°';
const bearing=(p,a=navigation())=>!a||!p||across(p,a)||meters(p,a)<1?'—':degrees(Math.atan2(p.x-a.x,a.y-p.y)*180/Math.PI);
const stamp=at=>new Date(at).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
function saveStamp(){
 if(Number.isFinite(data?.savedAt))return 'Saved '+stamp(data.savedAt);
 return Number.isFinite(slot?.at)?'File modified '+stamp(slot.at):'Save time unknown';
}
const activeState=s=>/^(InProgress|Ready|Starting|Active|Started)$/i.test(s);
const isDone=q=>q.status==='Completed',isActive=q=>activeState(q.status);
const pretty=s=>s==='InProgress'?'In progress':s.replace(/([a-z])([A-Z])/g,'$1 $2');
function destination(q){
 if(!q?.guide)return;
 const [name,dest,steps]=q.guide;
 const idx=steps.findIndex((_,i)=>!book.steps[name]?.[i]);
 if(name==='Mother'&&idx>=0&&idx!==3)return site(['Habitat Node 02-23','Habitat Node 08-16','Habitat Node 05-14.5','','Habitat Node 38-98'][idx]);
 if(name==='Mother'&&idx===3)return;
 return site(dest);
}
function rebuild(){
 ports=[...fixed,...book.pins];
 // Names and coordinates change between saves. Resolve both the preview and
 // the active route by inventory ID, including on first load after restart.
 const boxes=inventory?.boxes;
 const byId=id=>cargoMarker(boxById(id));
 if(cargoPoint){
  const old=cargoPoint;
  cargoPoint=byId(old.boxId);
  if(selection===placeKey(old))selection=placeKey(cargoPoint)||'';
  if(cargoPoint)ports.push(cargoPoint);
 }
 if(book.cargoId&&cargoRouteHere()){
  const tracked=byId(book.cargoId);
  if(tracked)restoreBoxMark(tracked);
  if(tracked&&tracked.boxId!==cargoPoint?.boxId)ports.push(tracked);
  const removed=!tracked&&slot&&inventory?.boxMatch!==false&&book.cargoSource===slot.id&&Array.isArray(boxes);
  if(removed||(tracked&&(book.target!==placeKey(tracked)||book.cargoId!==tracked.boxId||!book.cargoSource))){
   book.target=placeKey(tracked)||'';
   if(tracked)book.cargoId=tracked.boxId;
   else delete book.cargoId;
   bindCourse(book.cargoId);
   persist();
  }
 }
 for(const p of fixed)p.discovered=false;
 discoveries=Helm.discoveries(data?.discovered?.locations,fixed);
 for(const d of discoveries)if(d.place)d.place.discovered=true;
 journal=(gameQuests||data?.quests||[]).map(q=>{
  const guide=guideFor(q.id),name=guide?.[0]||questTitles.get(q.id)||questName(q.id);
  // Keep notes from both Beta 11 and earlier Beta 12 viewers editable in place.
  const noteKey=[name,questName(q.id),questName(q.id,true)].find(k=>Object.hasOwn(book.qnotes,k))||name;
  return {...q,guide,name,noteKey};
 });
 for(const guide of MISSIONS)if(!journal.some(q=>q.guide===guide))journal.push({guide,name:guide[0],noteKey:guide[0],status:'Guide',tasks:[]});
 active=journal.filter(isActive).sort((a,b)=>meters(destination(a))-meters(destination(b)));
 $('#count').textContent=active.length||'';
}
const instruments=makeInstruments({icon,esc,lengthText,degrees});
const chart=makeChart({
 steer:offset=>{if(steerIcon)steerIcon.style.transform='rotate('+(steerAngle+offset)+'deg)'},
 close:closePop,pinning:()=>adding,pin:pinForm,blank:()=>{if(selection||detail)overview()},
 describe:p=>strXY(p)+'  ·  '+distance(p),select:p=>{
  if(p.cat==='Boat'||p.cat==='Player'||p.cat==='Runner'){chart.center(p,Math.max(45,chart.view().zoom));return}
  showPlace(placeKey(p),false)
 }});
function waitingForSave(){
 return !offline&&!problem&&!slot&&state?.slots?.length===0;
}
function firstSaveHelp(){
 return live?'Your position is live. Save in the game to add explored areas and your voyage record.':
  'Start a new game or load a world in The Last Caretaker. Save once or wait for an autosave. Watchkeeper will pick it up automatically.';
}
// Only the Windows host reports gameStatus. Saves and live samples can be
// stale, and neither is required for the game to be at its main menu.
let launching=false;
function showLauncher(){
 const button=$('#launchGame'),s=state?.gameStatus;
 button.hidden=offline||(s!=='closed'&&s!=='starting');
 const pending=launching||s==='starting';
 if(button.disabled!==pending){
  button.disabled=pending;
  $('#launchLabel').textContent=pending?'Starting…':'Launch Game';
 }
}
async function launchGame(){
 if(launching||offline||state?.gameStatus!=='closed'||updates.installing)return;
 launching=true;showLauncher();
 try{
  const response=await fetch('/api/launch-game',{method:'POST',cache:'no-store',
   headers:{'X-Watchkeeper-Launch':'1'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error();
  const {status}=await response.json();
  if(status==='starting'||status==='running')state.gameStatus=status;
  else if(status==='busy')toast('Wait for the Watchkeeper update to finish.');
  else if(status==='unavailable')toast('Could not check whether the game is running.');
  else toast('Could not open Steam. Start The Last Caretaker from your Steam library.');
 }catch{toast('Could not confirm launch. Check Steam before trying again.')}
 finally{launching=false;showLauncher()}
}
function updateWheelClock(){
 const time=!offline&&freshPose(live)&&useLive()?live.gameTime:null;
 const valid=typeof time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
 const el=$('#wheelClock'),digits=$('#wheelDigits');
 el.hidden=!valid;
 if(digits.textContent!==(valid?time:'')){
  digits.textContent=valid?time:'';
  digits.ariaLabel=valid?'In-game time '+time:'In-game time';
 }
 // UE's light vectors point down when above the horizon. Scale their
 // vertical components to the peaks measured in Voyage build 656598.
 const minutes=valid?Number(time.slice(0,2))*60+Number(time.slice(3)):0;
 function place(id,z,peak,setting){
  const orb=$(id);
  const visible=valid&&Number.isFinite(z)&&z>=-1&&z<=0;
  orb.style.display=visible?'':'none';
  if(!visible)return null;
  const elevation=Math.asin(Math.min(1,-z/peak));
  const angle=setting?Math.PI-elevation:elevation;
  const x=57-46*Math.cos(angle),y=36-26*Math.sin(angle);
  orb.style.transform='translate('+x+'px,'+y+'px)';
  return angle;
 }
 // Clock time only resolves which side of the arc is rising or setting.
 const sun=place('#wheelSun',live?.sunZ,0.819152,minutes>=840);
 const moon=place('#wheelMoon',live?.moonZ,0.831678,minutes>=120&&minutes<840);
 const phase=sun!==null?'day':moon!==null?'night':'unknown';
 el.dataset.sky=phase;
 el.title='Live in-game time'+(sun!==null&&moon!==null?' · Sun and moon above the horizon':phase==='day'?' · Sun above the horizon':phase==='night'?' · Moon above the horizon':'');
 const angle=sun??moon??0;
 const trail=$('#wheelTrail');
 const length=a=>Math.hypot(46*Math.sin(a),26*Math.cos(a));
 let partial=0,total=0;
 for(let i=0;i<32;i++){
  const f=(i+.5)/32;
  partial+=length(angle*f)*angle;
  total+=length(Math.PI*f)*Math.PI;
 }
 trail.style.strokeDashoffset=String(100*(1-partial/total));
}
function status(){
 updateWheelClock();
 document.body.classList.toggle('live',!!live);
 $('#source').textContent=offline?'Offline':live?'Live position':problem?'Check save':slot?'Save · '+slot.label:state?'No save':'Connecting';
 $('#status').innerHTML=offline?icon('warn')+' Sync stopped · Reopen the launcher':
  problem?icon('warn')+esc(problem):
  book.cargoId&&!target()?icon('warn')+' Box course paused · Target unavailable':
  inventory?.boxMatch===false?icon('warn')+' Live storage only · No matching saved box':
  inventory?.boxMatch===null?icon('save')+' Saved boxes · Live backpack counted separately':
  slot?icon('save')+esc(saveStamp())+(preferred?' · Saved only':live?' · GPS live':' · Watching for saves'):
  icon('signal')+(live?'GPS live · Waiting for first save':'Waiting for a game save');
 $('#legend').innerHTML=tab==='chart'?['Player','Active quest','Explored area'].map((n,i)=>`<span><b class="dot" style="color:${['#64e7ce','#ffbd70','#397d91'][i]}"></b>${n}</span>`).join(''):'';
}
function reading(label,value){return `<div><div class="eyebrow">${label}</div><strong>${value}</strong></div>`}
function hud(){
 const p=navigation(),b=boat(),t=target(),mode=piloting();
 const runner=!!readingNow?.runner,name=runner?'8×8':mode?'Boat':'Player',head=Helm.yaw(p);
 const rate=readingNow?.speed;
 const speed=!Number.isFinite(rate)?'—':runner?(rate*3.6).toFixed(1)+' km/h':(rate*1.943844).toFixed(1)+' kn';
 const speedLabel=runner?(readingNow.direct?'8×8 speed':'Est. speed'):'Boat speed';
 const display=$('#readout'),modeKey=p?[!!live,name,speedLabel,!!readingNow?.estimated].join('/'):'';
 display.classList.toggle('runner',runner);
 const values=display.querySelectorAll('strong');
 if(p&&display._mode===modeKey&&values.length===3){
  // Keep navigation controls mounted while fast samples arrive.
  const labels=[strXY(p),head==null?'—':degrees(head),speed];
  values.forEach((v,i)=>{if(v.textContent!==labels[i])v.textContent=labels[i]});
 }else display.innerHTML=p?reading(live?'Live position':'Saved position',strXY(p))+reading(readingNow?.estimated?'Course':'Heading',head==null?'—':degrees(head))+reading(speedLabel,speed)+`<button class="helmToggle" data-action="nav" title="Navigation and chart rotation" aria-label="Navigation settings">${icon(runner?'runner':mode?'boat':'compass')} ${name} ${icon('down')}</button>`:reading('Chart only','No position');
 display._mode=modeKey;
 steering(t,p);
 if(tab==='storage')Cargo.updatePosition(p);
 const vessel=b&&Number.isFinite(live?.vessel?.yaw)?{...b,yaw:live.vessel.yaw}:b;
 chart.set({theme,explore:theme==='helm'&&panelView?.name==='explore',speed:readingNow?.smooth,sampleAt:live?.at,session:live?.session,fast:!!live?.seq,player:player(),boat:vessel,navigation:p,driving:mode,runner,target:t,ports,selected:selection,active:new Set(active.map(q=>destination(q)?.name)),trail,marks:book.marks,options,hide,cells:data?.cells});
 if(theme==='helm'&&tab==='chart'&&!layout.editing)onboard.tick(shipState());
 const back=$('#boatLocation');
 if(back&&p&&b){
  back.textContent=across(b,player())?'Via gate':lengthText(meters(b,player()))+' · '+bearing(b,player());
 }
 $$('[data-dist]').forEach(n=>n.textContent=distance(site(n.dataset.dist)));
 $$('[data-bearing]:not(.wkHomeArrow)').forEach(n=>n.textContent=bearing(site(n.dataset.bearing)));
}
function render(){
 const overviewMode=tab==='chart'&&!selection&&!detail&&panelView&&!layout.editing?panelView.name:'';
 layout.transition(overviewMode,paintDashboard);
}
function paintDashboard(){
 rebuild();status();rail();tankStatus();
 if(tab==='storage'){
  Cargo.render({el:$('#storage'),inventory,position:navigation(),savedAt:data?.savedAt,onLocate:focusBox,...storageRequest});
  storageRequest=null;
 }
 hud();
 if(tab==='quests')questPage();if(tab==='book')logPage();if(tab==='humans')humansPage();
}
function switchTab(name){
 tab=name;closePop();pinning(false);for(let n of ['chart','quests','storage','book','humans'])$('#'+n).hidden=n!==name;
 $$('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===name));
 pageQuery='';if(name==='chart')chart.resize();render();
}
function showPlace(id,focus=true,q=''){
 selection=id;detail=q;switchTab('chart');$('#rail').scrollTop=0;$('#chart').scrollTop=0;
 if(focus&&site(id))chart.route(navigation(),site(id));
}
function showQuest(name){const q=journal.find(j=>j.name===name);if(q)showPlace(destination(q)?.name||'',true,q.name)}
function overview(){selection=detail='';$('#rail').scrollTop=0;render()}
function meter(k,name,value,max,unit,low,label){
 const has=Number.isFinite(value),pct=has&&max?Math.max(0,Math.min(100,value/max*100)):0;
 return `<div class="meter"><div class="between"><span class="row">${icon(k)}${name}<em>${label}</em></span><b class="${!has?'dim':low?'gold':'mint'}">${has?value.toFixed(unit==='L'?1:2):'—'} <small>${max?'/ '+max.toLocaleString('en-US')+' ':''}${unit}</small></b></div>${max?`<div class="track ${low?'gold':'mint'}"><div style="width:${pct}%"></div></div>`:''}</div>`
}
const distTag=p=>p?`<span class="mono" data-dist="${esc(placeKey(p))}">${distance(p)}</span>`:'';
function questRow(q,showTasks=false){
 const p=destination(q);
 return `<button class="questrow" data-quest="${esc(q.name)}"><span class="tile gold">${icon('flag')}</span><span class="sub"><strong>${esc(q.name)}</strong><small>${esc(p?.name||'View journal')}</small>${showTasks===true?counters(q):''}</span>${distTag(p)}</button>`
}
const trackBtn=p=>!p?'':`<button class="primary fill" data-track="${esc(placeKey(p))}">${icon(target()===p?'close':'route')}${target()===p?'Clear route':'Set course'}</button>`;
function navInfo(p){
 if(!p)return '';
 return `<div class="coords">${reading('Grid',strXY(p))}${reading('Distance',distTag(p))}${reading('Bearing',`<span data-bearing="${esc(placeKey(p))}">${bearing(p)}</span>`)}</div>${across(p)?'<p class="gap">Use the Transfer Gate at Lazarus to travel between regions.</p>':''}`
}
let shipPage='items';
const dashNames={sailing:'Sailing',aboard:'Aboard',explore:'Explore'};
const field=makeField({icon,esc,distTag,questRow});
const onboard=makeOnboard({icon,esc,openDeck:focusBox});
const shipState=()=>({inventory,data,live,manifest,inventoryPose,shipPage});
const instrumentState=()=>({readingNow,nav:navigation(),player:player(),boat:boat(),target:target(),live,data,limits,navMode,stored:vesselStored()});
field.bind();
onboard.bind(()=>{rail();tankStatus()});
const layout=makeLayouts({$,get,icon,theme:()=>theme,hasPins:()=>active.some(q=>pinned.has(q.id)),notify:toast,render,header:viewHeader,names:dashNames,redrawMap:()=>chart.redrawNow?.()});
function viewHeader(mode){
 const basis=panelView?.basis||'Auto';
 return `<div class="dashView"><div class="between"><h2>${icon(mode==='sailing'?'compass':mode==='aboard'?'boat':'pin')}${dashNames[mode]}</h2>
 <span class="eyebrow">${basis==='Estimated'?'Auto · estimated':basis}</span><button class="editLayout" data-layout="edit" title="Edit ${dashNames[mode]} layout">${icon('layout')}Edit layout</button></div>
 <div class="dashButtons" role="group" aria-label="Dashboard view">${Object.entries({auto:'Auto',...dashNames}).map(([key,name])=>`<button data-dashboard="${key}" aria-pressed="${viewMode===key}">${name}</button>`).join('')}</div></div>`
}
function tallyLine(items){
 return items.map(item=>`<div class="stockLine">${ItemIcons.render(item.name)}<span>${esc(item.name)}</span><b>${item.count.toLocaleString('en-US')}</b></div>`).join('');
}
function capacityLine(pack){
 const {label,pct}=Dashboard.capacity(pack);
 return `<div class="dashCapacity"><small>${label}</small>${pct===null?'':`<div class="track ${pct>=90?'gold':'mint'}"><div style="width:${pct}%"></div></div>`}</div>`;
}
function packPanel(){
 const pack=inventory?.pack,items=inventory?.backpack;
 return `<div class="panel cargoPanel packPanel"><div class="between"><h2>Backpack <em class="sourceTag ${pack?.live?'mint':''}">${pack?.live?'Live':items?'Saved':''}</em></h2>
 <button class="sectionlink" data-cargo="carried">View all ${icon('arrow')}</button></div>
 ${items?capacityLine(pack):''}<div class="stockScroll" id="packRows">${items?.length?tallyLine(items):`<p>${items?'Backpack empty':'Waiting for backpack data'}</p>`}</div></div>`;
}
function shipPanel(){
 const ships=inventory?.boxes?.filter(b=>b.aboard===true)||[];
 const fresh=ships.filter(b=>b.live).length;
 const items=new Map();
 for(const b of ships)for(const row of b.items){
  const item=items.get(row.id)||{...row,count:0};item.count+=row.count;items.set(row.id,item);
 }
 const source=!ships.length?'':fresh===ships.length?'Live':fresh?fresh+' / '+ships.length+' live':'Saved';
 const sorted=[...items.values()].sort((a,b)=>a.name.localeCompare(b.name));
 return `<div class="panel cargoPanel shipPanel"><div class="between"><h2>Ship storage <em class="sourceTag ${fresh&&fresh===ships.length?'mint':''}">${source}</em></h2>
 <button class="sectionlink" data-cargo="ship">Search ${icon('search')}</button></div>
 <div class="shipTabs" role="group" aria-label="Onboard storage"><button data-stow="items" aria-pressed="${shipPage==='items'}">Items ${sorted.length}</button>
 <button data-stow="boxes" aria-pressed="${shipPage==='boxes'}">Boxes ${ships.length}</button></div>
 <div class="stockScroll" id="shipRows">${!ships.length?'<p>No boxes detected aboard.</p>':shipPage==='items'?tallyLine(sorted)||'<p>Boxes empty.</p>':
 ships.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(b=>`<div class="shipBoxRow"><button class="dashBox" data-cargo="ship" data-box="${esc(b.id)}"><div><strong>${esc(b.name)}</strong>${b.location?'<small>'+esc(b.location)+'</small>':''}
 <span class="sourceTag ${b.live?'mint':''}">${b.estimatedAboard?'<span title="Estimated from the box’s position on deck">Est. aboard · </span>':''}${b.live?'Live':'Saved'}</span></div>${capacityLine(b)}</button><button class="shipLocate" data-locate-box="${esc(b.id)}" title="Locate on ship" aria-label="Locate ${esc(b.name)} on ship">${icon('focus')}Locate</button></div>`).join('')}</div></div>`;
}
function exploration(){
 const p=player(),b=boat();
 return `<div class="panel homePanel"><h3>Return to ship</h3>${p&&b?`<button class="between" data-action="showBoat">
 <strong class="mono" id="boatLocation">${across(b,p)?'Via gate':lengthText(meters(b,p))+' · '+bearing(b,p)}</strong><span class="sectionlink">Show both ${icon('route')}</span>
 </button>`:'<p>Waiting for boat position</p>'}</div>`;
}
let nearbyOrigin=null;
function nearby(){
 nearbyOrigin=navigation();
 if(!nearbyOrigin)return theme==='helm'?field.nearby({}):'';
 const local=fixed.filter(p=>!across(p)&&!hide.has(p.cat)&&!['Node','Gyro'].includes(p.cat)).sort((a,b)=>meters(a)-meters(b)).slice(0,3);
 if(theme==='helm')return field.nearby({local});
 if(!navigation()||!local.length)return '';
 return `<div class="panel nearPanel"><h3>Nearby locations</h3>${local.map(p=>`<button class="between" data-place="${esc(placeKey(p))}"><span>${esc(p.name)}</span>${distTag(p)}</button>`).join('')}</div>`;
}
function voyagePanel(){return `<div class="panel voyagePanel"><div class="between"><h3>Voyage record</h3><button class="sectionlink" data-tab="book">Logbook ${icon('arrow')}</button></div><div class="between gap">${reading('Level',data?.level??'—')}${reading('Security',data?.security??'—')}${reading('Play time',playtime())}</div></div>`;}
function rail(){
 if(layout.locked)return;
 const r=$('#rail'),t=target(),q=journal.find(j=>j.name===detail),p=site(selection);
 const mode=layout.editing||panelView?.name||'sailing';
 const main=$('#chart'),helm=theme==='helm';
 const custom=!q&&!p&&(layout.enabled(mode)||helm&&(!!live||!waitingForSave()));
 main.classList.toggle('helmInstruments',helm&&custom&&layout.has(mode,'gauges'));
 main.classList.toggle('helmGuidance',helm&&custom&&layout.has(mode,'route'));
 if(!custom)layout.clear();
 main.classList.toggle('onShip',!custom&&mode==='aboard'&&!q&&!p);
 main.classList.toggle('exploring',!custom&&mode==='explore'&&!q&&!p);
 const scrolls=['#packRows','#shipRows'].map(id=>[id,$(id)?.scrollTop||0]);
 const prev=r.scrollTop,focus=document.activeElement,a=focus?.selectionStart,z=focus?.selectionEnd,input=['note','packSearch','shipSearch','packSort'].includes(focus?.id)?focus.id:'';
 if(q||p){
  const name=q?.name||p.name,mark=book.marks[selection]||{};
  const note=q?book.qnotes[q.noteKey]:mark.note;
  r.innerHTML=`<div class="panel"><button class="back" data-action="back">${icon('back')}Overview</button>
   <div class="row eyebrow ${q?'gold':'mint'}">${icon(q?'flag':'pin')}${q?(q.status==='Guide'?'Quest guide':esc(pretty(q.status))+(gameQuests?' · Live':' · Saved')):p.cat}</div>
   <h2 class="gap" style="font-size:23px">${esc(name)}</h2>
   ${q?pinControl(q):p.discovered?'<div class="mint gap0">Discovered in game</div>':''}
   ${q&&p?`<button class="sectionlink gap0" data-place="${esc(placeKey(p))}">${icon('pin')}${esc(p.name)}${icon('arrow')}</button>`:''}
   ${p?.boxId&&boxById(p.boxId)?.aboard===true?`<button class="sectionlink gap0" data-locate-box="${esc(p.boxId)}">${icon('focus')}Locate on ship</button>`:''}
   ${!q&&p.hint?`<p class="gap0">${esc(p.hint)}</p>`:''}${navInfo(p)}
   ${p?`<div class="row gap">${trackBtn(p)}<button class="secondary" data-action="locate">${icon('focus')}Center</button></div>`:''}
   ${q?'':`<div class="gap"><label class="check"><input type="checkbox" data-mark="visited" ${mark.visited?'checked':''}>Visited</label><label class="check"><input type="checkbox" data-mark="cleared" ${mark.cleared?'checked':''}>Loot cleared</label></div>`}
   ${q?.id?`<div class="gap2 between"><h3>Objectives</h3><span class="eyebrow">${gameQuests?'Live':'Last save'}</span></div>${counters(q)||'<p class="sm gap0">No numbered progress reported for this quest.</p>'}`:''}
   ${q?.guide?`<div class="gap2 between"><h3>My checklist</h3><span class="eyebrow">Manual</span></div><div class="gap0">${q.guide[2].map((s,i)=>`<label class="check"><input type="checkbox" data-step="${i}" ${book.steps[name]?.[i]?'checked':''}>${esc(s)}</label>`).join('')}</div>`:''}
   ${q?.guide?'<p class="sm gap0">Guide steps are separate from the game’s objective counters.</p>':''}
   ${q?.id?.endsWith('HabitatCommittee')?'<p class="sm gap0">Guide match inferred from the Habitat Committee quest ID.</p>':''}
   <h3 class="gap2">Notes</h3><textarea id="note" maxlength="3000" placeholder="Leave yourself a reminder…" class="gap0">${esc(note)}</textarea><div class="sm dim gap0">Saved locally as you type</div>
   ${p?.cat==='Pin'?'<button class="secondary gap" data-action="removePin" aria-keyshortcuts="Delete" title="Delete selected pin (Delete)">Delete pin</button>':''}
   ${!q?active.filter(j=>destination(j)===p).map(questRow).join(''):''}</div>`;
 }else if(helm&&custom){
  const s=instrumentState(),ship=shipState();
  layout.attach(mode,{
   gauges:()=>instruments.gauges(s),tanks:()=>instruments.tanks(s),
   return:()=>instruments.home(s),route:()=>instruments.course(s),
   locator:()=>onboard.locator(ship),ship:()=>onboard.storage(ship),
   pack:()=>field.pack({inventory}),nearby,
   quests:()=>field.quests({active,pinned,trackedId:active.find(j=>t&&destination(j)===t)?.id,showPinned:layout.has(mode,'pinned')}),
   pinned:()=>pinnedPanel()||'<div class="panel"><h3>Pinned quests</h3><p class="gap0">Open a quest and choose Pin to chart.</p></div>',
   voyage:voyagePanel,humans:humanPanel,reserves:reservePanel
  });
 }else{
  const routeHTML=t?`<div class="panel coursePanel"><div class="between"><span class="eyebrow gold">Course set</span><button class="sm dim" data-track="${esc(placeKey(t))}">Clear ${icon('close')}</button></div><button class="gap0" data-place="${esc(placeKey(t))}"><h2>${esc(t.name)}</h2></button><div class="row gap0 gold">${distTag(t)} · <span class="mono" data-bearing="${esc(placeKey(t))}">${bearing(t)}</span></div></div>`:'';
  const showPinned=!custom||layout.has(mode,'pinned');
  const activeQuestsHTML=`<div class="panel activePanel"><div class="between"><h2>Active quests</h2><button class="sectionlink" data-tab="quests">View all ${icon('arrow')}</button></div>
   <div class="gap0">${active.filter(q=>!showPinned||!pinned.has(q.id)).map(q=>questRow(q,custom||mode==='explore')).join('')||(active.length?'All quests pinned.':'<p class="gap">No active quests found. Open Quests to browse the guides.</p>')}</div></div>
   `;
  const voyageHTML=voyagePanel();
  const tanksHTML='<div class="panel" id="tanks"></div>';
  if(!custom&&!live&&waitingForSave()){
   r.innerHTML=viewHeader(mode)+`<div class="panel">
    <img class="hero" src="ship.svg" alt="">
    <h2 class="row mint">${icon('save')}Waiting for your first save</h2>
    <p class="gap0">${firstSaveHelp()}</p>
    <p class="gap">With live tracking enabled, your position can appear before your first save.</p>
    <button class="secondary gap" data-action="sync">${icon('signal')}Game connection</button>
   </div>`+routeHTML;
  }else if(custom){
   const empty=(title,message)=>`<div class="panel"><h3>${title}</h3><p class="gap0">${message}</p></div>`;
   layout.attach(mode,{
    pack:packPanel,ship:shipPanel,tanks:()=>tanksHTML,return:exploration,
    quests:()=>activeQuestsHTML,voyage:()=>voyageHTML,humans:humanPanel,reserves:reservePanel,
    nearby:()=>nearby()||empty('Nearby locations','Waiting for your position.'),
    pinned:()=>pinnedPanel()||empty('Pinned quests','Open a quest and choose Pin to chart.'),
    route:()=>routeHTML||empty('Current course','Select a destination on the chart to set a course.')
   });
  }else r.innerHTML=viewHeader(mode)+(mode==='explore'?
   `<div class="exploreGrid"><div class="exploreNav">${exploration()}${routeHTML}${nearby()}${tanksHTML}${voyageHTML}</div><div class="explorePack">${packPanel()}${pinnedPanel()}${activeQuestsHTML}</div></div>`:
   routeHTML+(mode==='aboard'?packPanel()+shipPanel():'')+tanksHTML+pinnedPanel()+(mode==='sailing'?nearby():'')+activeQuestsHTML+voyageHTML);
 }
 if(input){
  const next=$('#'+input);
  if(next){next.focus({preventScroll:true});next.setSelectionRange?.(a,z)}
 }
 for(const [id,top] of scrolls)if($(id))$(id).scrollTop=top;
 r.scrollTop=prev;
}
function playtime(){return data?.playtime==null?'—':Math.floor(data.playtime/3600)+'h '+Math.floor(data.playtime/60%60)+'m'}

function pageHeader(title,sub,filters,current){
 const heading=`<div class="between"><div><h1>${title}</h1><p class="gap0">${sub}</p></div><input class="box" type="search" aria-label="Search ${title}" id="${tab}Search" placeholder="Search ${title.toLowerCase()}" value="${esc(pageQuery)}"></div>`;
 if(!filters)return heading;
 return heading+`<div class="seg gap2">${filters.map(([k,label])=>`<button data-filter="${k}" class="${k===current?'on':''}">${label}</button>`).join('')}</div>`
}
function questPage(){
 const count=journal.filter(isDone).length,others=journal.filter(q=>q.id&&!isDone(q)&&!isActive(q)).length;
 const f=[['active','Active · '+active.length],['done','Completed · '+count],...(others?[['other','Other · '+others]]:[]),['guides','All guides · '+MISSIONS.length]];
 if(!others&&qFilter==='other')qFilter='active';
 $('#quests').innerHTML=`<div class="wrap">${pageHeader('Quests',gameQuests?'Live quest progress':slot?'Progress from '+slot.label+' · '+saveStamp():'Waiting for your first save',f,qFilter)}
 <p class="gap sm">${qFilter==='guides'?'Browse suggested routes. This section can reveal future objectives.':'Select a quest to open its route and personal checklist.'}</p>
 <div class="list gap">${journal.filter(q=>qFilter==='guides'?q.guide:qFilter==='done'?isDone(q):qFilter==='active'?isActive(q):q.id&&!isDone(q)&&!isActive(q)).map(q=>{
   const p=destination(q);
   return `<button class="entry" data-quest="${esc(q.name)}"><span class="tile ${isDone(q)?'mint':isActive(q)?'gold':''}">${icon(isDone(q)?'tick':'flag')}</span><span><h3>${pinned.has(q.id)?'★ ':''}${esc(q.name)}</h3><small>${esc(p?.name||(q.guide?'See journal for marker':'No linked location'))}</small>${counters(q)}</span>${distTag(p)}<span class="badge">${esc(pretty(q.status))}</span>${icon('arrow')}</button>`
 }).join('')}<p class="blank" hidden>No matching quests. Check another tab or clear the search.</p></div></div>`;filterPage();
}
// Saved modules describe what is stored aboard, regardless of hose or cable
// connections. Live vessel gauges and low-level alerts stay independent.
const reserveTypes={
 diesel:{name:'Diesel',icon:'drop',unit:'L',sizes:['Small cans','Barrels','Tanks','Extra-large tanks']},
 battery:{name:'Battery',icon:'battery',unit:'kWh',sizes:['Small batteries','Standard batteries','Large batteries']},
 petrol:{name:'Petrol',icon:'drop',unit:'L',sizes:['Small cans','Barrels','Tanks','Extra-large tanks']}
};
function reserveAmount(key,value){
 if(value==null)return '—';
 const power=key==='battery',n=power?value/1000:value;
 const places=power?3:1,minimum=power ? 0.001 : 0.1;
 const number=n>0&&n<minimum?'&lt;'+minimum:n.toLocaleString('en-US',{maximumFractionDigits:places});
 return number+' '+reserveTypes[key].unit;
}
function reserveTotal(key,r){
 if(r.total===null)return r.partial?'Unknown':'No match';
 return (r.partial?'Subtotal · ':'')+reserveAmount(key,r.total);
}
function reserveWarning(key,r){
 if(!r.partial)return '';
 const first=Helm.reserveSizes[key].indexOf(r.min);
 const absent=r.groups.slice(first).filter(g=>g.missing).map(g=>{
  const unit=key==='battery'?{portable:'small battery',battery:'standard battery',large:'large battery'}[g.kind]:
   {portable:'small can',barrel:'barrel',container:'tank',large:'extra-large tank'}[g.kind];
  return g.missing+' '+(g.missing===1?unit:unit.endsWith('y')?unit.slice(0,-1)+'ies':unit+'s');
 });
 if(r.includeMain&&r.main===null)absent.unshift(key==='diesel'?'built-in tank':'built-in battery');
 const issue=absent.length?'No recorded amount for '+absent.join(', ')+'.':'Some storage could not be verified.';
 const extra=absent.length&&r.unverified?' Some other storage could not be verified.':'';
 return reserveTypes[key].name+' — '+issue+extra+' Only verified amounts are counted.';
}
// Keep the fill inside the illustration. Hatching means no usable scale.
// A minimum or maximum should only be displayed at an actual endpoint.
function reserveGauge(key,r){
 const battery=key==='battery',ratio=r.fill;
 const percent=ratio==null?'':ratio===0?'0%':ratio===1?'100%':
  ratio<.01?'&lt;1%':ratio>.99?'&gt;99%':Math.round(100*ratio)+'%';
 const rating=percent?'of '+reserveAmount(key,r.capacity)+' rated':'';
 const hint=percent?percent+' '+rating:r.partial?'Incomplete readings. Fill unavailable.':
  r.total==null?'No selected storage.':'Rated capacity unavailable for this selection.';
 const liquid=ratio==null?
  '<path d="M9 13l4-4m-4 10L19 9M9 25L23 11M15 25l8-8m-2 8 2-2" opacity=".45"/>':
  `<rect class="wkFill" x="8" y="${26-18*ratio}" width="16" height="${18*ratio}" fill="currentColor" stroke="none"/>`;
 const body=battery?
  '<path d="M12 5V2h8v3M6 5h20v24H6z"/><path d="M8 12.5h16M8 17h16M8 21.5h16" stroke="#09232c" stroke-width="1.6"/>':
  '<path d="M12 5V2h8v3M6 9Q6 5 11 5h10q5 0 5 4v16q0 4-5 4H11q-5 0-5-4zM6 11h-2m2 12h-2M26 11h2m-2 12h2"/><path d="M19 12h5m-3 5h3m-5 5h5" stroke="#09232c"/>';
 const glyph=`<svg class="wkStorageGauge" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">${liquid}${body}</svg>`;
 return {glyph,percent,hint,rating};
}
let liveExtras=null,extrasKey='',extrasData=null;
function updateExtras(){
 const raw=useLive()&&currentSnapshot()&&manifest?.boat&&inventory?.boxMatch===true&&
  live?.player&&live.boat&&Math.hypot(live.player.x-live.boat.x,live.player.y-live.boat.y)<=2.5&&
  Dashboard.fresh(manifest,live,Date.now())?.reserves;
 const key=raw?JSON.stringify(raw):'';
 if(key===extrasKey&&data===extrasData)return false;
 extrasKey=key;extrasData=data;
 const previous=liveExtras;
 liveExtras=raw?Helm.liveReserves(raw,data?.reserves,data?.build):null;
 return previous!==liveExtras;
}
function reserveDisplay(){
 const snapshot=liveExtras||data?.reserves;
 // The live position feed can redraw the gauges many times per second.
 // Format both views just once per snapshot or change to the shared filters.
 if(storedView&&storedView.snapshot===snapshot&&storedView.data===data&&storedView.slot===slot&&storedView.problem===problem&&
    storedView.filters===reserveFilters)return storedView;
 const levels=Helm.reserves(snapshot,reserveFilters,data?.build);
 const keys=Object.keys(reserveTypes).filter(k=>k!=='petrol'||snapshot?.petrol?.length||snapshot?.partial?.petrol);
 const filtered=keys.some(k=>reserveFilters?.[k+'Main']===false||
  (levels&&levels[k].min!==Helm.reserveSizes[k][0]));
 const empty=data?'Could not verify storage on this boat.':'Load a save to see fuel and power stored aboard.';
 const mixed=liveExtras&&(levels.diesel.includeMain||levels.battery.includeMain);
 const stamp=liveExtras?(mixed?'Live extras · Boat saved':'Live extras'):(problem?'Last good save · ':'')+saveStamp();
 const filter=`<button class="sectionlink" data-action="reserveOptions">${filtered?'Filtered':'Filters'} ${icon('arrow')}</button>`;
 const rows=[],summary=[];
 if(levels)for(const key of keys){
  const r=levels[key],type=reserveTypes[key],parts=[];
  const warning=reserveWarning(key,r),g=reserveGauge(key,r);
  const pct=g.percent?'<em class="wkPct">'+g.percent+'</em>':'';
  const warn=warning?`<button class="wkReserveWarn" data-reserve-key="${key}" data-action="reserveOptions"
    title="${esc(warning)}" aria-label="${esc(warning)} Show details">${icon('warn')}</button>`:'';
  if(r.includeMain)parts.push((liveExtras?'Saved boat ':'Boat ')+reserveAmount(key,r.main));
  if(r.count>r.missing){
   const n=r.count-r.missing;
   parts.push(n+' '+(key==='petrol'?(n===1?'unit':'units'):(n===1?'extra':'extras'))+' '+reserveAmount(key,r.extra));
  }
  else parts.push(r.partial?'Storage unverified':'No extras');
  rows.push(`<div class="wkReserveRow" data-resource="${key}">
    <div class="between"><b title="${g.hint}">${g.glyph}${type.name}${pct}${warn}</b><strong>${reserveTotal(key,r)}</strong></div>
    <small>${g.rating?'Rated '+reserveAmount(key,r.capacity)+' &middot; ':''}${parts.join(' · ')}</small></div>`);
  const boat=key==='petrol'?'—':r.includeMain?reserveAmount(key,r.main):'Off';
  const total=reserveTotal(key,r);
  summary.push(`<button class="wkStoredRow" data-resource="${key}" data-reserve-key="${key}" data-action="reserveOptions"
    title="${g.hint} ${esc(warning||'Show storage breakdown and filters')}" aria-label="${type.name}. Boat ${boat}. ${reserveTotal(key,r)}. ${g.hint} ${esc(warning)} Show details">
    <span>${g.glyph}<span>${type.name}${warning?icon('warn'):''}${pct}</span></span><span>${boat}</span><strong>${total}${g.rating?'<small>'+g.rating+'</small>':''}</strong></button>`);
 }
 const panel=`<div class="panel wkReserves">
  <div class="between"><h3>Reserves</h3>${filter}</div>
  ${levels?rows.join('')+`<small class="wkReserveTime">${stamp}</small>`:`<p class="gap">${empty}</p>`}
 </div>`;
 const stored=`<div class="wkStored" role="group" aria-label="${liveExtras?stamp:'Saved reserves'}">
  <div class="wkStoredHead"><span title="${esc(mixed?stamp+' · '+saveStamp():stamp)}">${levels?stamp:'Saved reserves'}</span>${filter}</div>
  ${levels?`<div class="wkStoredRow wkStoredLabels"><span>Resource</span><span>Boat</span><span>${mixed?'Est. total':filtered?'Selected':'Total aboard'}</span></div>${summary.join('')}`:`<p>${empty}</p>`}
 </div>`;
 return storedView={snapshot,data,slot,problem,filters:reserveFilters,stored,panel};
}
function reservePanel(){return reserveDisplay().panel}
function selectVesselView(reserves){
 if(showVesselReserves===reserves)return;
 showVesselReserves=reserves;
 set('vesselReserves',reserves);
 tankStatus();
}
function vesselStored(){return showVesselReserves?reserveDisplay().stored:''}
function reserveOptions(trigger){
 const source=trigger?.closest?.('#tanks')?'#tanks':'.wkReserves';
 const selected=trigger?.dataset?.reserveKey;
 const snapshot=liveExtras||data?.reserves,keys=Object.keys(reserveTypes);
 const initial=Helm.reserves(snapshot||{},reserveFilters);
 const fields=keys.map(key=>{
  const type=reserveTypes[key],r=initial[key];
  const options=Helm.reserveSizes[key].map((kind,i)=>{
   const label=!i?'All sizes':type.sizes[i]+(i===type.sizes.length-1?' only':' and larger');
   return `<option value="${kind}"${kind===r.min?' selected':''}>${label}</option>`;
  }).join('');
  return `<section class="wkReserveFilter">
   <div class="between"><label for="${key}Size">${icon(type.icon)}${type.name}</label><strong id="${key}Preview"></strong></div>
   <select id="${key}Size" aria-label="Minimum ${type.name.toLowerCase()} storage size" class="box">${options}</select>
   ${key==='petrol'?'':`<label class="check"><input type="checkbox" id="${key}Main" ${r.includeMain?'checked':''}>Include built-in ${key==='diesel'?'tank':'battery'}</label>`}
   <div id="${key}Groups" class="wkReserveGroups"></div><div class="wkReserveIssue" id="${key}Issue"></div></section>`;
 }).join('');
 modal('Reserve filters',`<p class="gap0">Choose the smallest attached units to count. Size follows the type of storage, even when nearly empty.</p>
  <form id="reserveForm">${fields}
   <p class="sm gap">${liveExtras?'Live extras at opening. Totals including built-in storage use the saved boat estimate from ':''}${snapshot?esc([slot?.label,saveStamp()].filter(Boolean).join(' · '))+'.':'No verified save loaded.'}
   Fill uses rated capacity for supported storage in this build. Stripes mean fill is unknown. Unread amounts are excluded from subtotals.</p>
   <button type="submit" class="primary gap">Apply filters</button>
  </form>`);
 const read=()=>({
  diesel:$('#dieselSize').value,battery:$('#batterySize').value,petrol:$('#petrolSize').value,
  dieselMain:$('#dieselMain').checked,batteryMain:$('#batteryMain').checked
 });
 const preview=()=>{
  const levels=Helm.reserves(snapshot,read());
  if(!levels)return;
  for(const key of keys){
   const r=levels[key];
   $('#'+key+'Preview').innerHTML=reserveTotal(key,r);
   $('#'+key+'Issue').textContent=reserveWarning(key,r);
   $('#'+key+'Groups').innerHTML=r.groups.map((g,i)=>{
    if(!g.count)return '';
    const off=i<Helm.reserveSizes[key].indexOf(r.min);
    const value=g.missing===g.count?'Unknown':reserveAmount(key,g.amount)+(g.missing?' + unknown':'');
    return `<div class="between"><span>${reserveTypes[key].sizes[i]} × ${g.count}</span><span>${off?'Excluded':value}</span></div>`;
   }).join('');
  }
 };
 $('#reserveForm').onchange=preview;
 preview();
 if(keys.includes(selected))$('#'+selected+'Size').focus();
 $('#reserveForm').onsubmit=e=>{
  e.preventDefault();reserveFilters=read();set('reserveFilters',reserveFilters);
  $('#dialog').close();rail();tankStatus();
  $(source+' [data-action="reserveOptions"]')?.focus({preventScroll:true});
 };
}

// Saved human records. Pod and human numbers are labels for this snapshot only.
const humanScoreNames = [
 ['lifeExpectancy','Life expectancy'],['intellect','Intellect'],['strength','Strength'],['height','Height'],
 ['weight','Weight'],['empathy','Empathy'],['patience','Patience'],['discipline','Discipline'],
 ['adaptability','Adaptability'],['communication','Communication'],['creativity','Creativity'],['focus','Focus'],
 ['leadership','Leadership'],['logic','Logic'],['starChild','Star Child'],['wisdom','Wisdom']
];
const humanNumber=n=>String(n).padStart(2,'0');
const humanSymbols={
 seed:'<circle cx="24" cy="36" r="9" fill="currentColor" fill-opacity=".15"/><path d="M24 42v-9q-7 1-7-6 6-1 7 6 1-9 8-8 0 8-8 8"/>',
 grown:'<circle cx="24" cy="26" r="4.8"/><path d="M15 40v-3q1-5 9-5t9 5v3M19 43l2 8m8-8-2 8"/>',
 growing:'<ellipse cx="24" cy="35" rx="9" ry="13" stroke-dasharray="4 3"/><circle cx="24" cy="31" r="3"/><path d="M23 42c-6-4 2-9 4-4q1 4-4 4Z"/>',
 empty:'<path d="M19 35h10" stroke-dasharray="3 2"/>',
 unknown:'<path d="M20 31a4 4 0 1 1 6 3l-2 2v1m0 4v1"/>'
};
function humanPodDrawing(status){
 return `<svg class="wkPodArt" viewBox="0 0 48 70" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.6" aria-hidden="true">
 <path opacity=".6" d="M4 17h4m-4 7h3m-3 7h4m-4 7h3m-3 7h4m-4 7h3M41 18h3v31h-3"/>
 <path fill="currentColor" fill-opacity=".08" d="M15 6h18l6 9v39l-6 9H15l-6-9V15Z"/>
 <path d="M10 15h28M10 54h28M19 10h10M18 59h12M14 64v3h20v-3"/>
 ${humanSymbols[status]}</svg>`;
}
function humanMark(delivered){
 const symbol=delivered?
  '<circle cx="30" cy="30" r="13"/><path d="M26 18c7 6-3 9 5 13s-4 4 0 11M18 24c-14 13-10 21 6 16s33-25 21-24l-7 1"/><circle cx="45" cy="26" r="2.5" fill="currentColor"/>':
  '<circle cx="30" cy="24" r="7"/><path d="M17 43v-3c0-11 26-11 26 0v3M17 16h-3v5m29-5h3v5M17 46h-3v-5m29 5h3v-5"/>';
 return `<svg class="wkHumanArt" viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="30" cy="30" r="27" stroke-dasharray="2 4" opacity=".55"/><circle cx="30" cy="30" r="24" fill="currentColor" fill-opacity=".06" opacity=".45"/>${symbol}</svg>`;
}
function humanWarning(pod){
 return ['seed','growing','grown'].includes(pod.status)&&
  (pod.powered===false||pod.chilled===false||pod.rackPowered===false);
}
function humanAlert(pods){
 const alerts=pods.flatMap((p,i)=>{
  if(!humanWarning(p))return [];
  const reasons=[p.chilled===false?'unchilled seed':'',p.powered===false?'no power':'',
    p.rackPowered===false?'rack unpowered':''].filter(Boolean);
  return ['Pod '+humanNumber(i+1)+' · '+reasons.join(' · ')];
 });
 if(alerts.length<=1)return alerts[0]||'';
 return alerts.length+' pods need attention';
}
function humanSummary(h){
 const pods=h?.pods||[],people=h?.people||[];
 const unresolved=h?.podsIncomplete===true||pods.some(p=>p.status==='unknown');
 const coolingUnknown=unresolved||pods.some(p=>['seed','growing'].includes(p.status)&&p.chilled==null);
 const history=!!h&&h.historyAvailable!==false;
 return {
  growing:unresolved?null:pods.filter(p=>p.status==='growing').length,
  grown:unresolved?null:pods.filter(p=>p.status==='grown').length,
  chilled:coolingUnknown?null:pods.filter(p=>p.chilled===true).length,
  warm:pods.filter(p=>['seed','growing'].includes(p.status)&&p.chilled===false).length,
  delivered:history?people.filter(p=>p.status==='delivered').length:null,
  finished:history?people.filter(p=>p.status==='grown'||p.status==='delivered').length:null,
  seated:people.filter(p=>p.status==='delivered'&&p.committee).length,
  alert:humanAlert(pods)
 };
}
function humanTotal(n){
 return Number.isSafeInteger(n)&&n>=0?n:'—';
}
function humanSource(at,label,modified){
 const time=Number.isFinite(at)?'Saved '+stamp(at):Number.isFinite(modified)?'File modified '+stamp(modified):'Save time unknown';
 return [label,time].filter(Boolean).map(esc).join(' · ');
}
// Duration is the game's projection. Only the unit-speed conversion has
// been checked in game. Do not advance a saved timer using wall time.
function growthReading(pod){
 if(pod.status!=='growing'||!pod.growth)return null;
 const {duration,elapsed,speed}=pod.growth;
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(elapsed)||elapsed<0||elapsed>=duration)return null;
 const fraction=elapsed/duration,seconds=Math.round(duration-elapsed);
 const remaining=speed===1&&Number.isSafeInteger(seconds)&&seconds>0?
  Math.floor(seconds/60)+':'+humanNumber(seconds%60):null;
 return {percent:Math.min(99,Math.round(100*fraction)),remaining};
}
function growthPanelHint(pods){
 const seen=pods.map((pod,i)=>({pod,i,reading:growthReading(pod)})).filter(row=>row.reading);
 if(!seen.length)return '';
 const {pod,i,reading}=seen[0];
 return ['Pod '+humanNumber(i+1),pod.paused===true?'Paused':'',reading.percent+'%',
    reading.remaining?reading.remaining+' left at save':'',seen.length>1?'+'+(seen.length-1)+' more':''].filter(Boolean).join(' · ');
}
function growthDetails(pod,i){
 const g=pod.growth,reading=growthReading(pod);
 if(pod.status!=='growing'||!g)return '';
 const items=Array.isArray(g.processing)?g.processing.filter(Boolean).map(esc).join(', '):'';
 const scores=humanScoreNames.map(([k,name])=>{
  const v=g.stats?.[k];
  return Number.isFinite(v)?`<div><dt>${name}</dt><dd>${Number(v.toFixed(1))}</dd></div>`:'';
 }).join('');
 return `<div class="wkDevelopment">
 ${reading?`<div class="wkGrowthReading"><b>${reading.percent}%</b><progress aria-label="Pod ${humanNumber(i+1)} growth at save" max="100" value="${reading.percent}"></progress>
 ${reading.remaining?`<b>${reading.remaining} left at save</b>`:''}</div>`:''}
 ${items?`<small class="wkProcessing"><span>Processing</span> ${items}</small>`:''}
 ${scores?`<details data-human-details="pod-${i}"><summary>Current attributes</summary><dl>${scores}</dl></details>`:''}
 </div>`;
}
function humanPanel(){
 const h=data?.humans,s=humanSummary(h),hasPods=h?.pods.length>0;
 const measures=[['Growth started',hasPods?s.growing:null],['Grown in pod',hasPods?s.grown:null],['Delivery records',s.delivered]];
 const progress=growthPanelHint(h?.pods||[]);
 const hint=!data?'Load a save to see your humans.':
  !hasPods?'No pod readings in this save.':
  s.alert?s.alert:progress?progress:
  s.chilled===null?'Incomplete pod readings':
  s.chilled+' chilled '+(s.chilled===1?'seed':'seeds');
 return `<div class="panel wkHumanPanel">
 <div class="between"><h3>${icon('human')}Humans</h3><button class="sectionlink" data-action="openHumans">View all ${icon('arrow')}</button></div>
 <div class="wkPodCounts">${measures.map(([k,v])=>`<div><strong>${humanTotal(v)}</strong><span>${k}</span></div>`).join('')}</div>
 <div class="wkPanelHint ${s.alert?'gold':''}">${s.alert?icon('warn'):''}${hint}</div>
 <small>${h?.partial?'Partial data · ':''}${humanSource(data?.savedAt,slot?.label,slot?.at)}</small></div>`;
}
function humanPodCard(pod,i){
 const state=Object.hasOwn(humanSymbols,pod.status)?pod.status:'unknown';
 const chilled=pod.chilled===true?'Chilled seed':pod.chilled===false?'Unchilled seed':'Seed';
 const growing=state==='growing'&&pod.growth;
 const running=pod.paused===false&&pod.powered===true&&pod.rackPowered===true&&
  Number.isFinite(growing?.speed)&&growing.speed>0;
 const target=growing&&pod.growth.profession;
 const title={grown:'Grown human',seed:chilled,growing:target?esc(target):'Growth started',empty:'Empty',unknown:'Unknown'}[state];
 const label=(v,yes,no,missing)=>v===true?yes:v===false?no:missing;
 const info=[label(pod.rack,'In rack','Off rack','Rack unverified'),label(pod.powered,'Pod powered','No power','Power unknown')];
 if(state==='growing'&&typeof pod.chilled==='boolean')info.push(chilled);
 if((state==='seed'||state==='growing')&&pod.chilled==null)info.push('Cooling unknown');
 const rack=pod.rack===true?[label(pod.rackPowered,'Rack powered','Rack unpowered','Rack power unknown'),pod.paused===true?'Paused':''].filter(Boolean).join(' · '):'';
 const pos=pod.position;
 const grid=Number.isFinite(pos?.x)&&Number.isFinite(pos?.y)?pos.x.toFixed(2)+', '+pos.y.toFixed(2):'';
 const warm=pod.chilled===false&&Number.isFinite(pod.seedTimeLeft)&&pod.seedTimeLeft>=0;
 // Only a saved reading. No extrapolation from the PC's current time.
 const estimate=warm?(pod.seedTimeLeft===0?'0 min':pod.seedTimeLeft<60?'&lt;1 min':'≈ '+Math.round(pod.seedTimeLeft/60)+' min'):'';
 return `<div class="wkPod wkHumanItem" data-stage="${state}" data-warn="${humanWarning(pod)}">${humanPodDrawing(state)}
 <div class="wkPodBody"><div class="wkPodLabel"><span class="wkKicker">Pod ${humanNumber(i+1)}${target?' · Target profession':''}</span>
 ${growing?`<span class="wkGrowthState">${pod.paused===true?'Paused':running?'Growing':'Growth started'}</span>`:''}</div>
 <strong>${title}</strong>${growing?growthDetails(pod,i):''}
 <small>${info.join(' · ')}</small>${rack?`<small class="wkRack">${rack}</small>`:''}
 ${warm?`<small class="wkSeedTime" title="Saved TimeLeft value ${Number(pod.seedTimeLeft.toFixed(2))}">Seed timer ${estimate} at save*</small>`:''}
 ${grid?`<small class="wkGridPoint">${icon('pin')} ${grid}</small>`:''}</div></div>`;
}
const humanCommittees=new Map([['HAB_CARE','Habitat Care'],['GOV_AND_LOG','Governance & Logistics'],['DECK_OPS','Deck Operations']]);
function committeeTitle(name){
 return humanCommittees.get(name)||String(name).replaceAll('_',' ');
}
function humanDate(t){
 if(!Number.isSafeInteger(t)||t<=0||t>253402300799)return '';
 return `<time datetime="${new Date(t*1000).toISOString()}">${esc(stamp(t*1000))}</time>`;
}
function humanPersonCard(person,i,compact=false){
 const delivered=person.status==='delivered',seat=delivered&&person.committee;
 const pod=Number.isSafeInteger(person.pod)&&person.pod>0?'Pod '+humanNumber(person.pod):'';
 const status=delivered?'Delivered':person.status==='failed'?'Growth failed':
  person.status==='grown'?(pod?'Grown · '+pod:'Grown'):'Status unknown';
 const name='Human '+humanNumber(i+1);
 const stats=humanScoreNames.map(([key,label])=>{
   const score=person.stats?.[key];
   return Number.isFinite(score)?`<div><dt>${label}</dt><dd>${Number(score.toFixed(1))}</dd></div>`:'';
 }).join('');
 const times=[['Grown',humanDate(person.grownAt)],['Delivered',delivered&&humanDate(person.deliveredAt)]]
  .filter(([,t])=>t).map(([label,t])=>`<span>${label} ${t}</span>`).join('');
 const items=(person.consumed||[]).map(({name,count})=>`<span>${esc(name)} × ${humanTotal(count)}</span>`).join('');
 const role=person.profession?esc(person.profession):'';
 const assignment=seat?`<span class="wkAssignment">${esc(committeeTitle(seat.name))} · Seat ${humanNumber(seat.seat)}</span>`:'';
 const body=`${stats?`<dl>${stats}</dl>`:person.statsUnverified?'':'<small>No attributes recorded.</small>'}
 ${person.statsUnverified?'<small>Some attributes could not be verified.</small>':''}
 ${items?`<div class="wkConsumed"><span class="wkKicker">Used during growth</span>${items}</div>`:''}
 ${times?`<div class="wkHumanDates">${times}</div>`:''}`;
 return `<article class="wkPerson wkHumanItem" data-delivered="${delivered}" data-failed="${person.status==='failed'}">
 <div class="wkPersonTop">${humanMark(delivered)}<div><span class="wkKicker">${role?name:delivered?'Delivery record':'Growth record'}</span>
 <h3>${role||name}</h3>${assignment}</div><b>${status}</b></div>
 ${compact?`<details data-human-details="${i}"><summary>View attributes and dates</summary>${body}</details>`:body}</article>`;
}
const humanViews=['all','pods','delivered','committees'];
function humanGroups(rows,view){
 const bySeat=view==='committees',groups=new Map();
 for(const row of rows){
  const key=bySeat?row.p.committee?.name:row.p.deliveredAt;
  if(bySeat&&!key)continue;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 return [...groups].map(([key,group])=>{
  if(bySeat)group.sort((a,b)=>a.p.committee.seat-b.p.committee.seat);
  const title=bySeat?esc(committeeTitle(key)):humanDate(key)||'Delivery date unknown';
  const count=bySeat?(group.length===1?'seat recorded':'seats recorded'):(group.length===1?'delivery':'deliveries');
  return `<section class="wkHumanGroup"><div class="wkBatch"><h3>${title}</h3><span>${group.length} ${count}</span></div>
   <div class="wkPeople">${group.map(({p,i})=>humanPersonCard(p,i,true)).join('')}</div></section>`;
 }).join('');
}
function humanLog(h,view,at,stats={},label='',modified){
 const totals=[['Grown',stats.grown],['Delivered',stats.delivered],['Launches',stats.launches]];
 const counters=`<div class="wkGameTotals" aria-label="Game counters"><span>Game counters</span>${totals.map(([label,n])=>
  `<span>${label} <b>${humanTotal(n)}</b></span>`).join('')}</div>`;
 const summary=humanSource(at,label,modified);
 if(!h)return `<div class="wkHumans"><div class="wkHumanHead">${counters}<span>${summary}</span></div>
  <p class="wkHumanEmpty">No readable human records in this save.</p></div>`;
 const {pods,people}=h,s=humanSummary(h);
 const differences=[['grown',s.finished,stats.grown],['delivered',s.delivered,stats.delivered]]
  .filter(([,n,total])=>Number.isSafeInteger(n)&&Number.isSafeInteger(total)&&total>=0&&total!==n)
  .map(([k,n,total])=>k+' '+n+' (counter '+total+')');
 const rows=people.map((p,i)=>({p,i,at:p.deliveredAt||(view==='delivered'?0:p.grownAt)||0}))
  .filter(({p})=>view==='all'||p.status==='delivered')
  .sort((a,b)=>b.at-a.at);
 const records=view==='pods'?'':view==='all'?
  rows.map(({p,i})=>humanPersonCard(p,i,rows.length>2||Object.keys(p.stats||{}).filter(k=>Number.isFinite(p.stats[k])).length>8)).join(''):
  humanGroups(rows,view);
 const controls=[['all','Overview'],['pods','Pods · '+(h.podsIncomplete?'-':pods.length)],['delivered','Delivery records · '+humanTotal(s.delivered)]];
 if(s.seated||view==='committees')controls.push(['committees','Committees']);
 const buttons=controls.map(([id,label])=>`<button data-humans="${id}" aria-pressed="${id===view}">${label}</button>`).join('');
 const podStats=pods.length?`${humanTotal(s.growing)} started · ${humanTotal(s.grown)} grown · ${humanTotal(s.chilled)} chilled`:'';
 const warnings=[];
 if(s.warm)warnings.push(s.warm===1?'One seed was unchilled.':s.warm+' seeds were unchilled.');
 const off=pods.flatMap((p,i)=>p.powered===false&&humanWarning(p)?[humanNumber(i+1)]:[]);
 if(off.length)warnings.push((off.length===1?'Pod ':'Pods ')+off.join(', ')+(off.length===1?' was':' were')+' without power.');
 const racks=pods.filter(p=>p.rackPowered===false&&humanWarning(p)).length;
 if(racks)warnings.push(racks+(racks===1?' rack was unpowered.':' racks were unpowered.'));
 const seedEstimate=pods.some(p=>p.chilled===false&&Number.isFinite(p.seedTimeLeft)&&p.seedTimeLeft>=0);
 const heading=view==='delivered'?'Delivery history':view==='committees'?'Committee assignments':'Human records';
 const detail=view==='committees'?'Only confirmed seat assignments appear here.':
  view==='delivered'?'Grouped by saved delivery time. No launch times were verified.':'';
 return `<div class="wkHumans">
 <div class="wkHumanHead"><div class="wkHumanModes" role="group" aria-label="View humans">${buttons}</div>${counters}</div>
 ${h.partial?'<p class="wkHumanNote">Some readings could not be verified. Counts may be incomplete.</p>':''}
 ${differences.length?`<p class="wkDifference">Records in this save differ from game counters · ${differences.join(' · ')}</p>`:''}
 <div class="wkHumanGrid" data-view="${view}">
 ${view==='all'||view==='pods'?`<section class="wkPodSection"><div class="wkHumanTitle"><h2>Lazarus pods</h2><span>${podStats}</span></div>
 ${warnings.length?`<p class="wkHumanNote">${icon('warn')}<span>${warnings.join(' ')}</span></p>`:''}
 <div class="wkPodGrid">${pods.map((pod,i)=>({pod,i})).sort((a,b)=>Number(b.pod.status==='growing')-Number(a.pod.status==='growing')).map(({pod,i})=>humanPodCard(pod,i)).join('')||'<p class="wkHumanEmpty">No saved pods found.</p>'}</div>
 ${pods.some(growthReading)?'<p class="wkTimeNote">Progress and time left are estimates at save time. They update with the next save.</p>':pods.some(p=>p.status==='growing')?'<p class="wkTimeNote">Growth started. No reliable timing is available in this save.</p>':''}
 ${seedEstimate?'<p class="wkTimeNote">* Estimated from the saved seed timer, assuming seconds. It does not count down here.</p>':''}</section>`:''}
 ${view==='pods'?'':`<section><div class="wkHumanTitle"><h2>${heading}</h2>
 <span>${summary}</span></div>${detail?`<p class="wkGroupHelp">${detail}</p>`:''}
 <div class="${view==='all'?'wkPeople':'wkGroups'}">${records||'<p class="wkHumanEmpty">'+(h.historyAvailable===false?'Human history could not be read from this save.':'No matching human records in this save.')+'</p>'}</div></section>`}
 </div>
 <p class="wkHumanEmpty" data-human-empty hidden>No matches in this view.</p>
 <p class="wkHumanFoot">${view==='pods'?summary+' · ':''}Numbers follow save order. Attributes are game scores. Times are local. Assignments reflect the last save.</p>
 </div>`;
}
function filterHumanLog(root,query){
 const term=query.toLowerCase().trim();
 let hits=0;
 for(const el of root.querySelectorAll('.wkHumanItem')){
   let text=el.textContent.toLowerCase();
   if(text.includes('no power'))text+=' pod unpowered';
   if(/\bchilled\b/.test(term))text=text.replaceAll('unchilled','');
   if(/\bpowered\b/.test(term))text=text.replaceAll('unpowered','');
   el.hidden=!!term&&!text.includes(term)&&!(term==='growing'&&el.dataset?.stage==='growing');
   if(!el.hidden)hits++;
 }
 for(const group of root.querySelectorAll('.wkHumanGroup')){
   if(group.classList?.contains('wkHumanGroup'))group.hidden=!!term&&!group.querySelector('.wkHumanItem:not([hidden])');
 }
 const blank=root.querySelector('[data-human-empty]');
 if(blank)blank.hidden=!term||hits>0;
}
let humanView='all';
// End saved human records.
function humansPage(){
 const root=$('#humans'),key=slot?.tag+'|'+humanView;
 const opened=root.dataset.snapshot===key?[...root.querySelectorAll('details[data-human-details][open]')].map(d=>d.dataset.humanDetails):[];
 root.dataset.snapshot=key;
 root.innerHTML=`<div class="wrap">${pageHeader('Humans','Growth and deliveries from your last loaded save.')}
  ${data?humanLog(data.humans,humanView,data.savedAt,data.stats||{},slot?.label,slot?.at):'<p class="wkHumanEmpty">Load a save to see your humans.</p>'}</div>`;
 for(const el of root.querySelectorAll('details[data-human-details]'))el.open=opened.includes(el.dataset.humanDetails);
 filterHumanLog(root,pageQuery);
}
function placeSummary(p,note){
 if(p.cat==='Pin')return 'Grid '+strXY(p)+(note?' · '+note.slice(0,170):'');
 return (note||p.hint||strXY(p)).slice(0,170);
}
function logPage(){
 const stats=data?.stats||{},items=[['Time played',playtime()],['Level',data?.level],['Security level',data?.security],['Grown · game counter',stats.grown],['Delivered · game counter',stats.delivered],['Launches',stats.launches],['Repairs',stats.repaired]];
 let matches=ports.filter(p=>p.cat==='Pin'||Object.values(book.marks[placeKey(p)]||{}).some(Boolean));
 const notes=journal.filter(q=>book.qnotes[q.noteKey]);
 const filters=[['notes','My log · '+(notes.length+matches.length)],['places','Locations · '+ports.length],['found','Discovered · '+discoveries.length],['trip','Travel history'],['records','Stats']];
 if(logFilter==='places')matches=[...ports].sort((a,b)=>meters(a)-meters(b));
 const records=[['Locations (game counter)',stats.locations],['Items',stats.items],['Memories',stats.memories],['Artifacts',stats.artifacts],['Crafted',stats.crafted],['Dismantled',stats.dismantled],['Recycled',stats.recycled],['Deaths',stats.deaths]];
 $('#book').innerHTML=`<div class="wrap">${pageHeader('Logbook','Your voyage stats, map pins and notes.',filters,logFilter)}
 <div class="stats gap2">${items.map(([k,v])=>`<div class="stat">${reading(k,v??'—')}</div>`).join('')}</div>
 ${logFilter==='trip'?localTrail():logFilter==='found'?`<p class="gap2 sm">Locations listed in this save · ${discoveries.length}${Number.isSafeInteger(stats.locations)&&stats.locations>=0?' · Game counter · '+stats.locations:''}. Unmapped locations use their in-game identifier.</p>
 <div class="list gap">${discoveries.map(({name,place})=>place?`<button class="entry" data-place="${esc(place.name)}"><span class="tile mint">${icon('tick')}</span><span>${esc(name)}</span>${distTag(place)}${icon('arrow')}</button>`:`<div class="entry"><span class="tile">${icon('tick')}</span><span>${esc(name)}</span><small>Unmapped</small></div>`).join('')}<p class="blank" hidden>No matching discoveries.</p></div>`:`<p class="gap2 sm">${logFilter==='notes'?'Right-click the chart to add a pin. Notes and visit checks stay in this browser across save slots.':logFilter==='places'?'Sorted by distance. Location coordinates are approximate.':'Recorded game statistics may include activity from other slots.'}</p>
 <div class="list gap">
 ${logFilter==='records'?records.map(([k,v])=>`<div class="entry"><span class="dim">${k}</span><span></span><strong class="mono">${v??'—'}</strong></div>`).join(''):
 matches.map(p=>{const m=book.marks[placeKey(p)]||{};return `<button class="entry" data-place="${esc(placeKey(p))}"><span class="tile" style="color:${p.color}">${icon(m.cleared?'tick':'pin')}</span><span><h3>${esc(p.name)}</h3><small>${esc(placeSummary(p,m.note))}</small></span>${distTag(p)}<span class="badge">${m.cleared?'Cleared':m.visited?'Visited':p.discovered?'Discovered':p.cat}</span>${icon('arrow')}</button>`}).join('')+(logFilter==='notes'?notes.map(q=>`<button class="entry" data-quest="${esc(q.name)}"><span class="tile gold">${icon('flag')}</span><span><h3>${esc(q.name)}</h3><small>${esc(book.qnotes[q.noteKey].slice(0,170))}</small></span>${icon('arrow')}</button>`).join(''):'')}
 <p class="blank" hidden>${logFilter==='notes'?'No matching notes or pins. Select a chart marker to log a visit.':'No results. Try a different search.'}</p></div>`}</div>`;
 filterPage()
}
function filterPage(){
 const page=$('#'+tab);let count=0;
 if(tab==='humans')return filterHumanLog(page,pageQuery);
 page.querySelectorAll('.entry').forEach(el=>{el.hidden=!el.textContent.toLowerCase().includes(pageQuery.trim().toLowerCase());if(!el.hidden)count++});
 page.querySelector('.blank').hidden=!!count
}
function closePop(){popup='';$('#popover').hidden=true;$('#search').value=''}
function pop(name,text){
 const p=$('#popover');p.hidden=false;popup=name;p.innerHTML=text;
 const right=name==='sea';p.style.left=right?'auto':'';p.style.right=right?'18px':'auto';p.style.width=right?'200px':'';
}
function layers(){
 const group=Object.keys(colors).map(k=>`<label class="layer"><input type="checkbox" data-cat="${k}" ${hide.has(k)?'':'checked'}><span style="color:${colors[k]}">${k}</span></label>`).join('');
 pop('layers',`<div class="between" style="padding:8px"><h3>Chart layers</h3><button class="sectionlink" data-action="resetLayers">Reset</button></div><div class="cols">${group}</div><hr><div class="cols">${[['labels','Names'],['quests','Quest markers'],['reveal','Explored area'],['trail','Travel history'],['headingUp','Heading up'],['cleared','Cleared sites']].map(([k,v])=>`<label class="layer"><input type="checkbox" data-option="${k}" ${options[k]?'checked':''}>${v}</label>`).join('')}</div>`)
}
function results(){
 const v=$('#search').value.trim().toLowerCase(),xy=v.match(/^(-?\d{1,4}(?:\.\d+)?)\s*[, :]\s*(-?\d{1,4}(?:\.\d+)?)$/);
 const choices=ports.filter(p=>[p.name,p.cat].join(' ').toLowerCase().includes(v))
  .sort((a,b)=>meters(a)-meters(b))
  .filter((p,i)=>i<10||(p.cat==='Pin'&&p.name.toLowerCase()===v));
 const first=xy?`<button class="result" data-coord="${xy[1]},${xy[2]}">${icon('pin')}Pin at ${xy[1]}, ${xy[2]}</button>`:'';
 pop('search',`<div class="eyebrow" style="padding:8px">${v?'Search results':'Nearby locations'}</div>`+first+(choices.map(p=>`<button class="result" data-place="${esc(placeKey(p))}"><b class="dot" style="color:${p.color}"></b>${p.cat==='Pin'?`<span class="pinResult">${esc(p.name)}<small>Grid ${strXY(p)}</small></span>`:esc(p.name)}<small>${distance(p)}</small></button>`).join('')||(!xy?'<p class="blank">No location found. Try X, Y coordinates.</p>':'')))
}
function pinning(value){
 adding=value;$('#hint').hidden=!adding;$('#hint').textContent='Click the chart to drop a pin · Esc to cancel';
 $('[data-action=pin]').classList.toggle('on',adding);$('#map').style.cursor=adding?'crosshair':'grab';
}
function modal(title,content){
 closePop();$('#dialogin').innerHTML=`<div class="between"><h2 id="dialogTitle">${title}</h2><button class="icon" aria-label="Close" data-action="close">${icon('close')}</button></div>${content}`;
 if(!$('#dialog').open)$('#dialog').showModal();
}
function pinForm(pos){
 pinning(false);pendingPin=pos;
 modal('New map pin',`<p class="gap">Grid ${strXY(pos)} · ${distance(pos)}</p><input id="pinName" style="width:100%" class="box gap" maxlength="52" aria-label="Pin name" placeholder="e.g. Spare battery stash"><div class="row gap"><button class="primary fill" data-action="addPin">Save pin</button></div>`);
 $('#pinName').focus()
}
function syncModal(){
 const d=state?.diagnostic||{};
 modal('Game connection',`<p class="gap0">Follow the latest save to use live tracking, or choose a specific save to see only its recorded data.</p>
 <label class="eyebrow gap" style="display:block" for="slots">Save source</label>
 <select id="slots" class="gap0"><option value="">Latest manual or autosave</option>${preferred&&!state?.slots?.some(s=>s.id===preferred)?'<option disabled selected>Selected save unavailable</option>':''}${(state?.slots||[]).map(s=>`<option value="${s.id}" ${s.id===preferred?'selected':''}>${s.label} · File modified ${stamp(s.at)}</option>`).join('')}</select>
 <p class="gap0">${slot?'Loaded '+slot.label+' · '+saveStamp()+' · Build '+(data?.build??'unknown'):waitingForSave()?firstSaveHelp():'No readable save in %LOCALAPPDATA%\\Voyage\\Saved\\SaveGames.'}</p>
 ${problem?`<p class="gap gold">${esc(problem)}</p>`:''}<hr>
 <div class="between"><h3>Live tracking</h3><span class="badge ${live?'mint':'gold'}">${live?'Connected':preferred?'Saved only':paused?'Paused':'No signal'}</span></div>
 <label class="check"><input type="checkbox" id="useFeed" ${preferred?'disabled':paused?'':'checked'}>Use live game data when available</label>
 ${preferred?'<p>Choose Latest manual or autosave above to enable live tracking.</p>':
  live&&slot&&!currentSnapshot()?'<p class="gold">Navigation is live. Quests and storage use the last readable save.</p>':
  inventory?.boxMatch===false?'<p class="gold">No reliable box match for this save yet. Storage shows only live readings. Turn off live data to inspect saved cargo.</p>':
  inventory?.boxMatch===null?'<p>All items shows saved boxes. Open Backpack for live contents. Counts stay separate until a box matches.</p>':
  '<p>Live readings follow the running game. Missing values can fall back to the latest save. Each box and the backpack show their own source. Discovered places refresh on save.</p>'}
 <p class="gap sm">${[['Boat heading',Number.isFinite(live?.vessel?.yaw)],['Diesel',Number.isFinite(live?.vessel?.diesel)],['Battery',Number.isFinite(live?.vessel?.battery)],['Quest progress',!!gameQuests],['Backpack',!!inventory?.pack?.live]].map(([k,v])=>`<span class="between">${k}<b class="${v?'mint':'dim'}">${v?'Live':slot&&(k!=='Backpack'||inventory?.backpack)?'Saved':'Waiting'}</b></span>`).join('')}<span class="between">Storage boxes<b>${inventory?.boxes?.filter(b=>b.live).length||0} / ${inventory?.boxes?.length||0} live</b></span></p>
 ${!live&&d.failed?'<p class="gold gap">UE4SS logged a fatal error at startup. Check that the loader matches your game build before enabling the bridge.</p>':''}
 <p class="gap">${d.game?(d.loader?'UE4SS files detected.':'UE4SS not found.')+' '+(d.bridge?'Watchkeeper bridge detected.':'Watchkeeper bridge not detected.'):'Steam installation not detected automatically.'} See the optional folder for setup.</p>
 <button class="secondary gap" data-action="rescan">Refresh connection</button>`)
}
const updates=makeUpdateChecker({$,modal,icon,esc,get,set,canPrompt:()=>
 !document.hidden&&!layout.editing&&!popup&&!adding&&!launching&&!$('#locator').open&&
 !$('#layoutPicker').open&&!document.activeElement?.matches?.('input,textarea,select,[contenteditable]')});
const feedback=makeFeedback({$,modal,icon,context:()=>WatchkeeperReport.context({get,state,data,live,slot,problem,saveError,offline})});
const dashboardKey=makeDashboardHotkey({$,modal,icon,get,set,toast});
$('#dialog').oncancel=e=>{if(updates.installing)e.preventDefault()};
const actions={
 vesselGauges:()=>selectVesselView(false),
 vesselReserves:()=>selectVesselView(true),
 openHumans:()=>{humanView='all';switchTab('humans');$('#humans').scrollTop=0},
 themes:themePicker,chooseCourse:()=>{$('#search').focus();results()},
 singleMonitor:dashboardKey.open,saveDashboardKey:dashboardKey.save,
 launchGame,
 feedback,
 updates:updates.open,checkAgain:updates.check,changeSource:updates.configure,
 installUpdate:()=>{flushTrail();return updates.install()},
 showBoat:()=>{if(boat())chart.route(player(),boat())},
 alerts:alertMenu,testSound:audioAlert,nav:navMenu,history:()=>{$('#dialog').close();logFilter='trip';switchTab('book')},
 erase:()=>modal('Clear travel history?',`<p class="gap">This clears all recorded routes on this PC. Your game saves, pins and notes stay intact.</p><button class="secondary gap" data-action="eraseConfirm">Clear all routes</button>`),
 eraseConfirm:()=>{trail=[];dirtyHistory=true;flushTrail();$('#dialog').close();render()},
 full:async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('Use F11 to change full screen mode.')}},sync:syncModal,close:()=>{if(!updates.installing)$('#dialog').close()},
 rescan:async()=>{failedSave=null;lastTag='';await poll();syncModal()},
 help:()=>modal('Chart controls',`<div class="commands gap2"><kbd>Drag</kbd>Pan the chart<kbd>Scroll</kbd>Zoom at the cursor<kbd>Right-click</kbd>Add a custom pin<kbd>Delete</kbd>Immediately delete the selected personal pin and its notes<kbd>/</kbd>Find a place or grid coordinate<kbd>F</kbd>Toggle player follow<kbd>Esc</kbd>Back to overview</div><hr><p>The Auto dashboard follows your activity. Aboard shows your backpack and ship storage when you leave the helm. Explore shows the way back to your boat. When deck contact is unknown, Watchkeeper estimates it from your position. Pick any view to keep it open.</p><p class="gap">Use the gear at the top right to switch between Dark Helm and Classic. The ocean contours in Dark Helm are decorative. The Aboard deck plan shows approximate locations relative to the ship. Search ship storage or select a box to highlight it. Choose Clear in Box locator to remove the search and all highlights.</p><p class="gap">Edit layout customizes the current view. Drag panels to move them or drag their bottom corners to resize. Arrow keys move the focused panel. Shift + arrows resize it. Use Panels to choose which ones appear. Reset then Save layout restores the original view.</p><p class="gap">Use the Player, Boat or 8×8 button to change navigation mode, rotate the chart and manage travel history. Auto uses the helm state when available, then estimates from movement. Heading follows the bow while steering. Course indicates movement when rotation is unavailable. Boat speed is in knots. The Surface Runner uses km/h. With an older live tracking mod, choose 8×8 manually while driving and return to Auto when you get out. ETA assumes a steady speed. Bearings are clockwise from north. Routes show straight-line distance, with approximate destinations. The shaded area comes from the explored grid in your save.</p><p class="gap">Select Alerts to change thresholds. Grid readings include connected storage. Boat readings come directly from the vessel. A saved reading covers the main tank or battery only. Pin a quest from its details to keep it on the chart.</p><p class="gap">Unofficial companion for The Last Caretaker. <a target="_blank" rel="noopener" href="https://thelastcaretakergame.org/guides/map-locations">Community location reference</a></p>`),
 back:overview,zoomIn:()=>chart.zoomAt(1.45),zoomOut:()=>chart.zoomAt(1/1.45),fit:()=>chart.fit(),
 follow:()=>player()?chart.toggle():toast('Waiting for a player position'),locate:()=>chart.center(site(selection),Math.max(chart.view().zoom,18)),
 sea:()=>popup==='sea'?closePop():pop('sea','<button class="result" data-action="openSea">Open Sea</button><button class="result" data-action="ice">Frozen Sea</button>'),
 openSea:()=>{closePop();chart.fit(false)},ice:()=>{closePop();chart.fit(true)},
 layers:()=>popup==='layers'?closePop():layers(),resetLayers:()=>{hide=new Set(['Node','Gyro']);Object.assign(options,{labels:true,quests:true,reveal:true,trail:true,cleared:true,headingUp:false});saveOptions();layers()},
 pin:()=>{closePop();pinning(!adding)},
 addPin:()=>{
  const name=$('#pinName').value.trim()||'Pin '+strXY(pendingPin),id=newPinId();
  book.pins.push({...pendingPin,id,name,cat:'Pin',hint:'Personal waypoint',color:colors.Pin});persist();$('#dialog').close();rebuild();showPlace(id)
 },
 removePin:()=>{
  const p=site(selection);
  if(p?.cat==='Pin')modal('Delete this pin?',`<p class="gap">This removes ${esc(p.name)} at grid ${strXY(p)} and its notes from this browser.</p><button class="secondary gap" data-action="confirmDelete">Delete pin</button>`)
 },
 confirmDelete:()=>{
  if(site(selection)?.cat!=='Pin')return;
  book.pins=book.pins.filter(p=>p.id!==selection);
  delete book.marks[selection];
  if(!book.cargoId&&selection===book.target)book.target='';
  persist();$('#dialog').close();overview()
 },
 fuel:()=>{const near=fixed.filter(p=>p.name.startsWith('Refuel Outpost')).sort((a,b)=>meters(a,boat()||player())-meters(b,boat()||player()))[0];if(near)showPlace(near.name)}
};
function saveOptions(){set('options',options);set('hide',[...hide]);if(tab==='chart'&&!selection&&!detail){rail();tankStatus()}hud()}
document.addEventListener('click',e=>{
 if(!e.target.closest('#popover,.tools,#sea'))closePop();
 const el=e.target.closest('button');if(!el)return;
 const d=el.dataset;
 if(d.layout){
  if(d.layout==='edit'){pinning(false);closePop()}
  layout.action(d,panelView?.name||'sailing');return;
 }
 if(layout.editing){
  if(d.action==='full')actions.full();
  else if(!d.handle)toast('Save or cancel the layout before switching views.');
  return;
 }
 if(d.themeChoice){chooseTheme(d.themeChoice);return}
 if(d.stow){
  shipPage=d.stow;rail();tankStatus();
  if($('#shipRows'))$('#shipRows').scrollTop=0;
  return
 }
 if(d.dashboard&&['auto','sailing','aboard','explore'].includes(d.dashboard)){
  viewMode=d.dashboard;set('dashboard',viewMode);
  panelView=Dashboard.mode(viewMode,live,data,manifest,readingNow,null,Date.now());
  $('#rail').scrollTop=0;render();return
 }
 if(d.locateBox){focusBox(boxById(d.locateBox));return}
 if(d.deck){
  const box=boxById(locator?.id);
  $('#locator').close();locator=null;
  if(d.deck==='chart'&&box)focusWorldBox(box);
  return
 }
 if(d.cargo){storageRequest={scope:d.cargo,boxId:d.box};switchTab('storage');return}
 if(d.qpin){
  if(pinned.has(d.qpin))pinned.delete(d.qpin);else pinned.add(d.qpin);
  set('pinned',[...pinned]);overview();return
 }
 if(d.nav){
  navMode=d.nav;set('navMode',navMode==='runner'?'auto':navMode);
  if(live){
   const update=Helm.sample(live,null,navMode);
   if(readingNow&&update&&!readingNow.runner&&!update.runner)update.speed=readingNow.speed;
   readingNow=update;
   panelView=Dashboard.mode(viewMode,live,data,manifest,readingNow,null,Date.now());
  }else if(navMode==='runner')toast('8×8 speed needs live tracking. Waiting for a signal.');
  $('#dialog').close();render();return
 }
 if(d.endpoint){const [x,y]=d.endpoint.split(',').map(Number);options.trail=true;saveOptions();selection=detail='';switchTab('chart');chart.center({x,y},20);return}
 if(d.tab){if(d.tab==='quests'&&el.classList.contains('sectionlink'))qFilter='active';switchTab(d.tab)}
 if(d.quest)showQuest(d.quest);
 if(d.place)showPlace(d.place);
 if(d.track){
  const next=placeKey(target())!==d.track;
  book.target=next?d.track:'';
  book.cargoId=next?site(d.track)?.boxId||null:null;
  bindCourse(book.cargoId);
  persist();overview();if(next&&target())chart.route(navigation(),target());
  toast(next?'Course set in Watchkeeper':'Course cleared')
 }
 if(d.humans&&humanViews.includes(d.humans)&&tab==='humans'){
  humanView=d.humans;pageQuery='';humansPage();
  $('#humans').querySelector('[data-humans="'+humanView+'"]')?.focus({preventScroll:true});return
 }
 if(d.filter){if(tab==='quests')qFilter=d.filter;else if(tab==='book')logFilter=d.filter;pageQuery='';render()}
 if(d.coord){const [x,y]=d.coord.split(',').map(Number);pinForm({x,y})}
 if(d.action==='reserveOptions')return reserveOptions(el);
 if(d.action)actions[d.action]();
});
document.addEventListener('change',e=>{
 const el=e.target,d=el.dataset;
 if(d.cat){if(el.checked)hide.delete(d.cat);else hide.add(d.cat);saveOptions()}
 if(d.option){options[d.option]=el.checked;saveOptions()}
 if(d.mark){const m=book.marks[selection]??={};m[d.mark]=el.checked;if(d.mark==='cleared'&&el.checked)m.visited=true;if(!m.visited)m.cleared=false;persist();render()}
 if(d.step!=null){
  (book.steps[detail]??={})[d.step]=el.checked;
  const p=destination(journal.find(q=>q.name===detail));if(p&&selection!==p.name)chart.route(navigation(),p);
  selection=p?.name||'';persist();render()
 }
 if(el.id==='slots'){preferred=el.value;set('slot',preferred);first=true;failedSave=null;lastTag='';sourceChanged()}
 if(el.id==='useFeed'&&!preferred){paused=!el.checked;set('paused',paused);sourceChanged()}
});
document.addEventListener('input',e=>{
 const n=e.target;
 if(n.id==='note'){if(detail)book.qnotes[journal.find(q=>q.name===detail)?.noteKey??detail]=n.value;else (book.marks[selection]??={}).note=n.value;persist()}
 if(n.id==='pinName')n.setCustomValidity('');
 if(n.id==='search')results();
 if(n.id===tab+'Search'){pageQuery=n.value;filterPage()}
});
$('#search').onfocus=results;$('#search').onclick=results;
$('#locator').onclose=()=>{if(!$('#locator').open)locator=null};
$('#locator').onclick=e=>{if(e.target===$('#locator'))$('#locator').close()};
document.addEventListener('keydown',e=>{
 if(layout.keyboard(e)||$('#locator').open)return;
 if($('#dialog').open){if(e.key==='Enter'&&e.target===$('#updateRepo')){e.preventDefault();updates.check();return}if(e.key==='Enter'&&$('#pinName'))actions.addPin();return}
 if(e.key==='Escape'){if(popup){closePop();$('#search').blur()}else if(adding)pinning(false);else if(tab==='chart')overview();else switchTab('chart');return}
 if(tab==='storage'&&e.key==='/'&&!e.target.matches('input,textarea,select')&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();$('#cargo-query')?.focus();return}
 if(e.target===$('#search')&&e.key==='Enter'){$('#popover .result')?.click();$('#search').blur();return}
 if(e.target.matches('input,textarea,select')||e.ctrlKey||e.altKey||e.metaKey||tab!=='chart')return;
 if(e.key==='Delete'&&!e.defaultPrevented&&!e.repeat&&!e.shiftKey&&!e.isComposing&&!e.target.isContentEditable&&
    !layout.editing&&!popup&&!adding&&selection&&site(selection)?.cat==='Pin'){
  e.preventDefault();actions.confirmDelete();return
 }
 if(e.key==='/'){e.preventDefault();$('#search').focus()}
 if(e.key.toLowerCase()==='f')actions.follow()
 if(e.key==='+'||e.key==='=')actions.zoomIn();
 if(e.key==='-')actions.zoomOut()
});

// Only the lightweight pose feed needs subsecond requests. Save scans,
 // connection status, and old bridges keep their one-second schedule.
let polling=false,retry=false,fetchingPose=false,sourceRevision=0;
// A manual slot pauses the feed. A decode error does not stop live GPS.
function useLive(){
 return !preferred&&!paused;
}
function sourceChanged(){
 sourceRevision++;
 $('#dialog').close();
 // A save decode can take several seconds. Stop using live values now and
 // reject replies still in flight, even if the user switches back immediately.
 if(!useLive()&&live){
  live=null;updateManifest();updateExtras();ingest();render();
  if($('#locator').open)refreshLocator();
 }
 poll();
}
function freshPose(p){
 return !!p?.player&&Number.isFinite(p.at)&&Math.abs(Date.now()-p.at)<=5500;
}
function advances(p,old){
 return freshPose(p)&&(!old||p.session!==old.session||
  (p.at>old.at&&(!old.seq||p.seq>old.seq)));
}
async function pollPose(){
 if(fetchingPose||!useLive()||offline||!live?.seq||document.hidden||tab!=='chart')return;
 fetchingPose=true;
 try{
  const session=live.session,revision=sourceRevision;
  const response=await fetch('/api/live',{signal:AbortSignal.timeout(900)});
  if(!response.ok)return;
  const sample=await response.json();
  if(revision!==sourceRevision||!useLive()||offline||!live||live.session!==session||sample?.session!==session||!advances(sample,live))return;
  live=sample;
  if(ingest())render();
  else{tankStatus();hud()}
 }catch{
  // A missed pose is harmless. The regular state check handles disconnects.
 }finally{fetchingPose=false}
}
async function poll(){
 if(polling){retry=true;return}
 polling=true;
 const wasLive=live,wasOffline=offline,wasWaiting=waitingForSave(),revision=sourceRevision;let full=false;
 try{
  const res=await fetch('/api/state',{signal:AbortSignal.timeout(3500)});
  if(!res.ok)throw Error();
  const wasStarting=state?.gameStatus==='starting';
  const scanned=await res.json();
  if(revision!==sourceRevision)return;
  state=scanned;offline=false;
  showLauncher();
  if(wasStarting&&state.gameStatus==='closed')toast('Game not detected. Check Steam or try again.');
  const choice=preferred;
  const next=choice?state.slots.find(s=>s.id===choice):state.slots[0];
  if(!next){
   full=!!slot;
   slot=data=null;lastTag='';failedSave=null;saveError='';problem=choice?'Selected save is unavailable. Choose another slot.':'';
  }else if(lastTag===next.tag&&problem){
   problem='';saveError='';failedSave=null;full=true;
  }else if(lastTag!==next.tag&&(failedSave?.tag!==next.tag||Date.now()>=failedSave.retryAt)){
   try{
    const r=await fetch('/api/save?tag='+encodeURIComponent(next.tag),{signal:AbortSignal.timeout(26000)});
    const snapshot=r.ok && typeof window.decodeVoyage==='function' ?
     await window.decodeVoyage(new Uint8Array(await r.arrayBuffer())) : await r.json();
    if(!r.ok||!snapshot.player)throw Error(snapshot.error||'Unreadable save');
    if(revision!==sourceRevision)return;
    const update=!!slot;
    lastTag=next.tag;data=snapshot;slot=next;problem='';saveError='';failedSave=null;
    full=true;
    if(update)toast('Loaded '+next.label+' · '+saveStamp())
   }catch(err){
    if(revision!==sourceRevision)return;
    saveError=String(err?.message||err||'');
    problem=slot?'Read failed · Last good save shown':'Could not load save · Check connection';
    // Delay repeated attempts at the same broken file only. A fresh
    // autosave or a completed write has its own tag and can load now.
    failedSave={tag:next.tag,retryAt:Date.now()+10000};
   }
  }
  // Save decoding can finish after a newer frame. Never rewind that turn.
  if(!useLive())live=null;
  else if(advances(state.live,live))live=state.live;
  else if(!freshPose(live)||(live===wasLive&&!freshPose(state.live)))live=null;
 }catch{
  if(revision===sourceRevision){offline=true;live=null;showLauncher()}
 }finally{
  try{
   const cargoChanged=updateManifest(),extrasChanged=updateExtras(),changes=ingest(),p=navigation();
   const overviewOpen=tab==='chart'&&!selection&&!detail;
   const customized=theme==='helm'||layout.enabled(panelView.name);
   const refreshNearby=overviewOpen&&(customized?layout.has(panelView.name,'nearby'):panelView.name!=='aboard')&&p&&
    (!nearbyOrigin||across(p,nearbyOrigin)||meters(p,nearbyOrigin)>=20);
   const refreshStorage=cargoChanged&&(tab==='storage'||tab==='chart'&&
    (overviewOpen&&(customized?['ship','locator','pack'].some(id=>layout.has(panelView.name,id)):panelView.name!=='sailing')||cargoPoint||book.cargoId));
   const firstSaveChanged=wasWaiting!==waitingForSave(),signalChanged=!!wasLive!==!!live;
   if(changes||full||firstSaveChanged||signalChanged||refreshNearby||refreshStorage||extrasChanged&&overviewOpen&&layout.has(panelView.name,'reserves')){
    const focus=document.activeElement,search=focus?.id===tab+'Search',a=focus?.selectionStart;
    render();
    if(search){const field=$('#'+tab+'Search');if(field){field.focus({preventScroll:true});field.setSelectionRange(a,a)}}
   }else if(extrasChanged||wasLive?.at!==live?.at||offline!==wasOffline||first){tankStatus();hud()}
   if(first&&p&&tab==='chart'&&revision===sourceRevision){chart.start(p);first=false}
   else if(signalChanged&&p&&tab==='chart'&&!selection&&!detail&&!target())chart.start(p);
   if((firstSaveChanged||(wasWaiting&&signalChanged))&&$('#dialog').open&&$('#slots'))syncModal();
   if($('#locator').open)refreshLocator();
   status()
  }finally{polling=false}
  if(retry){retry=false;queueMicrotask(poll)}
 }
}
render();poll();setInterval(()=>{updates.tick();return poll()},1000);setInterval(pollPose,50);
window.watchkeeperReady=true;
if(window.location?.origin==='https://watchkeeper.invalid')void updates.startup();

