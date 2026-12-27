'use strict';
// A deterministic app-level smoke test. No game, network, browser, user files
// or live clock. Only the chart renderer, inventory view, and DOM are doubles.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const source = read('index.html');
const memory = new Map(), fields = new Map(), listeners = new Map();
const save = {
  player:{x:12,y:15,yaw:-45},boat:{x:13,y:14,yaw:-90},
  battery:3800,diesel:765,playtime:1200,
  quests:[{id:'DA_Quest_TestVoyage',status:'InProgress',tasks:[{index:0,value:1}]}],
  inventory:{boxes:[{id:'test',name:'Locker <A>',x:87,y:15,z:2,items:[]}],backpack:[]},
  discovered:{locations:['DA_Location_Sector_A_Warehouse_Storage','DA_Location_Unmapped_Example']}
};
let updateReads=0;
let clock = 1800000000000, saveReads = 0, stateReads = 0, liveReads = 0, offline = false;
const state = {slots:[{id:'manual',tag:'slot1',at:clock-60000,label:'Manual 1'}],live:null};
function tick({yaw=0,speed=5,driving=true,amount=2,dx=0,session='one'}={}){
  return {
    at:clock,session, player:{x:30.01+dx,y:5,yaw:125},boat:{x:30+dx,y:5},
    vessel:{yaw,speed,driving,diesel:1780,dieselMax:4000,dieselScope:'grid',
      battery:8400,batteryMax:12000,batteryScope:'grid'},
    quests:[{id:'DA_Quest_TestVoyage',status:'InProgress',
      tasks:[{index:0,name:'Connect <power>',value:amount,goal:4}]}]
  };
}
class Field {
  constructor(id) {
    this.id=id;this.value='';this.style={};this.scrollTop=0;this.dataset={};
    this.clientWidth=1050;this.clientHeight=800;
    this.open=false;this.hidden=false;this._html='';
    const names=new Set();
    this.classList={
      toggle(name,on){ if(on)names.add(name);else names.delete(name); },
      contains:name=>names.has(name)
    };
  }
  get innerHTML(){return this._html}
  set innerHTML(html){
    this._html=html;
    if(this.id==='rail')fields.delete('#tanks');
    for(const [,id] of html.matchAll(/ id="([^"]+)"/g)) fields.set('#'+id,new Field(id));
  }
  focus(){document.activeElement=this}
  removeAttribute(name){delete this[name]}
  select(){this.setSelectionRange(0,this.value.length)}
  blur(){document.activeElement=null}
  setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
  showModal(){this.open=true}
  close(){this.open=false}
  querySelector(selector){return selector==='.blank' && this._html.includes('class="blank"')?new Field('blank'):null}
  querySelectorAll(){return []}
}
const $ = selector => fields.get(selector)||null;
const document = {
  querySelector:$,querySelectorAll:()=>[],body:new Field('body'),activeElement:null,
  addEventListener:(kind,fn)=>listeners.set(kind,fn)
};
let periodic, fastTimer, chartModel, chartActions, centered, cargoProps, cargoPosition, pending;
const chart = {
  set(model){chartModel=model},start(){},resize(){},view:()=>({zoom:5}),
  center(point,zoom){centered={point,zoom}},route(){}
};
const globals = {
  document,console,queueMicrotask,AbortSignal:{timeout:()=>undefined},
  Date:class extends Date {static now(){return clock}},
  performance:{now:()=>clock-1800000000000},
  localStorage:{getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value),
    removeItem:key=>memory.delete(key)},
  addEventListener(){},clearTimeout(){},setTimeout(){return 1},
  setInterval(fn,ms){
    if(ms===1000){periodic=fn;return 1}
    assert.ok(ms>=40 && ms<=125,'Unexpected polling interval '+ms+' ms');
    fastTimer=fn;return 2;
  },
  clearInterval(id){if(id===2)fastTimer=null},
  makeChart(actions){chartActions=actions;return chart},
  Cargo:{...require('./cargo.js'),render(props){cargoProps=props},updatePosition(pos){cargoPosition=pos}},
  async fetch(url){
    if(offline)throw Error('Disconnected');
    let data;
    if(url==='/api/update-info'){updateReads++;data={version:'0.1.0-beta.1',repository:''}}
    else if(url==='/api/state'){stateReads++;data=state}
    else if(url==='/api/live'){liveReads++;data=state.live}
    else if(url==='/api/save?tag='+state.slots[0]?.tag){saveReads++;data=save}
    else throw Error('Unexpected request '+url);
    const snapshot=structuredClone(data);
    if(pending?.url===url) await pending.gate;
    return {ok:true,json:async()=>snapshot};
  }
};
function launch(overrides={}){
  // Recreate the DOM and script context, retaining only the simulated profile
  // and data sources. Restored layouts must not depend on the old JS state.
  listeners.clear();fields.clear();document.activeElement=null;
  for(const [,id] of source.matchAll(/ id="([^"]+)"/g))fields.set('#'+id,new Field(id));
  fields.set('[data-action=pin]',new Field('pin'));
  const sandbox=vm.createContext({...globals,...overrides});
  sandbox.window=sandbox;
  for(const file of ['item-icons.js','ports.js','helm.js','dashboard.js','deck.js','layout-grid.js','layout.js','release.js','updates.js','feedback-model.js','report-model.js','feedback.js','hotkey.js','instruments.js','field.js','onboard.js','app.js'])
    vm.runInContext(read(file),sandbox,{filename:file});
  return sandbox;
}
function fire(kind,attrs){
  const target=Object.assign(new Field(''),attrs);
  target.closest=s=>s==='button'?target:null;
  listeners.get(kind)({target});
}
const click = dataset=>fire('click',{dataset});
const change = attrs=>fire('change',attrs);
const settle = ()=>new Promise(resolve=>setImmediate(resolve));
const html = id=>$(id).innerHTML;
const step = async (props={})=>{clock+=1000;state.live=tick(props);await periodic()};
function delay(url){
  let release;
  pending={url,gate:new Promise(resolve=>{release=resolve})};
  return ()=>{pending=null;release()};
}

async function checkPersonalPins(){
  const label='Ram Sharks',site='Central Warehouse Alpha';
  const legacy=(name,x,y)=>({name,x,y,cat:'Pin',hint:'Personal waypoint',color:'#fdb'});
  const notes=()=>JSON.parse(memory.get('wk1.notes'));
  const add=(name,coord)=>{
    click({coord});$('#pinName').value=name;click({action:'addPin'});
    assert.equal($('#dialog').open,false,'Saving a duplicate label must close the dialog');
    const key=html('#rail').match(/data-track="([^"]+)"/)?.[1];
    assert.ok(key&&key!==name,'The course button must identify an individual pin');
    return key;
  };
  for(const theme of ['classic','helm']){
    memory.clear();state.live=null;
    memory.set('wk1.theme',JSON.stringify(theme));
    // A player could already have named a pin like a newly generated ID.
    memory.set('wk1.notes',JSON.stringify({
      pins:[legacy(label,14,21),legacy('pin:1',31,41)],target:label,steps:{},qnotes:{},
      marks:{'Box · Locker <A>':{note:'Legacy storage note'},[label]:{note:'Reef',visited:true},'pin:1':{note:'Buoy'},[site]:{note:'Warehouse'}}
    }));
    launch();await settle();
    const [first,other]=notes().pins;
    assert.ok(first.id&&other.id&&first.id!==other.id);
    assert.equal(notes().target,first.id);
    assert.equal(chartModel.target?.x,14);
    assert.equal(notes().marks[other.id].note,'Buoy');
    assert.equal(notes().marks[first.id].note,'Reef');
    const second=add(label,'22,23');
    assert.notEqual(second,first.id);
    assert.doesNotMatch(html('#rail'),/Reef|Clear route|data-mark="visited" checked/);
    fire('input',{id:'note',value:'Shoal'});
    change({dataset:{mark:'cleared'},checked:true});
    click({track:second});
    assert.equal(chartModel.target?.x,22);
    launch();await settle();
    assert.equal(chartModel.target?.name,label);
    assert.equal(chartModel.target?.x,22);
    assert.deepEqual(notes().pins.filter(p=>p.name===label).map(p=>p.id),[first.id,second]);
    $('#search').value=label;fire('input',{id:'search'});
    const results=html('#popover');
    assert.deepEqual([...results.matchAll(/data-place="([^"]+)"/g)].map(m=>m[1]).sort(),[first.id,second].sort());
    click({tab:'book'});
    for(const list of [results,html('#book')]){
      assert.match(list,/14, 21/);assert.match(list,/22, 23/);
    }
    assert.match(html('#book'),/Reef/);assert.match(html('#book'),/Shoal/);
    click({place:first.id});click({action:'locate'});
    assert.equal(centered.point.x,14);
    assert.match(html('#rail'),/Reef/);
    assert.match(html('#rail'),/data-mark="visited" checked/);
    assert.doesNotMatch(html('#rail'),/Shoal|Clear route|data-mark="cleared" checked/);
    click({track:first.id});
    assert.equal(chartModel.target?.x,14);
    chartActions.select(chartModel.ports.find(p=>p.id===second));
    assert.match(html('#rail'),/Shoal/);
    assert.match(html('#rail'),/data-mark="cleared" checked/);
    const pressDelete=(overrides={})=>{
      let handled=false;
      listeners.get('keydown')({key:'Delete',target:{matches:()=>false},preventDefault(){handled=true},...overrides});
      return handled;
    };
    for(const event of [{repeat:true},{shiftKey:true},{ctrlKey:true},{isComposing:true},
      {target:{matches:()=>true}},{target:{matches:()=>false,isContentEditable:true}}]){
      assert.equal(pressDelete(event),false);
      assert.ok(!$('#dialog').open);
    }
    click({action:'removePin'});
    assert.ok($('#dialog').open);
    assert.match(html('#dialogin'),/Ram Sharks/);assert.match(html('#dialogin'),/22, 23/);
    assert.equal(pressDelete(),false);
    $('#dialog').close();
    assert.equal(notes().marks[second].note,'Shoal');
    assert.equal(pressDelete(),true);
    assert.ok(!$('#dialog').open);
    assert.equal(pressDelete(),false);
    assert.equal(notes().marks[second],undefined);
    assert.equal(chartModel.target?.x,14);
    launch();await settle();
    assert.equal(chartModel.target?.x,14);
    assert.equal(notes().marks[first.id].note,'Reef');
    assert.equal(notes().marks[second],undefined);
    assert.ok(!chartModel.ports.some(p=>p.id===second));
    click({place:first.id});click({action:'removePin'});click({action:'confirmDelete'});
    assert.ok(!chartModel.target,'Deleting the active pin must clear its course');
    // Matching a built-in site must not redirect its links or overwrite its notes.
    const custom=add(site,'24,25');
    fire('input',{id:'note',value:'Wreck'});
    click({place:site});
    assert.match(html('#rail'),/Warehouse<\/textarea>/);
    assert.doesNotMatch(html('#rail'),/removePin/);
    assert.equal(pressDelete(),false);
    click({tab:'storage'});cargoProps.onLocate(cargoProps.inventory.boxes[0]);
    assert.match(html('#rail'),/Legacy storage note/);
    assert.equal(notes().marks['box:test'].note,'Legacy storage note');
    click({track:'box:'+centered.point.boxId});
    click({place:custom});click({action:'removePin'});click({action:'confirmDelete'});
    launch();await settle();
    assert.equal(chartModel.target?.boxId,'test');
    assert.equal(notes().marks[site].note,'Warehouse');
    assert.equal(notes().marks[other.id].note,'Buoy');
    const schools=Array.from({length:12},(_,i)=>add(label,(i+2)+',18'));
    $('#search').value='ram sharks';fire('input',{id:'search'});
    const ids=[...html('#popover').matchAll(/data-place="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(ids.sort(),schools.sort(),'Exact-name searches must include pins beyond the ten nearest results');
    assert.equal(new Set(ids).size,12);
  }
  memory.clear();
  console.log('Personal pin migration, duplicate names, notes, search, routes and deletion passed in both themes.');
}

async function checkQuestNames(){
  const original=save.quests,id='DA_Quest_CU5_5_WayofFluids';
  const old='5 Wayof Fluids',title='MOSES Field Reserve Program';
  save.quests=[id,'DA_Quest_BuildFromScan','DA_Quest_CU5_5_Memory_for_Aaron','DA_Quest_CU3_ACaretakersBestFriend',
    'DA_Quest_New_Main_Repair_The_Navigational_Relay_15','DA_Quest_CU3_CouncilofHumans',
    'DA_Quest_CU7_3_ProofTests','DA_Quest_Main_NEW_EDEN']
    .map(id=>({id,status:'InProgress',tasks:[{index:0,value:1}]}));
  for(const theme of ['classic','helm']){
    state.live=null;memory.clear();
    memory.set('wk1.theme',JSON.stringify(theme));
    memory.set('wk1.pinned',JSON.stringify([id]));
    memory.set('wk1.notes',JSON.stringify({pins:[],marks:{},steps:{},target:'',qnotes:{[old]:'Old note'}}));
    launch();await settle();click({tab:'quests'});
    const page=html('#quests');
    for(const name of [title,'Scan and Build','Memory for Aaron','A Caretakers Best Friend',
      'Repair The Navigational Relay 15','The Council of Humanity','3 Proof Tests','EDEN'])
      assert.ok(page.includes('data-quest="'+name+'"'),name);
    assert.doesNotMatch(page,/Wayof|Way of Fluids|Build From Scan|5 Memory for Aaron/);
    click({quest:title});
    assert.ok(html('#rail').includes('data-qpin="'+id+'" aria-pressed="true"'));
    assert.match(html('#rail'),/Old note/);
    fire('input',{id:'note',value:'Refill'});
    assert.deepEqual(JSON.parse(memory.get('wk1.notes')).qnotes,{[old]:'Refill'});
    click({tab:'book'});
    assert.match(html('#book'),/MOSES Field Reserve Program.*Refill/);
    clock+=1000;state.live=tick();state.live.quests[0].id=id;await periodic();
    click({tab:'quests'});
    assert.match(html('#quests'),/Live quest progress/);
    assert.match(html('#quests'),/MOSES Field Reserve Program.*2 \/ 4/);
    click({quest:title});
    assert.match(html('#rail'),/Refill/);
    click({qpin:id});assert.deepEqual(JSON.parse(memory.get('wk1.pinned')),[]);
    click({qpin:id});assert.deepEqual(JSON.parse(memory.get('wk1.pinned')),[id]);
    state.live=null;launch();await settle();click({quest:title});
    assert.match(html('#rail'),/Refill/);
  }
  save.quests=original;memory.clear();
  console.log('Quest display names, guide aliases, older notes, pinned IDs and live counters passed in both themes.');
}

async function checkLatestChanges(){
 const initial={...state},initialLiveReads=liveReads;
 const box=(n,count=1)=>({id:'BP_Inventory_PlayerBox_C'+n,name:'Locker '+n,
  x:n,y:2,aboard:false,items:[{id:'DA_Plate',name:'Plate',count}]});
 const original={...save,createdAt:1700000000000,inventory:{boxes:[box(1),box(2)],backpack:[]}};
 const newer={...original,inventory:{boxes:[{...box(1,4),x:8,name:'Moved'},box(2)],backpack:[]}};
 const fixtures={one:original,two:newer,noDate:{...newer,createdAt:null},other:{...newer,createdAt:1700000001000},
   changed:{...newer,inventory:{boxes:[box(2),box(3)],backpack:[]}}};
 const slot=(id,tag)=>({id,tag,at:clock,label:id});
 const load=async(id,tag)=>{state.slots=[slot(id,tag)];await periodic()};
 const select=async value=>{change({id:'slots',value});await settle()};
 const start=async()=>{
  state.live=null;delete state.inventory;
  state.slots=[slot('manual','one')];
  launch({async fetch(url){
   if(!url.startsWith('/api/save?'))return globals.fetch(url);
   const fixture=fixtures[url.split('=')[1]];
   if(!fixture)throw Error('Unreadable fixture');
   return {ok:true,json:async()=>structuredClone(fixture)};
  }});
  await settle();
 };
 const track=()=>{click({tab:'storage'});cargoProps.onLocate(cargoProps.inventory.boxes[0]);click({track:'box:'+centered.point.boxId})};
 const scan=async boxes=>{
  clock+=1000;state.live={...tick(),seq:clock};
  state.inventory=boxes?{at:clock/1000,session:'one',boxes,backpack:box(4,8).items}:null;
  await periodic();
 };
 for(const theme of ['helm','classic']){
  memory.clear();memory.set('wk1.theme',JSON.stringify(theme));
  await start();track();
  await load('auto','two');
  assert.equal(chartModel.target?.x,8,'Latest keeps the save-only course and refreshes its coordinates');
  assert.equal(JSON.parse(memory.get('wk1.notes')).cargoSource,'auto');
  await load('elsewhere','other');
  assert.ok(!chartModel.target,'A conflicting creation time outweighs identical actor IDs');
  assert.match(html('#status'),/course paused/);
  await load('auto','other');
  assert.ok(!chartModel.target,'Reusing a slot for a different world also suspends the course');
  await load('auto','two');
  assert.equal(chartModel.target?.x,8);
  state.slots.push(slot('manual','one'));await select('manual');
  assert.ok(!chartModel.target,'Even a matching box in a manually selected different slot must not rebind');
  await select('');assert.equal(chartModel.target?.x,8);
  await scan([box(1,9)]);
  await scan([]);await load('manual','one');
  assert.equal(chartModel.target?.x,1,'An unloaded target follows a new related save during the same session');
  click({tab:'storage'});
  const view=()=>cargoProps.inventory;
  assert.equal(view().boxMatch,true);assert.equal(view().boxes.length,2);
  assert.equal(view().boxes[0].items[0].count,1,'No stale live quantities');
  await scan(null);await scan([]);
  assert.equal(view().boxMatch,true,'A missing scan does not erase the same-session match');
  await scan([box(1),box(4)]);
  assert.equal(view().boxMatch,false,'An early single match cannot override a later conflicting scan');
  assert.deepEqual([...view().boxes].map(b=>b.id),[box(1).id,box(4).id]);
  await scan(null);await scan([box(1)]);
  assert.equal(view().boxMatch,false,'Unloading the unfamiliar box must not turn the collision into a match');
  await scan([box(2)]);
  assert.equal(view().boxMatch,true,'Two different saved boxes observed across scans confirm the match');
  await scan([]);
  await load('auto','changed');
  assert.equal(view().boxMatch,null,'The previous matching actor must still be present');
  assert.equal(view().boxes.length,2);
  await scan([box(4)]);assert.equal(view().boxMatch,false);
  await scan(null);await scan([]);assert.equal(view().boxes.length,0,'A gap cannot clear a known mismatch');
  for(const id of ['manual','auto']){
   await scan([box(2,18)]);assert.equal(view().boxMatch,true);
   await load(id,'bad-'+id);
   assert.equal($('#source').textContent,'Live position');
   assert.match(html('#status'),/Last good save/);
   assert.equal(chartModel.navigation.x,30);
   assert.equal(view().boxes[0].items[0].count,1,'The stale save stays separate, even on a failed same-slot update');
   assert.equal(view().backpack.length,0);
   click({tab:'quests'});assert.match(html('#quests'),/Progress from auto/);
   click({tab:'chart'});clock+=50;state.live={...tick({dx:3}),seq:clock};await fastTimer();
   assert.equal(chartModel.navigation.x,33,'Fast GPS still follows the game');
   click({tab:'storage'});await load('auto','changed');
   assert.doesNotMatch(html('#status'),/Read failed/);
   assert.equal(view().boxes[0].items[0].count,18,'Reverting to a readable tag restores the feed');
  }
  await load('auto','unreadable');
  assert.match(html('#status'),/Last good save/);
  await load('manual','one');
  assert.doesNotMatch(html('#status'),/Read failed/,'A new save must not wait for a different file’s retry timer');
  assert.equal(view().boxes[0].id,box(1).id);
  // A later save can omit CreationTime. It must not erase earlier evidence.
  memory.delete('wk1.notes');await start();track();
  await load('auto','noDate');
  assert.equal(chartModel.target?.x,8);
  await load('elsewhere','other');
  assert.ok(!chartModel.target,'An undated save must not carry a route into a conflicting world');
  await load('auto','two');assert.equal(chartModel.target?.x,8);
  await scan([box(1),box(2)]);await scan([]);
  await load('manual','noDate');await load('elsewhere','other');
  click({tab:'storage'});
  assert.notEqual(view().boxMatch,true,'An undated save must not carry a match into another world');
  assert.equal(globals.Cargo.catalog(view()).items[0].count,5);
  // The live scan may still be fresh when a new world reuses a box ID.
  await scan([box(1,31)]);await scan([box(1,31)]);
  assert.equal(view().boxMatch,true);
  await load('manual','one');await periodic();
  assert.equal(view().boxes[0].items[0].count,1,'A previous scan cannot confirm the new save');
  assert.equal(view().backpack.length,0);
  assert.equal($('#source').textContent,'Live position');
  await scan([]);assert.equal(view().boxMatch,null);
  await scan([box(1,19)]);assert.equal(view().boxes[0].items[0].count,19);
  // A later undated snapshot can still belong to the conflicting world.
  memory.delete('wk1.notes');await start();track();
  await load('manual','other');await load('manual','noDate');
  assert.ok(!chartModel.target,'An undated save must not undo a known world conflict');
  assert.equal(JSON.parse(memory.get('wk1.notes')).cargoCreated,original.createdAt);
  await load('manual','one');
  assert.equal(chartModel.target?.x,1,'The original course must recover with its world');

  // Keep the pending saved route separate while the live scan disagrees.
  await scan([box(1,8),box(4,3)]);
  await load('auto','two');
  assert.ok(!chartModel.target,'A mismatched live scan must keep the course paused');
  await load('auto','broken');await load('auto','two');
  offline=true;await periodic();offline=false;
  assert.ok(!chartModel.target);
  if(theme==='helm'){await periodic();await scan([box(2,9)])}
  await scan([{...box(1,10),x:12},box(2,20)]);
  assert.equal(chartModel.target?.x,12,'A matching scan must restore the course at live coordinates');
  assert.equal(JSON.parse(memory.get('wk1.notes')).cargoSource,'auto');
  click({tab:'storage'});
  await load('manual','other');
  assert.equal(view().boxes[0].items[0].count,4);
  offline=true;await periodic();offline=false;await periodic();
  assert.equal(view().boxes[0].items[0].count,4,'A failed poll must not revive the previous world scan');
  change({id:'useFeed',checked:false});await settle();
  change({id:'useFeed',checked:true});await settle();
  assert.equal(view().boxes[0].items[0].count,4,'A feed toggle must not revive the previous world scan');
  await scan([box(1,12),box(2,11)]);
  assert.equal(view().boxes[0].items[0].count,12,'A new scan can confirm the current world');
 }
 Object.assign(state,initial);delete state.inventory;memory.clear();liveReads=initialLiveReads;
 console.log('Latest save rotation, source evidence, transient scan gaps and GPS after decode failures passed in both themes.');
}

async function checkSourceIsolation(){
 const initial={...state},initialLiveReads=liveReads;
 const box=(n,count=1)=>({id:'BP_Inventory_PlayerBox_C'+n,name:'Box '+n,
   x:1+n/100,y:2,z:0,aboard:false,items:[{id:'DA_Food_Nutri-Core',name:'Nutri-Core',count}]});
 const fileA={...save,inventory:{boxes:[box(1,3)],backpack:[]}};
 const fileB={...save,player:{...save.player,x:120},inventory:{boxes:[box(2)],backpack:[]}};
 const select=async value=>{change({id:'slots',value});await settle()};
 const visible=()=>cargoProps.inventory.boxes.map(b=>b.id).join(',');
 for(const theme of ['helm','classic']){
  memory.clear();memory.set('wk1.theme',JSON.stringify(theme));
  state.slots=[{id:'a',tag:'one',at:clock,label:'Manual 1'},{id:'b',tag:'two',at:clock-1000,label:'Manual 2'}];
  const scan=(session,boxes)=>{
   clock+=1000;
   state.live={...tick({session}),seq:clock};
   state.inventory={session,at:clock/1000,boxes};
  };
  scan('first',[box(3,18)]);
  launch({async fetch(url){
   if(!url.startsWith('/api/save?'))return globals.fetch(url);
   const snapshot=structuredClone(url.endsWith('two')?fileB:fileA);
   if(pending?.url===url)await pending.gate;
   return {ok:true,json:async()=>snapshot};
  }});
  await settle();click({tab:'storage'});
  assert.equal(visible(),box(3).id);
  assert.match(html('#status'),/Live storage only/);
  click({action:'sync'});assert.match(html('#dialogin'),/No reliable box match/);
  click({action:'close'});
  cargoProps.onLocate(cargoProps.inventory.boxes[0]);click({track:'box:'+centered.point.boxId});
  assert.equal(chartModel.target?.boxId,box(3).id);
  scan('first',[box(1),box(3)]);await periodic();
  assert.equal(chartModel.target?.boxId,box(3).id,'A new match must keep the same live target');
  scan('first',[box(1)]);await periodic();
  assert.ok(!chartModel.target,'An unloaded live-only target has no known position');
  scan('first',[box(1),box(3)]);await periodic();
  assert.equal(chartModel.target?.boxId,box(3).id,'A temporary unload must not erase a live-only course');
  click({tab:'storage'});cargoProps.onLocate(cargoProps.inventory.boxes[0]);click({track:'box:'+centered.point.boxId});
  assert.equal(chartModel.target?.boxId,box(1).id);
  const manual=state.slots[0];
  state.slots[0]={id:'auto',tag:'auto',at:clock,label:'Autosave'};await periodic();
  assert.equal(chartModel.target?.boxId,box(1).id,'A matched autosave in the same session keeps the current course');
  state.slots[0]=manual;scan('changed',[box(1),box(3)]);await periodic();
  assert.ok(!chartModel.target,'A different session must not carry a route to another slot');
  state.slots[0]={id:'auto',tag:'auto',at:clock,label:'Autosave'};await periodic();
  assert.equal(chartModel.target?.boxId,box(1).id,'The autosave still has its original course');
  click({track:chartModel.target.name});click({tab:'storage'});
  state.slots[0]=manual;scan('first',[box(1),box(3)]);await periodic();
  scan('first',[box(3)]);await periodic();
  assert.equal(visible(),[box(1).id,box(3).id].join(','),'Same session may unload the original box');
  state.slots[0].tag='revised';await periodic();
  assert.equal(visible(),[box(1).id,box(3).id].join(','),'The replacement still contains the matched box');
  scan('first',[box(1)]);await periodic();
  scan('pack-only',[]);state.inventory.backpack=box(3,7).items;await periodic();
  assert.equal(visible(),box(1).id,'The saved box stays available separately from the new live backpack');
  assert.equal(cargoProps.inventory.boxMatch,null);
  assert.equal(globals.Cargo.catalog(cargoProps.inventory).items[0].count,3);
  assert.equal(cargoProps.inventory.backpack[0].count,7);
  assert.match(html('#status'),/Live backpack counted separately/);
  scan('other',[box(3)]);await periodic();
  assert.equal(visible(),box(3).id,'A new live session needs fresh evidence');
  click({tab:'chart'});
  const releasePose=delay('/api/live');
  state.live={...state.live,at:clock+20,seq:clock+20,player:{x:300,y:5}};
  const pose=fastTimer();await settle();
  await select('a');releasePose();await pose;
  assert.equal(chartModel.navigation.x,fileA.player.x);
  assert.match(html('#status'),/Saved only/);
  click({action:'sync'});assert.match(html('#dialogin'),/id="useFeed" disabled/);
  click({action:'close'});click({tab:'quests'});
  assert.match(html('#quests'),/Progress from Manual 1/);
  click({tab:'storage'});assert.equal(visible(),box(1).id);
  cargoProps.onLocate(cargoProps.inventory.boxes[0]);click({track:'box:'+centered.point.boxId});
  assert.equal(chartModel.target.boxId,box(1).id);
  await select('b');
  assert.equal(chartModel.navigation.x,fileB.player.x);assert.ok(!chartModel.target);
  await select('a');
  assert.equal(chartModel.target?.boxId,box(1).id,'The previous slot keeps its course');
  const releaseSave=delay('/api/save?tag=two');
  await select('b');await select('');releaseSave();await settle();
  assert.equal(chartModel.navigation.x,30,'An old manual decode cannot displace the current live pose');
  click({tab:'storage'});assert.equal(visible(),box(3).id);
  change({id:'useFeed',checked:false});await settle();assert.equal(visible(),box(1).id);
  await select('a');await select('');assert.equal(visible(),box(1).id,'Auto respects a previously paused feed');
  state.slots=[];await periodic();await select('a');
  assert.ok(!chartModel.navigation,'A missing selected slot cannot fall through to live');
  click({action:'sync'});assert.match(html('#dialogin'),/Selected save unavailable/);
 }
 Object.assign(state,initial);delete state.inventory;liveReads=initialLiveReads;
 memory.clear();
 console.log('Manual save isolation, unmatched live boxes, delayed reads and slot-specific cargo routes passed.');
}

async function checkRunner(){
  click({tab:'chart'});
  clock+=1000;
  state.live={...tick(),runner:{x:40,y:7,yaw:-90,speed:12.5}};
  await periodic();
  assert.ok(chartModel.runner && !chartModel.driving);
  assert.equal(chartModel.navigation.x,40);
  assert.match(html('#readout'),/8×8 speed.*45\.0 km\/h/);
  assert.doesNotMatch(html('#readout'),/ kn/);
  assert.ok($('#readout').classList.contains('runner'));
  await step({driving:false});
  assert.equal(chartModel.runner,false);
  assert.equal(chartModel.navigation.yaw,125);
  assert.ok(!$('#readout').classList.contains('runner'));
  click({action:'nav'});
  assert.match(html('#dialogin'),/data-nav="runner"/);
  click({nav:'runner'});
  assert.ok(chartModel.runner);
  assert.doesNotMatch(html('#readout'),/ kn|km\/h/);
  await step({driving:false,dx:.1});
  assert.match(html('#readout'),/Course.*Est. speed.*36\.0 km\/h/);
  assert.equal(chartModel.trail.at(-1).runner,true);
  click({nav:'auto'});
  assert.equal(chartModel.runner,false);
  assert.match(html('#readout'),/9\.7 kn/);
  assert.doesNotMatch(html('#readout'),/km\/h/);
}

async function checkFastFeed(){
  click({tab:'chart'});
  // Legacy feeds and saves must not start a second state or save request.
  await fastTimer?.();await settle();
  assert.equal(liveReads,0,'Do not poll /api/live without a sequence number');
  state.slots=[{id:'manual',tag:'fast1',at:clock-30000,label:'Manual 1'}];
  clock=Math.ceil((clock+1)/1000)*1000;
  const second=clock;
  // The adapters timestamp each live file change in milliseconds. Frames
  // share the same whole second and have a monotonically increasing seq.
  const frame=(seq,yaw)=>({...tick({session:'fast',yaw}),at:second,seq});
  state.live=frame(101,10);
  await periodic();await settle();
  assert.equal(chartModel.navigation.yaw,10);
  assert.equal(typeof fastTimer,'function','Register a subsecond live timer');
  const normalBefore=stateReads,saveBefore=saveReads;
  let lastAt=chartModel.sampleAt;
  assert.ok(Number.isFinite(lastAt),'Baseline chart sample needs a timestamp');
  async function fast(sample){
    clock+=100;
    state.live={...sample,at:sample.at+(clock-second)};
    if(sample.at===second) assert.equal(Math.floor(state.live.at/1000),second/1000);
    await fastTimer?.();await settle();
  }
  for(const [seq,yaw] of [[102,22],[103,34],[104,46]]){
    await fast(frame(seq,yaw));
    assert.equal(chartModel.navigation.yaw,yaw,'Turn update between regular polls');
    assert.ok(chartModel.sampleAt>lastAt,'A fresh frame must advance the chart timestamp');
    lastAt=chartModel.sampleAt;
  }
  assert.ok(liveReads>=3,'Expected the lightweight live-only endpoint');
  assert.equal(stateReads,normalBefore,'Subsecond frames must not request save state');
  assert.equal(saveReads,saveBefore,'No save decoding during subsecond turns');

  // The repeated frame deliberately contains a different heading to catch
  // code that redraws a duplicate even with an unchanged sequence number.
  for(const sample of [frame(104,14),frame(102,3),{...frame(105,4),at:second-10000}]){
    await fast(sample);
    assert.equal(chartModel.navigation.yaw,46,'Ignore duplicates, late frames and stale data');
    assert.equal(chartModel.sampleAt,lastAt,'Rejected frames must leave timing alone');
  }
  await fast(frame(106,66));
  assert.equal(chartModel.navigation.yaw,66,'Resume after rejected frames');
  assert.ok(chartModel.sampleAt>lastAt);
  change({id:'useFeed',checked:false});await settle();
  assert.equal(chartModel.navigation.x,save.player.x);
  const readsAtPause=liveReads;
  await fast(frame(107,77));
  assert.equal(liveReads,readsAtPause,'Pause must stop fast requests');
  assert.equal(chartModel.navigation.x,save.player.x);
  assert.match(html('#readout'),/Saved position/);
  change({id:'useFeed',checked:true});await settle();
  assert.equal(chartModel.navigation.yaw,77);
  // A state poll started before the latest pose must not rewind it when
  // it finishes after the lightweight request.
  const finishState=delay('/api/state');
  const slow=periodic();
  await settle();
  await fast(frame(108,88));
  assert.equal(chartModel.navigation.yaw,88,'Resume fast polling after unpausing');
  finishState();await slow;await settle();
  assert.equal(chartModel.navigation.yaw,88,'Keep the later frame on a slow state response');
  const finishLive=delay('/api/live');
  clock+=100;
  state.live={...frame(109,99),at:clock};
  const latePose=fastTimer();
  await settle();
  change({id:'useFeed',checked:false});await settle();
  finishLive();await latePose;await settle();
  assert.equal(chartModel.navigation.x,save.player.x,'Discard a live response that arrived after pause');
  change({id:'useFeed',checked:true});await settle();
  assert.equal(chartModel.navigation.yaw,99);
  state.live=null;clock+=6000;await periodic();await settle();
  const readsAtStop=liveReads;
  await fastTimer?.();await settle();
  assert.equal(liveReads,readsAtStop,'No fast requests after the feed stops');
  assert.equal(chartModel.navigation.x,save.player.x);
}

async function checkDashboard(){
  click({tab:'chart'});click({action:'back'});click({dashboard:'auto'});
  const id='BP_Inventory_PlayerBox_C12';
  const session='boarding';
  const update=async(driving,aboard,backpack,items,age=0)=>{
    clock+=2000;
    state.live=tick({driving,session,speed:driving?5:.03});
    state.live.quests.push({id:'DA_Quest_CU3_SharkQuest',status:'InProgress',tasks:[{index:0,name:'Check <station>',value:2,goal:5}]});
    state.inventory={session,at:(clock-age)/1000,aboard,backpack,pack:{usedSlots:backpack.length,weight:5,maxWeight:20},
      boxes:[{id,name:'Cargo',aboard:true,x:30.04,y:4.98,z:0,items,usedSlots:items.length,weight:25,maxWeight:100}]};
    await periodic();
  };
  const stock=[{id:'DA_Material_Polymer',count:5}];
  await update(true,true,stock,[]);
  assert.match(html('#rail'),/Sailing<\/h2>/);
  assert.doesNotMatch(html('#rail'),/Ship storage/);
  await update(false,true,stock,[]);
  assert.match(html('#rail'),/Aboard<\/h2>/);
  assert.match(html('#rail'),/Backpack .*?Live/);
  assert.match(html('#rail'),/25% by weight/);
  assert.match(html('#rail'),/Polymer<\/span><b>5/);
  assert.match(html('#rail'),/Boxes empty/);
  assert.match(html('#rail'),/Omega Nursery/);
  const scans=saveReads;
  await update(false,true,[],stock);
  assert.match(html('#rail'),/Backpack empty/);
  assert.match(html('#rail'),/Ship storage[\s\S]*Polymer<\/span><b>5/);
  click({stow:'boxes'});
  assert.ok(html('#rail').includes('data-box="'+id+'"'));
  assert.match(html('#rail'),/data-locate-box=/);
  const boxes=state.inventory.boxes;
  for(let i=1;i<36;i++){
    const size=i<6?'':i<11?'_Large':'_Small';
    boxes.push({id:'BP_Inventory_PlayerBox'+size+'_C_'+(45000+i),aboard:true,items:[]});
  }
  boxes.push({id:'BP_Inventory_PlayerBox_Small_C_99999',aboard:false,items:stock});
  clock+=2000;
  state.inventory.at=clock/1000;
  state.live=tick({driving:false,session,speed:.03});
  await periodic();
  assert.match(html('#rail'),/Boxes 36</);
  assert.equal((html('#rail').match(/data-locate-box=/g)||[]).length,36);
  assert.doesNotMatch(html('#rail'),/99999/);
  // Eleven fixed boxes and six loose stacks of three, with no duplicate
  // rows or quantities. The boat can move while the box rows stay identical.
  const mixed=boxes.slice(0,11);
  for(let i=0;i<6;i++){
    const base='BP_Inventory_PlayerBox_Large_C'+(100+i);
    const p={x:30.02+i*.015,y:4.98};
    mixed.push({id:base,...p,z:0,loose:true,items:stock},
      {id:'BP_Inventory_PlayerBox_C'+(200+i),...p,z:1,parentBox:base,items:[]},
      {id:'BP_Inventory_PlayerBox_Small_C'+(300+i),...p,z:2,loose:true,items:stock});
  }
  const sample=async x=>{
    clock+=2000;
    state.inventory={...state.inventory,at:clock/1000,storageVersion:2,boxes:mixed,boat:{x,y:5,z:3,yaw:0}};
    state.live=tick({driving:false,session,speed:5,dx:x-30});
    await periodic();
  };
  await sample(30);
  assert.match(html('#rail'),/Boxes 29</);
  assert.equal((html('#rail').match(/Est\. aboard/g)||[]).length,18);
  click({stow:'items'});
  assert.match(html('#rail'),/Polymer<\/span><b>65</);
  click({stow:'boxes'});
  click({locateBox:mixed[12].id});
  assert.match(html('#deckBody'),/Live estimate/);
  assert.match(html('#deckBody'),/Upper box|Lower box/);
  click({deck:'close'});
  await sample(31);
  assert.match(html('#rail'),/Boxes 11</);
  assert.doesNotMatch(html('#rail'),/Est\. aboard/);
  await update(false,true,[],stock);
  click({locateBox:id});
  assert.ok($('#locator').open);
  assert.match(html('#deckBody'),/Port · left/);
  assert.match(html('#deckBody'),/Live estimate/);
  click({deck:'close'});
  assert.ok(!$('#locator').open);
  assert.ok(!$('#chart').hidden);
  click({cargo:'ship',box:id});
  assert.equal(cargoProps.scope,'ship');
  assert.equal(cargoProps.boxId,id);
  const chosenBox=cargoProps.inventory.boxes.find(b=>b.id===id);
  cargoProps.onLocate(chosenBox,chosenBox.items[0]);
  assert.equal($('#locator').open,true);
  assert.equal($('#storage').hidden,false);
  assert.match(html('#deckBody'),/Polymer.*× 5/);
  assert.equal($('#deckBack').textContent,'Back to storage');
  await update(false,true,[],[{...stock[0],count:3}]);
  assert.match(html('#deckBody'),/Polymer.*× 3/);
  await update(false,false,stock,[]);
  assert.match(html('#deckBody'),/No longer listed/);
  click({deck:'close'});
  assert.equal($('#storage').hidden,false,'Automatic changes keep Storage open');
  click({tab:'chart'});
  assert.match(html('#rail'),/Return to ship/);
  assert.match(html('#rail'),/Nearby locations/);
  assert.ok($('#chart').classList.contains('exploring'));
  assert.match(html('#rail'),/exploreGrid.*exploreNav[\s\S]+?explorePack/);
  assert.match(html('#rail'),/Active quests[\s\S]*Check &lt;station&gt;/);
  assert.doesNotMatch(html('#rail'),/Ship storage/);
  click({dashboard:'aboard'});click({stow:'items'});
  assert.ok(!$('#chart').classList.contains('exploring'));
  await update(true,true,stock,[]);
  assert.match(html('#rail'),/Aboard<\/h2>/);
  assert.match(html('#rail'),/Manual/);
  click({dashboard:'auto'});
  assert.match(html('#rail'),/Sailing<\/h2>/);
  await update(false,true,stock,[],10000);
  assert.doesNotMatch(html('#rail'),/Polymer|Backpack .*?Live/);
  assert.equal(saveReads,scans,'All changes happened without reading a new save');
  delete state.inventory;
}

async function checkLayouts(){
  const classOn=name=>$('#chart').classList.contains(name);
  const stored=mode=>memory.get('wk1.layout.v1.'+mode);
  const action=layout=>click({layout});
  const panels=panel=>{
    action('panels');
    assert.ok($('#layoutPicker').open);
    click({layout:'toggle',panel});
    action('done');
    assert.ok(!$('#layoutPicker').open);
  };
  const edit=()=>{
    action('edit');
    assert.ok(classOn('layoutOn') && classOn('layoutEditing'));
    assert.match(html('#layoutBar'),/Save layout/);
  };
  const hasShip=()=>html('#rail').includes('id="tile-ship"');
  click({dashboard:'explore'});
  assert.match(html('#rail'),/Edit layout/);
  assert.ok(!classOn('layoutOn'));
  edit();
  assert.ok(!hasShip());
  panels('ship');
  assert.ok(hasShip());
  assert.equal(stored('explore'),undefined,'Changes stay in the editor until saved');
  action('save');
  assert.ok(classOn('layoutOn') && !classOn('layoutEditing'));
  const original=stored('explore'),rows=JSON.parse(original);
  assert.ok(rows.some(row=>row.id==='ship'));
  assert.ok(rows.some(row=>row.id==='map'));
  assert.ok(rows.every(row=>['x','y','w','h'].every(k=>Number.isInteger(row[k]))));
  assert.equal(stored('aboard'),undefined);
  assert.equal(stored('sailing'),undefined);
  click({dashboard:'aboard'});
  assert.ok(!classOn('layoutOn'),'Aboard retains its built-in layout');
  click({dashboard:'explore'});
  assert.ok(classOn('layoutOn') && hasShip(),'Returning to Explore restores its saved panels');
  edit();panels('ship');
  assert.ok(!hasShip());
  action('cancel');
  assert.equal(stored('explore'),original);
  assert.ok(hasShip() && !classOn('layoutEditing'),'Cancel restores the saved layout');
  edit();action('reset');
  assert.equal(stored('explore'),original,'Reset remains reversible until saved');
  assert.ok(!hasShip());
  action('undo');
  assert.ok(hasShip());
  action('cancel');

  // Live activity can change as the editor is open in Auto. It must never
  // redirect an in-progress Sailing edit to Aboard or Explore.
  click({dashboard:'auto'});
  const session='editing';
  await step({session,driving:true});
  assert.match(html('#rail'),/Sailing<\/h2>/);
  edit();panels('pack');
  clock+=2000;
  state.live=tick({session,driving:false,speed:0});
  state.inventory={session,at:clock/1000,aboard:true,boxes:[],backpack:[]};
  await periodic();
  assert.ok(classOn('layoutEditing'));
  action('save');
  assert.ok(JSON.parse(stored('sailing')).some(row=>row.id==='pack'));
  assert.equal(stored('aboard'),undefined);
  assert.equal(stored('explore'),original);
  assert.match(html('#rail'),/Aboard<\/h2>/);
  assert.ok(!classOn('layoutOn'));
  click({dashboard:'explore'});
  edit();action('reset');action('save');
  assert.equal(stored('explore'),undefined);
  assert.ok(!classOn('layoutOn') && !classOn('layoutEditing'));
  assert.match(html('#rail'),/exploreGrid/);
  click({dashboard:'sailing'});
  assert.ok(classOn('layoutOn'),'Restoring Explore leaves the Sailing layout intact');
  assert.match(html('#rail'),/id="tile-pack"/);

  // Resize into free space first, then move the map without displacing
  // another panel. A drag in the opposite direction should undo both axes.
  const map=()=>JSON.parse(stored('sailing')).find(row=>row.id==='map');
  const control=handle=>{
    const target=new Field('');
    target.dataset={handle,panel:'map'};
    target.closest=s=>s==='[data-handle]'?target:null;
    return target;
  };
  const key=(handle,key,shiftKey=false)=>{
    listeners.get('keydown')({target:control(handle),key,shiftKey,preventDefault(){}});
  };
  const drag=(handle,dx,dy,release='pointerup')=>{
    const target=control(handle);
    const event={target,button:0,pointerId:1,isPrimary:true,clientX:400,clientY:300,preventDefault(){}};
    listeners.get('pointerdown')(event);
    const end={...event,clientX:event.clientX+dx,clientY:event.clientY+dy};
    listeners.get('pointermove')(end);
    listeners.get(release)(end);
    assert.ok(!classOn('layoutDragging'));
  };
  const start=map();
  edit();
  key('move','ArrowLeft',true);
  key('resize','ArrowUp');
  key('move','ArrowRight');
  key('move','ArrowDown');
  assert.deepEqual(map(),start,'Keyboard edits only change the draft');
  const storage=globals.localStorage,write=storage.setItem;
  try{
    storage.setItem=()=>{throw Error('Storage quota exceeded')};
    action('save');
    assert.ok(classOn('layoutEditing'),'A failed write keeps the draft open for retry');
    assert.match($('#toast').textContent,/Could not save/);
    assert.deepEqual(map(),start);
  }finally{storage.setItem=write}
  action('save');
  assert.deepEqual(map(),{...start,x:start.x+1,y:start.y+1,w:start.w-1,h:start.h-1});
  launch();await settle();
  assert.ok(classOn('layoutOn') && !classOn('layoutEditing'),'Sailing layout survives a restart');
  assert.match(html('#rail'),/id="tile-pack"/);
  edit();
  drag('resize',-90,-60,'pointercancel');
  drag('move',-44,-30);
  drag('resize',44,30);
  action('save');
  assert.deepEqual(map(),start,'Pointer movement and corner resizing persist in both dimensions');
  edit();drag('left',44,0);key('move','Escape');
  assert.ok(!classOn('layoutEditing'));
  assert.deepEqual(map(),start,'Escape restores saved dimensions');
}

async function checkTransitions(){
  // Use an asynchronous view update so the editor and real-time data are
  // tested both with and without native View Transitions support.
  let count=0,reduced=false,skips=0;
  globals.matchMedia=query=>({matches:reduced && query==='(prefers-reduced-motion: reduce)'});
  document.startViewTransition=commit=>{
    ++count;
    const ready=Promise.resolve().then(commit);
    return {ready,finished:ready.then(()=>{}),skipTransition(){++skips}};
  };
  const board=()=>$('#chart').classList;
  const update=async driving=>{
    clock+=1000;
    state.live=tick({driving,session:'motion',speed:driving?5:0});
    state.inventory={session:'motion',at:clock/1000,aboard:true,boxes:[],backpack:[]};
    await periodic();await settle();
  };
  launch();await settle();
  assert.ok(board().contains('layoutOn'));
  assert.equal(count,0,'No transition on startup');
  click({dashboard:'explore'});
  assert.ok(board().contains('viewMotion'));
  await settle();
  assert.ok(!board().contains('viewMotion') && board().contains('exploring'));
  assert.equal(count,1,'Animate a manual change from saved Sailing to built-in Explore');
  click({dashboard:'explore'});
  await update(true);
  assert.equal(count,1,'No transition for a reselected view or a refresh');
  click({dashboard:'auto'});await settle();
  assert.equal(count,2);
  assert.ok(board().contains('layoutOn'));
  assert.match(html('#rail'),/id="tile-pack"/);
  await update(false);
  assert.equal(count,3,'Auto changed from Sailing to Aboard');
  assert.match(html('#rail'),/Aboard<\/h2>/);
  await update(false);
  assert.equal(count,3,'A second Aboard reading keeps the current view');
  await update(true);
  assert.equal(count,4,'Auto restored saved Sailing');
  assert.ok(board().contains('layoutOn'));
  reduced=true;await update(false);
  assert.equal(count,4,'Respect reduced motion when Auto changes views');
  assert.match(html('#rail'),/Aboard<\/h2>/);
  click({dashboard:'sailing'});
  assert.equal(count,4,'Respect reduced motion for manual changes');
  assert.ok(board().contains('layoutOn') && !board().contains('viewMotion'));
  reduced=false;
  click({dashboard:'aboard'});click({dashboard:'explore'});
  await settle();
  assert.equal(skips,1,'A new selection skips the unfinished transition');
  assert.ok(board().contains('exploring') && !board().contains('viewMotion'));
}

async function checkFirstSave(){
  const existing=state.slots;
  state.slots=[];
  launch();await settle();
  assert.equal($('#source').textContent,'No save');
  assert.equal($('#dialog').open,false,'First run never blocks the chart');
  assert.match(html('#rail'),/Start a new game or load a world/);
  assert.match(html('#rail'),/Save once or wait for an autosave/);
  assert.match(html('#readout'),/Chart only/);
  assert.ok(chartModel.navigation==null);
  click({action:'sync'});
  assert.match(html('#dialogin'),/pick it up automatically/);
  assert.doesNotMatch(html('#dialogin'),/No readable save/);
  click({action:'close'});
  offline=true;await periodic();
  assert.doesNotMatch(html('#rail'),/Start a new game/,'A connection failure is not an empty save list');
  offline=false;await periodic();
  assert.match(html('#rail'),/Start a new game/);
  const count=saveReads;
  click({action:'sync'});
  await step({session:'first-world'});
  assert.equal(chartModel.navigation.x,30);
  assert.match(html('#readout'),/Live position/);
  assert.match(html('#status'),/GPS live .* Waiting for first save/);
  assert.match(html('#tanks'),/1780\.0/);
  assert.doesNotMatch(html('#rail'),/Start a new game/);
  assert.match(html('#dialogin'),/Your position is live/);
  assert.equal(saveReads,count,'Live navigation does not require any save');
  state.slots=[{id:'first',tag:'first-save',label:'Autosave',at:clock}];
  await periodic();
  assert.equal(saveReads,count+1,'Auto-detect the first save while live');
  assert.match(html('#dialogin'),/Loaded Autosave/,'An open connection dialog should show the first save');
  click({action:'close'});
  assert.match(html('#status'),/File modified .* GPS live/);
  assert.equal(chartModel.navigation.x,30);
  state.live=null;await periodic();
  assert.equal(chartModel.navigation.x,save.player.x,'Fall back to the new save when live data stops');
  assert.match(html('#readout'),/Saved position/);
  state.slots=[];
  await periodic();
  assert.match(html('#rail'),/Start a new game/);
  state.slots=existing;
  await periodic();
  assert.equal(saveReads,count+2,'Auto-detect a manual save without live tracking');
  assert.doesNotMatch(html('#rail'),/Start a new game/);
  assert.match(html('#readout'),/Saved position/);
  console.log('First-run guidance, live tracking before a save and automatic save detection passed.');
}

async function checkSingleMonitor(){
  memory.clear();
  const storageKey='wk1.dashboardKey';
  const browser=launch();
  await browser.watchkeeperHotkeyReady();
  assert.equal($('#singleMonitor').hidden,true,'No system shortcut in the browser');
  await settle();
  let key='off',reply='ok';
  const calls=[];
  const desktop=()=>launch({location:{origin:'https://watchkeeper.invalid'},async fetch(url,options){
    if(url==='/api/update-info')return {ok:true,json:async()=>({version:'0.1.0-beta.7',repository:''})};
    const prefix='/api/dashboard-hotkey?key=';
    if(!url.startsWith(prefix))return globals.fetch(url,options);
    assert.equal(options.method,'POST');
    assert.equal(options.headers['X-Watchkeeper-Hotkey'],'1');
    const choice=url.slice(prefix.length);
    calls.push([choice,options.headers['X-Watchkeeper-Restore']]);
    if(reply==='ok')key=choice;
    return {ok:true,json:async()=>({status:reply,key})};
  }});
  const open=()=>click({action:'singleMonitor'});
  const save=()=>click({action:'saveDashboardKey'});
  const start=async()=>{
    const host=desktop();await settle();await host.watchkeeperHotkeyReady();return host;
  };
  await start();
  assert.equal($('#singleMonitor').hidden,false);
  assert.equal(calls.length,0,'Key reserved before player opted in');
  open();assert.equal($('#dashboardKey').value,'f8');
  save();save();await settle();
  assert.deepEqual(calls,[['f8',undefined]]);
  assert.equal(memory.get(storageKey),'"f8"');
  assert.equal($('#dialog').open,false);
  assert.equal($('#monitorLabel').textContent,'F8');
  open();reply='conflict';$('#dashboardKey').value='f7';save();await settle();
  assert.equal($('#dialog').open,true);
  assert.match($('#dashboardKeyMessage').textContent,/already in use/);
  assert.equal(memory.get(storageKey),'"f8"');
  assert.equal($('#monitorLabel').textContent,'F8');
  reply='ok';$('#dashboardKey').value='ctrl-alt-w';save();await settle();
  key='off';const host=await start();
  assert.equal(key,'ctrl-alt-w');
  assert.deepEqual(calls.at(-1),['ctrl-alt-w','1']);
  host.watchkeeperHotkeyError('conflict');
  assert.equal($('#monitorLabel').textContent,'Check shortcut');
  open();$('#dashboardKey').value='off';save();await settle();
  assert.equal(memory.get(storageKey),'"off"');
  const count=calls.length;
  await start();assert.equal(calls.length,count);
  memory.set(storageKey,'"unsupported"');
  await start();assert.equal(calls.length,count);
  memory.clear();
  console.log('Single monitor opt-in, key conflicts, restore and disable passed.');
}
async function checkGameLauncher(){
  const existing=state.slots;
  state.slots=[];state.live=null;
  let reply='starting';
  const requests=[];
  launch({async fetch(url,options){
    if(url!=='/api/launch-game')return globals.fetch(url,options);
    requests.push(options);
    return {ok:true,json:async()=>({status:reply})};
  }});
  await settle();
  const button=$('#launchGame'),start=()=>click({action:'launchGame'});
  assert.equal(button.hidden,true,'No desktop launch capability in the browser viewer');
  start();assert.equal(requests.length,0);
  state.gameStatus='closed';await periodic();
  assert.equal(button.hidden,false,'Available without any save, mod or live signal');
  assert.equal(button.disabled,false);
  assert.equal(requests.length,0,'Never launch automatically');
  start();start();
  assert.equal(button.disabled,true);
  await settle();
  assert.equal(requests.length,1);
  assert.equal(requests[0].method,'POST');
  assert.equal(requests[0].headers['X-Watchkeeper-Launch'],'1');
  assert.equal(requests[0].body,undefined);
  assert.match($('#launchLabel').textContent,/Starting/);
  state.gameStatus='starting';await periodic();start();
  assert.equal(requests.length,1);
  state.gameStatus='running';await periodic();start();
  assert.equal(button.hidden,true,'Main menu counts as running even with no save');
  assert.equal(requests.length,1);
  state.gameStatus='closed';await periodic();
  assert.equal(button.hidden,false,'Reappears after exit');
  assert.equal($('#launchLabel').textContent,'Launch Game');
  reply='failed';start();await settle();
  assert.match($('#toast').textContent,/Could not open Steam/);
  assert.equal(button.disabled,false,'A launch failure permits a retry');
  reply='running';start();await settle();
  assert.equal(button.hidden,true,'Steam opened the game between status check and click');
  state.gameStatus='starting';await periodic();
  state.gameStatus='closed';await periodic();
  assert.match($('#toast').textContent,/Check Steam/);
  assert.equal(button.disabled,false,'Steam timeout permits a retry');
  offline=true;await periodic();
  assert.equal(button.hidden,true);
  offline=false;state.gameStatus='unavailable';await periodic();
  assert.equal(button.hidden,true);
  delete state.gameStatus;state.slots=existing;
  console.log('Steam button visibility, launch request, duplicate clicks, game exit and retry passed.');
}
async function checkThemes(){
  memory.clear();launch();await settle();
  const selected=theme=>{
    assert.equal(document.body.dataset.theme,theme);
    assert.equal(chartModel.theme,theme);
  };
  const pick=theme=>{
    click({action:'themes'});
    const choices=html('#dialogin').match(/data-theme-choice="[^"]+"/g);
    assert.deepEqual(choices,['data-theme-choice="helm"','data-theme-choice="classic"']);
    click({themeChoice:theme});
    selected(theme);
  };
  selected('helm');
  click({dashboard:'sailing'});
  assert.match(html('#rail'),/id="wkDials"/);
  assert.match(html('#rail'),/id="wkGuidance"/);
  click({dashboard:'aboard'});
  assert.match(html('#rail'),/id="onboardLocator"/);
  assert.match(html('#rail'),/id="shipSearch"/);
  const saveBoard=()=>{
   click({layout:'edit'});click({layout:'save'});
  };
  saveBoard();
  const original=memory.get('wk1.layout.helm.v1.aboard');
  assert.ok(JSON.parse(original).some(row=>row.id==='locator'));
  pick('classic');
  assert.doesNotMatch(html('#rail'),/id="onboardLocator"/);
  assert.match(html('#rail'),/Ship storage/);
  saveBoard();
  const legacy=memory.get('wk1.layout.v1.aboard');
  assert.ok(JSON.parse(legacy).every(row=>row.id!=='locator'));
  launch();await settle();
  selected('classic');
  pick('helm');
  assert.match(html('#rail'),/id="onboardLocator"/);
  click({dashboard:'explore'});
  assert.equal(chartModel.explore,true);
  assert.match(html('#rail'),/id="packSearch"/);
  assert.match(html('#rail'),/Return to ship/);
  launch();await settle();selected('helm');
  assert.equal(memory.get('wk1.layout.v1.aboard'),legacy);
  assert.equal(memory.get('wk1.layout.helm.v1.aboard'),original);
  console.log('Theme picker, Helm dashboards and independent Classic layouts passed.');
}
async function checkReserves(){
  assert.doesNotMatch(read('style.css'),/\.wkFill\s*\{[^}]*animation|wkFillRise/,'Reserve fills must not animate from empty on live updates');
  save.build=656598;
  const initial=state.slots,priorLive=state.live;
  for(const theme of ['classic','helm']){
    state.live=null;
    memory.clear();memory.set('wk1.theme',JSON.stringify(theme));
    state.slots=[{id:'manual',tag:'fuel1',at:clock,label:'Test <boat>'}];
    save.savedAt=1796297869000;
    save.reserves={main:{diesel:2000,battery:500},diesel:[
      {kind:'container',amount:2000},{kind:'container',amount:2000}],
      battery:[{kind:'portable',amount:500},{kind:'large',amount:9300}],
      petrol:[{kind:'barrel',amount:135},{kind:'large',amount:9630}]};
    const sandbox=launch();await settle();
    click({dashboard:'sailing'});
    assert.doesNotMatch(html('#rail'),/tile-reserves/);
    assert.match(html('#tanks'),/data-action="vesselReserves" aria-pressed="false"/);
    assert.doesNotMatch(html('#tanks'),/wkStoredRow/);
    click({action:'vesselReserves'});
    assert.match(html('#tanks'),/data-action="vesselReserves" aria-pressed="true"/);
    assert.match(html('#tanks'),/Total aboard/);
    assert.equal((html('#tanks').match(/class="wkFill"/g)||[]).length,2);
    assert.match(html('#tanks'),/100% of 6,000 L rated/);
    assert.match(html('#tanks'),/28% of 36.5 kWh rated/);
    assert.match(html('#tanks'),/Rated capacity unavailable/);
    assert.equal(sandbox.reserveGauge('diesel',{fill:0,capacity:2000}).percent,'0%');
    assert.equal(sandbox.reserveGauge('diesel',{fill:.9999,capacity:2000}).percent,'&gt;99%');
    assert.equal(sandbox.reserveGauge('battery',{fill:.001,capacity:6000}).percent,'&lt;1%');
    assert.match(html('#tanks'),/>2,000 L<\/span><strong>6,000 L</);
    assert.match(html('#tanks'),/>10.3 kWh</);
    assert.match(html('#tanks'),/>9,765 L</);
    assert.match(html('#tanks'),/data-action="alerts"/);
    assert.match(html('#tanks'),/Saved Dec /);
    assert.doesNotMatch(html('#rail'),/tile-reserves/);
    click({action:'vesselReserves'});
    assert.match(html('#tanks'),/wkStoredRow/);
    click({action:'vesselGauges'});
    click({action:'vesselGauges'});
    assert.doesNotMatch(html('#tanks'),/wkStoredRow/);
    assert.match(html('#tanks'),/wkProfile|ship\.svg/);
    click({action:'vesselReserves'});
    click({layout:'edit'});click({layout:'panels'});
    assert.match(html('#layoutChoices'),/data-panel="reserves"/);
    click({layout:'toggle',panel:'reserves'});click({layout:'done'});click({layout:'save'});
    assert.match(html('#rail'),/tile-reserves/);
    assert.match(html('#rail'),/>6,000 L</);
    assert.match(html('#rail'),/Rated 36.5 kWh/);
    assert.match(html('#rail'),/Boat 2,000 L · 2 extras 4,000 L/);
    assert.match(html('#rail'),/>10.3 kWh</);
    assert.match(html('#rail'),/>9,765 L</);
    assert.match(html('#rail'),/wkReserveTime">Saved /);
    // The live aggregate and the old gauge values must not enter the saved sum.
    await step();
    click({dashboard:'sailing'});
    assert.match(html('#rail'),/>6,000 L</);
    assert.doesNotMatch(html('#tanks'),/Grid|wkLevel|class="reading"|wkLive|wkProfile|ship\.svg/);
    click({action:'vesselGauges'});
    assert.match(html('#tanks'),/Grid/);
    assert.match(html('#rail'),/tile-reserves/);
    click({action:'vesselReserves'});
    assert.match(html('#tanks'),/>6,000 L</);
    assert.doesNotMatch(html('#tanks'),/7,780 L/);
    click({action:'reserveOptions',reserveKey:'battery'});
    assert.equal(document.activeElement.id,'batterySize');
    assert.match(html('#dialogin'),/Reserve filters/);
    assert.match(html('#dialogin'),/Test &lt;boat&gt;/);
    assert.match(html('#dialogin'),/Extra-large tanks only/);
    $('#dieselSize').value='container';$('#batterySize').value='large';
    $('#petrolSize').value='large';
    $('#dieselMain').checked=false;$('#batteryMain').checked=true;
    $('#reserveForm').onchange();
    assert.equal(html('#dieselPreview'),'4,000 L');
    assert.equal(html('#batteryPreview'),'9.8 kWh');
    assert.equal(html('#petrolPreview'),'9,630 L');
    assert.match(html('#batteryGroups'),/Excluded/);
    assert.match(html('#dieselGroups'),/Tanks × 2/);
    $('#reserveForm').onsubmit({preventDefault(){}});
    assert.equal($('#dialog').open,false);
    assert.match(html('#rail'),/>4,000 L</);
    assert.match(html('#rail'),/>9.8 kWh</);
    assert.match(html('#rail'),/Filtered/);
    assert.match(html('#tanks'),/Selected/);
    assert.match(html('#tanks'),/100% of 4,000 L rated/);
    assert.match(html('#tanks'),/27% of 36 kWh rated/);
    assert.match(html('#tanks'),/>Off<\/span><strong>4,000 L</);
    assert.match(html('#tanks'),/>9.8 kWh</);
    assert.match(html('#tanks'),/>9,630 L</);
    assert.deepEqual(JSON.parse(memory.get('wk1.reserveFilters')),
      {diesel:'container',battery:'large',petrol:'large',dieselMain:false,batteryMain:true});
    state.live=null;
    launch();await settle();click({dashboard:'sailing'});
    assert.match(html('#tanks'),/data-action="vesselReserves" aria-pressed="true"/);
    assert.match(html('#tanks'),/>4,000 L</);
    assert.match(html('#rail'),/>4,000 L</);
    assert.match(html('#rail'),/>9.8 kWh</);
    state.slots[0].tag='fuel2';
    save.reserves={main:{diesel:30,battery:0},diesel:[
      {kind:'large',amount:3.25},{kind:'barrel',amount:210},{kind:'container',amount:null}],battery:[]};
    await periodic();
    assert.match(html('#rail'),/Subtotal · 3.3 L/);
    for(const area of ['#rail','#tanks']){
      assert.match(html(area),/No recorded amount for 1 tank/);
      assert.doesNotMatch(html(area),/1 unread|data-resource="petrol"/);
    }
    assert.match(html('#tanks'),/>Subtotal .*3.3 L</);
    assert.match(html('#tanks'),/Incomplete readings. Fill unavailable/);
    const uncertain={main:{diesel:null,battery:0},diesel:[],battery:[],partial:{diesel:['container']}};
    const warning=filters=>sandbox.reserveWarning('diesel',sandbox.Helm.reserves(uncertain,filters).diesel);
    assert.match(warning({}),/built-in tank.*other storage could not be verified/);
    assert.doesNotMatch(warning({diesel:'large'}),/other storage/);
    assert.doesNotMatch(html('#rail'),/data-resource="petrol"/);
    assert.doesNotMatch(html('#rail'),/>4,000 L</);
    assert.match(html('#rail'),/>0 kWh</);
    state.slots[0].tag='barrels';
    save.reserves.diesel=[{kind:'large',amount:8559.4},{kind:'barrel',amount:null},{kind:'barrel',amount:null}];
    save.reserves.main.diesel=855.9;
    await periodic();
    assert.doesNotMatch(html('#tanks'),/2 barrels/,'A size filter can exclude both missing barrels');
    click({action:'reserveOptions',reserveKey:'diesel'});
    $('#dieselSize').value='portable';$('#dieselMain').checked=true;
    $('#batterySize').value='portable';$('#batteryMain').checked=true;
    $('#petrolSize').value='portable';
    $('#reserveForm').onchange();
    assert.match($('#dieselIssue').textContent,/No recorded amount for 2 barrels/);
    $('#reserveForm').onsubmit({preventDefault(){}});
    for(const area of ['#rail','#tanks']){
      assert.match(html(area),/No recorded amount for 2 barrels/);
      assert.match(html(area),/9,415\.3 L/);
      assert.doesNotMatch(html(area),/2 unread/);
    }
    delete save.reserves;delete save.savedAt;
    state.slots[0].tag='fuel3';await periodic();
    assert.match(html('#rail'),/Could not verify storage/);
    assert.match(html('#tanks'),/Could not verify storage/);
    assert.doesNotMatch(html('#tanks'),/9,415\.3 L/);
    click({action:'vesselGauges'});
    assert.equal(memory.get('wk1.vesselReserves'),'false');
    assert.match(html('#rail'),/tile-reserves/);
    assert.doesNotMatch(html('#rail'),/Subtotal · 3.3 L/);
  }
  const oldInventory=save.inventory,previous=state.inventory;
  const boxes=[{id:'BP_Inventory_PlayerBox_C12',items:[],x:30,y:5,z:3}];
  save.inventory={boxes,backpack:[]};
  save.reserves={main:{diesel:2000,battery:500},diesel:[{kind:'container',amount:500}],battery:[],petrol:[]};
  memory.clear();state.slots=[{id:'manual',tag:'liveFuel',at:clock,label:'Manual 1'}];
  state.live=tick();
  state.inventory={session:'one',at:clock/1000,boxes,boat:{x:30,y:5,z:3,yaw:0},
    reserves:{version:1,count:2,units:{BP_Module_Diesel_Container_C1:{amount:0,capacity:2000},
      BP_Module_Diesel_Container_C2:{amount:567,capacity:2000}}}};
  launch();await settle();click({dashboard:'sailing'});click({action:'vesselReserves'});
  assert.match(html('#tanks'),/Live extras.*Boat saved/);
  assert.match(html('#tanks'),/2,567 L.*6,000 L rated/);
  delete state.inventory.reserves.units.BP_Module_Diesel_Container_C1;
  state.inventory.reserves.count=1;
  await periodic();
  assert.match(html('#tanks'),/2,567 L.*4,000 L rated/);
  state.inventory.at-=10;await periodic();
  assert.doesNotMatch(html('#tanks'),/Live extras/);
  assert.match(html('#tanks'),/2,500 L/);
  save.inventory=oldInventory;state.inventory=previous;delete save.reserves;
  state.slots=initial;state.live=priorLive;memory.clear();
  delete save.build;
  console.log('Saved Reserves panel, filters, separate live gauges and save changes passed in both themes.');
}
async function checkHumans(){
  const person={status:'delivered',pod:null,stats:{intellect:40.000001,patience:10.1199},
    grownAt:1700000000,deliveredAt:1700000042};
  const roster={people:[person,{status:'grown',pod:3,stats:{empathy:0}}],
    pods:[{status:'seed',chilled:false,powered:false,rack:false},
          {status:'growing',rack:true,powered:true},{status:'grown',rack:true,powered:true}]};
  const initialSlots=state.slots;
  for(const theme of ['classic','helm']){
    memory.clear();memory.set('wk1.theme',JSON.stringify(theme));
    state.slots=[{id:'manual',tag:'human1',at:clock,label:'Test'}];
    save.humans=roster;
    save.savedAt=1796297869000;
    save.stats={grown:2,delivered:1,launches:5,locations:90};
    const sandbox=launch();
    await settle();
    click({dashboard:'sailing'});
    assert.doesNotMatch(html('#rail'),/tile-humans/);
    click({layout:'edit'});click({layout:'panels'});
    assert.match(html('#layoutChoices'),/data-panel="humans"/);
    click({layout:'toggle',panel:'humans'});click({layout:'done'});click({layout:'save'});
    assert.match(html('#rail'),/tile-humans/);
    assert.match(html('#rail'),/Pod 01 · unchilled seed · no power/);
    assert.equal(sandbox.humanAlert([{status:'grown',powered:false},{status:'seed',chilled:false}]),'2 pods need attention');
    const tabs=source.match(/<nav>([\s\S]*?)<\/nav>/)[1];
    assert.deepEqual([...tabs.matchAll(/data-tab="(\w+)"/g)].map(m=>m[1]),['chart','quests','storage','book','humans']);
    assert.match(html('#rail'),/data-action="openHumans">View all/);
    click({action:'openHumans'});
    assert.equal($('#humans').hidden,false);
    assert.equal($('#book').hidden,true);
    assert.match(html('#humans'),/Lazarus pods/);
    click({tab:'chart'});click({layout:'edit'});click({layout:'toggle',panel:'humans'});
    click({layout:'cancel'});
    assert.match(html('#rail'),/tile-humans/);
    click({tab:'book'});click({filter:'found'});
    assert.match(html('#book'),/Locations listed in this save · 2 · Game counter · 90/);
    click({filter:'records'});
    assert.match(html('#book'),/Locations \(game counter\)/);
    assert.doesNotMatch(html('#book'),/data-filter="humans"|wkHumanModes/);
    click({tab:'humans'});
    assert.equal($('#book').hidden,true);
    assert.equal($('#humans').hidden,false);
    let page=html('#humans');
    assert.match(page,/<h1>Humans<\/h1>/);
    assert.match(page,/id="humansSearch"/);
    assert.doesNotMatch(page,/data-filter=|id="bookSearch"|class="seg gap2"/);
    for(const term of ['One seed was unchilled','1 started','Human 01','Grown · Pod 03','Delivery records · 1','Off rack · No power','<dd>10.1</dd>','<dd>0</dd>','Saved ',
      'Grown <b>2</b>','Launches <b>5</b>','Pod 01 was without power','2023-11-14T22:13:20.000Z','2023-11-14T22:14:02.000Z'])
      assert.ok(page.includes(term),term);
    assert.doesNotMatch(page,/40\.000001|NaN|undefined|ETA|Launch record|Simulated|%/);
    click({humans:'delivered'});
    assert.match(html('#humans'),/Human 01/);
    assert.doesNotMatch(html('#humans'),/Human 02|Lazarus pods/);
    fire('input',{id:'humansSearch',value:'logic'});
    click({tab:'book'});
    assert.ok($('#humans').hidden&&!$('#book').hidden);
    assert.match(html('#book'),/Locations \(game counter\)/);
    assert.doesNotMatch(html('#book'),/value="logic"/);
    click({tab:'humans'});
    assert.match(html('#humans'),/Delivery history/);
    assert.doesNotMatch(html('#humans'),/value="logic"/);
    click({humans:'pods'});
    assert.match(html('#humans'),/Lazarus pods/);
    assert.doesNotMatch(html('#humans'),/Human 01|Delivery record<\/span>/);
    click({humans:'all'});
    const rows=[{textContent:'Pod 02 Growth started',dataset:{stage:'growing'}},{textContent:'Human 01 Delivered'}],zero={};
    const root={querySelectorAll:()=>rows,querySelector:()=>zero};
    sandbox.filterHumanLog(root,'GROWing');
    assert.deepEqual(rows.map(x=>x.hidden),[false,true]);
    sandbox.filterHumanLog(root,'not found');
    assert.equal(zero.hidden,false);
    sandbox.filterHumanLog(root,'');
    assert.ok(zero.hidden&&rows.every(x=>!x.hidden));
    rows[0].textContent='Pod 01 Unchilled seed';
    rows[1].textContent='Pod 02 Chilled seed';
    sandbox.filterHumanLog(root,'chilled');
    assert.deepEqual(rows.map(x=>x.hidden),[true,false]);
    sandbox.filterHumanLog(root,'chilled seed');
    assert.deepEqual(rows.map(x=>x.hidden),[true,false]);
    sandbox.filterHumanLog(root,'unchilled seed');
    assert.deepEqual(rows.map(x=>x.hidden),[false,true]);
    rows[0].textContent='Pod 01 No power Rack unpowered';
    rows[1].textContent='Pod 02 Pod powered Rack powered';
    sandbox.filterHumanLog(root,'powered');
    assert.deepEqual(rows.map(x=>x.hidden),[true,false]);
    sandbox.filterHumanLog(root,'unpowered');
    assert.deepEqual(rows.map(x=>x.hidden),[false,true]);
    const podText=(powered,rack,rackPowered)=>sandbox.humanPodCard({status:'seed',powered,rack,rackPowered},0).replace(/<[^>]*>/g,' ');
    rows[0].textContent=podText(false,true,true);
    rows[1].textContent=podText(true,true,false);
    sandbox.filterHumanLog(root,'unpowered');
    assert.deepEqual(rows.map(x=>x.hidden),[false,false],'Find either a pod or a rack without power');
    sandbox.filterHumanLog(root,'pod unpowered');
    assert.deepEqual(rows.map(x=>x.hidden),[false,true]);
    sandbox.filterHumanLog(root,'rack unpowered');
    assert.deepEqual(rows.map(x=>x.hidden),[true,false]);
    rows[0].textContent=podText(false,false,null);
    rows[1].textContent=podText(null,true,null);
    for(const q of ['unpowered','no power']){
      sandbox.filterHumanLog(root,q);
      assert.deepEqual(rows.map(x=>x.hidden),[false,true]);
    }
    sandbox.filterHumanLog(root,'powered');
    assert.deepEqual(rows.map(x=>x.hidden),[true,true]);
    const paused={people:[],pods:[{status:'growing',chilled:null,rack:true,paused:true,rackPowered:true,powered:true}]};
    assert.equal(sandbox.humanSummary(paused).chilled,null);
    assert.match(sandbox.humanLog(paused,'all'),/Cooling unknown/);
    // The paused rack view showed 32% and 5:04. These are seconds of growth,
    // not time elapsed on the viewer clock. A completed pod overrides all timers.
    const growth={elapsed:146.06106567382812,duration:450.0584411621094,speed:1,profession:'Nutrient Handler',
      processing:['Nutri-Core'],stats:{intellect:90.50,logic:0}};
    const active={...paused.pods[0],chilled:true,growth};
    const cards={people:[],pods:[{status:'empty'},active]};
    const pausedLog=sandbox.humanLog(cards,'all',clock);
    assert.match(pausedLog,/5:04 left at save<\/b>/);
    const incomplete=sandbox.humanSummary({...cards,podsIncomplete:true});
    assert.deepEqual([incomplete.growing,incomplete.grown,incomplete.chilled],[null,null,null]);
    const conflict=sandbox.humanPersonCard({...person,stats:{},statsUnverified:true},0,false);
    assert.match(conflict,/attributes could not be verified/);
    assert.doesNotMatch(conflict,/No attributes recorded/);
    assert.match(sandbox.humanPersonCard({...person,stats:{}},0,false),/No attributes recorded/);
    for(const term of ['32%','5:04 left','Paused','Nutrient Handler','Nutri-Core','90.5','<dd>0</dd>',
                       'Target profession','value="32"','Pod 02','estimates at save time'])assert.ok(pausedLog.includes(term),term);
    assert.ok(pausedLog.indexOf('Pod 02')<pausedLog.indexOf('Pod 01'));
    assert.equal(sandbox.growthPanelHint(cards.pods),'Pod 02 · Paused · 32% · 5:04 left at save');
    const running={...active,paused:false,growth:{...growth,elapsed:64.05034637451172}};
    assert.match(sandbox.humanPodCard(running,2),/>Growing</);
    for(const speed of [undefined,null,0,-1,NaN,Infinity,'1']){
      const unconfirmed=sandbox.humanPodCard({...running,growth:{...growth,speed}},2);
      assert.match(unconfirmed,/>Growth started</);
      assert.doesNotMatch(unconfirmed,/>Growing<|6:26 left/);
    }
    assert.match(sandbox.humanPodCard(running,2),/14%[\s\S]*6:26 left/);
    assert.equal(sandbox.growthPanelHint([running]),'Pod 01 · 14% · 6:26 left at save');
    assert.equal(sandbox.growthReading({...running,status:'grown'}),null);
    assert.doesNotMatch(sandbox.humanPodCard({...running,status:'grown'},0),/progress|Nutrient Handler/);
    for(const invalid of [{elapsed:null},{duration:null},{duration:-1},{elapsed:-1},{elapsed:NaN},{duration:Infinity},{duration:0},{elapsed:451},{elapsed:growth.duration}]){
      assert.equal(sandbox.growthReading({...active,growth:{...growth,...invalid}}),null);
    }
    for(const speed of [0,2,null,NaN])assert.equal(sandbox.growthReading({...active,growth:{...growth,speed}}).remaining,null);
    assert.equal(sandbox.growthReading({...active,growth:{...growth,elapsed:450}}).percent,99);
    assert.doesNotMatch(sandbox.humanPodCard({...active,growth:{...growth,profession:'<b>',processing:['<script>']}},2),/<script>|<b><\/strong>/);
    const missingCooling=sandbox.humanLog({people:[],pods:[{status:'seed'}]},'all',clock,{},'<slot>');
    assert.match(missingCooling,/Cooling unknown/);
    assert.doesNotMatch(missingCooling,/0 chilled|<slot>/);
    assert.match(missingCooling,/&lt;slot&gt;/);
    save.humans={people:[],pods:[],partial:true};
    state.slots[0].tag='human2';await periodic();
    assert.match(html('#humans'),/may be incomplete/);
    assert.doesNotMatch(html('#humans'),/Human 01|unchilled/);
    assert.match(html('#humans'),/delivered 0 \(counter 1\)/);
    assert.ok(html('#humans').includes(sandbox.humanSource(save.savedAt,'Test')));
    const seated={...person,profession:'Teacher',committee:{name:'HAB_CARE',seat:3,active:true}};
    const sample={people:[seated,{...person,profession:'Room Supervisor'}],pods:[
      {status:'seed',rack:true,powered:true,rackPowered:false,paused:true,chilled:true},
      {status:'seed',rack:false,chilled:false,seedTimeLeft:2828.5,position:{x:69.56995,y:-1.7542}}]};
    const mismatch=sandbox.humanLog(sample,'all',null,{delivered:1},'A',clock);
    for(const part of ['Habitat Care · Seat 03','Teacher','Rack unpowered · Paused','delivered 2 (counter 1)',
      '69.57, -1.75','47 min at save','File modified','Delivery records · 2'])assert.ok(mismatch.includes(part),part);
    const rosterPage=sandbox.humanLog(sample,'committees');
    assert.match(rosterPage,/1 seat recorded/);
    assert.doesNotMatch(rosterPage,/Room Supervisor|Lazarus pods/);
    const batch=sandbox.humanLog(sample,'delivered');
    assert.match(batch,/2 deliveries/);
    assert.equal((batch.match(/class="wkHumanGroup"/g)||[]).length,1);
    assert.doesNotMatch(batch,/Launch time|ETA/);
    assert.equal(sandbox.humanSummary({historyAvailable:false,pods:[],people:[]}).delivered,null);
    assert.equal(sandbox.humanSummary({pods:[],people:[]}).delivered,0);
    assert.equal(sandbox.humanWarning(sample.pods[0]),true);
    const unavailable={...sample,historyAvailable:false,partial:true,people:[]};
    for(const view of ['all','delivered'])assert.match(sandbox.humanLog(unavailable,view),/Human history could not be read/);
    const dates=sandbox.humanLog({...sample,people:[{...person,deliveredAt:null,grownAt:1700001000},
      {...person,deliveredAt:1700000042}]},'delivered');
    assert.ok(dates.indexOf('Delivery date unknown')>dates.indexOf(sandbox.humanDate(1700000042))&&dates.includes(sandbox.humanDate(1700000042)));
    delete save.savedAt;
    state.slots[0].tag='missingTime';await periodic();
    assert.ok(html('#humans').includes(sandbox.humanSource(undefined,'Test',state.slots[0].at)));
    assert.match(html('#humans'),/Delivered <b>1<\/b>/);
    assert.ok(sandbox.humanWarning({status:'growing',powered:false}));
    assert.ok(!sandbox.humanWarning({status:'empty',powered:false}));
    assert.ok(!sandbox.humanWarning({status:'grown',powered:null}));
    assert.equal(sandbox.humanTotal(null),'—');
    assert.equal(sandbox.humanTotal(-1),'—');
    assert.equal(sandbox.humanTotal(0),0);
    delete save.humans;
    state.slots[0].tag='human3';await periodic();
    assert.match(html('#humans'),/No readable human/);
    fire('input',{id:'humansSearch',value:'abc'});
    state.slots=[];await periodic();
    assert.match(html('#humans'),/Load a save/);
  }
  state.slots=initialSlots;
  delete save.stats;
  memory.clear();
  console.log('Independent Humans tab, Logbook filters, saved readings, partial records and save changes passed in both themes.');
}

async function checkWheelClock(){
 for(const theme of ['helm','classic']){
  memory.clear();memory.set('wk1.theme',JSON.stringify(theme));
  state.live=null;launch();await settle();
  assert.equal($('#wheelClock').hidden,true);
  for(const time of ['08:32','09:33','23:59','00:00','24:00','09:60','x',null,'10:48']){
   clock+=1000;state.live={...tick(),gameTime:time};await periodic();
   const ok=['08:32','09:33','23:59','00:00','10:48'].includes(time);
   assert.equal($('#wheelClock').hidden,!ok);
   assert.equal($('#wheelDigits').textContent,ok?time:'');
  }
  for(const [gameTime,sunZ,moonZ,day,night] of [
   ['04:59',.010095,-.050035,false,true],['05:02',-.006238,-.033744,true,true],
   ['05:17',-.041564,.001565,true,false],['14:00',-.819152,.80532,true,false],
   ['22:45',-.038,-.001,true,true],['23:01',.003,-.043,false,true],
   ['00:00',.5,-.5,false,true],['02:00',.819,-.831678,false,true],
   ['02:00',null,2,false,false],['02:00','-1',undefined,false,false]]){
   clock+=1000;state.live={...tick(),gameTime,sunZ,moonZ};await periodic();
   assert.equal($('#wheelClock').dataset.sky,day?'day':night?'night':'unknown');
   assert.equal($('#wheelSun').style.display,day?'':'none');
   assert.equal($('#wheelMoon').style.display,night?'':'none');
   if(day&&night){
    const x=id=>parseFloat($(id).style.transform.slice(10));
    assert.ok(gameTime==='05:02'?x('#wheelSun')<x('#wheelMoon'):x('#wheelSun')>x('#wheelMoon'));
   }
   if(gameTime==='14:00'||moonZ===-.831678)assert.ok(Math.abs(Number($('#wheelTrail').style.strokeDashoffset)-50)<1);
  }
  state.live=null;clock+=7000;await periodic();
  assert.equal($('#wheelClock').hidden,true);
 }
 memory.clear();
 for(const [key,val] of [['slot','manual'],['paused',true]]){
  memory.clear();memory.set('wk1.'+key,JSON.stringify(val));
  clock+=1000;state.live={...tick(),gameTime:'10:55'};launch();await settle();
  assert.equal($('#wheelClock').hidden,true);
 }
 memory.clear();state.live=null;
 console.log('Wheelhouse clock tests passed');
}
async function main(){
  await checkPersonalPins();
  await checkLatestChanges();
  await checkSourceIsolation();
  await checkReserves();
  await checkHumans();
  await checkQuestNames();
  await checkSingleMonitor();
  await checkGameLauncher();
  await checkFirstSave();
  await checkThemes();
  // Run the full original Beta 7 regression set against the Classic layout.
  memory.clear();memory.set('wk1.theme','"classic"');saveReads=0;
  launch();
  await settle();
  assert.equal(updateReads,0,'The browser viewer stays offline on launch');
  assert.equal($('#checkUpdates').id,'checkUpdates');
  click({action:'updates'});await settle();
  assert.equal(updateReads,1);
  assert.match(html('#updateBody'),/Connect to GitHub Releases/);
  click({action:'close'});
  assert.equal($('#dialog').open,false);
  click({action:'feedback'});await settle();
  assert.equal(updateReads,2);
  assert.equal($('#feedbackCopy').disabled,true);
  assert.equal($('#feedbackGitHub').href,undefined);
  $('#feedbackTitle').value='Heading freezes';$('#feedbackTitle').oninput();
  $('#feedbackDetails').value='Turn the boat & check the marker.';$('#feedbackDetails').oninput();
  assert.equal(new URL($('#feedbackGitHub').href).searchParams.get('title'),'[Bug] Heading freezes');
  $('#feedbackKindSuggestion').onclick();
  assert.equal($('#feedbackTitle').value,'');
  $('#feedbackTitle').value='Bigger text';$('#feedbackTitle').oninput();
  $('#feedbackDetails').value='Increase font size';$('#feedbackDetails').oninput();
  assert.equal(new URL($('#feedbackGitHub').href).searchParams.get('title'),'[Suggestion] Bigger text');
  click({action:'close'});click({action:'feedback'});await settle();
  assert.equal($('#feedbackTitle').value,'Bigger text');
  $('#feedbackKindBug').onclick();
  assert.equal($('#feedbackTitle').value,'Heading freezes');
  await $('#feedbackCopy').onclick();
  assert.equal($('#feedbackFallback').hidden,false);
  assert.equal($('#feedbackFallback').value,'[Bug] Heading freezes\n\nTurn the boat & check the marker.\n\nWatchkeeper v0.1.0-beta.1');
  assert.equal($('#feedbackFallback').selectionEnd,$('#feedbackFallback').value.length);
  $('#feedbackClear').onclick();
  assert.equal($('#feedbackTitle').value,'');
  assert.equal($('#feedbackGitHub').href,undefined);
  $('#feedbackClear').onclick();assert.equal($('#feedbackTitle').value,'Heading freezes');
  click({action:'close'});
  assert.equal(saveReads,1);
  await fastTimer?.();await settle();
  assert.equal(liveReads,0,'No fast requests while waiting for gameplay');
  assert.match(html('#readout'),/Saved position/);
  assert.match(html('#tanks'),/765\.0/);
  assert.match(html('#tanks'),/3\.80/);
  assert.equal(chartModel.driving,false);
  assert.equal(chartModel.navigation.x,12);
  assert.ok(chartModel.ports.some(p=>p.discovered && p.name==='Central Warehouse Alpha'));
  click({tab:'quests'});
  assert.match(html('#quests'),/Objective 1/);
  click({quest:'Test Voyage'});
  assert.match(html('#rail'),/Pin to chart/);
  click({qpin:'DA_Quest_TestVoyage'});
  assert.match(html('#rail'),/Pinned quests/);
  assert.deepEqual(JSON.parse(memory.get('wk1.pinned')),['DA_Quest_TestVoyage']);
  await step();
  assert.equal(chartModel.driving,true);
  assert.equal(chartModel.navigation.x,30);
  assert.equal(chartModel.navigation.yaw,0);
  assert.match(html('#readout'),/090°/);
  assert.match(html('#readout'),/9\.7 kn/);
  assert.match(html('#tanks'),/Grid/);
  assert.match(html('#tanks'),/1780\.0/);
  assert.match(html('#tanks'),/8\.40/);
  assert.match(html('#rail'),/Connect &lt;power&gt;.*2 \/ 4/);
  assert.doesNotMatch(html('#rail'),/<power>/);
  await step({yaw:91,amount:3,dx:.05});
  assert.equal(chartModel.navigation.yaw,91);
  assert.match(html('#readout'),/181°/);
  assert.match(html('#rail'),/3 \/ 4/);
  assert.equal(saveReads,1);
  assert.ok(chartModel.trail.length>=2);
  click({action:'nav'});click({nav:'player'});
  assert.equal(chartModel.driving,false);
  assert.equal(chartModel.navigation.yaw,125);
  click({nav:'boat'});
  await step({driving:false,yaw:45});
  assert.equal(chartModel.driving,true);
  assert.match(html('#readout'),/135°/);
  change({dataset:{option:'headingUp'},checked:true});
  assert.equal(chartModel.options.headingUp,true);
  click({nav:'auto'});
  assert.equal(chartModel.driving,false);
  await step({yaw:45});
  assert.equal(chartModel.driving,true);
  clock+=1000;state.live=tick();
  delete state.live.vessel.battery;
  state.live.vessel.diesel=150;
  await periodic();
  assert.match(html('#tanks'),/Mixed/);
  assert.match(html('#tanks'),/Low diesel/);
  assert.match(html('#tanks'),/3\.80/);
  click({action:'alerts'});
  $('#dieselMin').valueAsNumber=100;
  $('#batteryMin').valueAsNumber=.8;
  $('#chime').checked=false;
  $('#limitForm').onsubmit({preventDefault(){}});
  assert.doesNotMatch(html('#tanks'),/Low diesel/);
  assert.equal(JSON.parse(memory.get('wk1.limits')).battery,800);
  clock+=6000;await periodic();
  assert.equal(chartModel.driving,false);
  assert.equal(chartModel.navigation.x,12);
  assert.match(html('#tanks'),/765\.0/);
  assert.match(html('#rail'),/Objective 1/);
  assert.doesNotMatch(html('#rail'),/Connect/);
  assert.match(html('#readout'),/Saved position/);
  click({nav:'boat'});
  assert.equal(chartModel.navigation.x,13);
  assert.match(html('#readout'),/000°/);
  click({nav:'auto'});
  assert.equal(chartModel.navigation.x,12);

  // A position-only mod allows course estimates, never fake tank readings.
  for(const dx of [0,.04]){
    clock+=1000;
    state.live=tick({session:'legacy',dx});
    delete state.live.vessel;delete state.live.quests;
    await periodic();
    assert.match(html('#rail'),/Objective 1/);
    assert.match(html('#tanks'),/765/);
  }
  assert.equal(chartModel.driving,true);
  assert.match(html('#readout'),/Course.*090°/);
  assert.match(html('#readout'),/7\.8 kn/);
  clock+=1000;
  state.live=tick({session:'legacy',dx:.04});
  delete state.live.boat;
  await periodic();
  assert.equal(chartModel.driving,false);
  assert.equal(chartModel.navigation.yaw,125);
  assert.match(html('#tanks'),/765/);
  await step({session:'two'});
  assert.equal(chartModel.trail.at(-1).break,true);
  change({id:'useFeed',checked:false});await settle();
  assert.equal(chartModel.navigation.x,12);
  change({id:'useFeed',checked:true});await settle();
  assert.equal(chartModel.navigation.x,30);
  click({tab:'storage'});
  assert.equal(cargoProps.inventory.boxes[0].id,'test');
  await step({session:'two',dx:.05});
  assert.equal(cargoPosition.x,30.05);
  cargoProps.onLocate(cargoProps.inventory.boxes[0]);
  assert.equal($('#chart').hidden,false);
  assert.equal($('#storage').hidden,true);
  assert.equal(centered.point.x,87);
  assert.equal(centered.point.y,15);
  assert.ok(centered.zoom>=30);
  assert.match(html('#rail'),/Locker &lt;A&gt;/);
  click({track:'box:'+centered.point.boxId});
  assert.equal($('#steer').hidden,false);
  assert.match(html('#steer'),/ETA/);

  // A moving or renamed box is still the same object between save revisions.
  state.slots[0].tag='slot-moved';
  save.inventory.boxes[0].x=55;
  save.inventory.boxes[0].name='New locker';
  await step({session:'two'});
  assert.equal(chartModel.target?.x,55,'Target follows the box ID after moving');
  assert.match(chartModel.target.name,/New locker/);
  state.slots[0].tag='slot-empty';
  save.inventory.boxes=[];
  await step({session:'two'});
  assert.ok(chartModel.target==null,'No active route to a removed box');
  assert.equal($('#steer').hidden,true);
  assert.ok(!chartModel.ports.some(p=>p.boxId==='test'));
  click({tab:'book'});click({filter:'found'});
  assert.match(html('#book'),/Central Warehouse Alpha/);
  click({filter:'trip'});
  assert.match(html('#book'),/data-endpoint=/);
  click({tab:'chart'});
  clock+=1000;state.live=tick();state.live.quests[0].status='Completed';
  await periodic();
  assert.equal($('#count').textContent,'');
  assert.doesNotMatch(html('#rail'),/Pinned quests/);
  offline=true;await periodic();
  assert.equal($('#source').textContent,'Offline');
  assert.equal(chartModel.navigation.x,12);
  offline=false;state.live=null;state.slots=[];
  await periodic();
  assert.ok(chartModel.navigation==null);
  assert.match(html('#readout'),/Chart only/);
  await step();
  assert.match(html('#readout'),/Live position/);
  assert.match(html('#tanks'),/Grid/);
  assert.match(html('#rail'),/2 \/ 4/);
  click({tab:'storage'});
  assert.ok(cargoProps.inventory==null);
  await checkRunner();
  await checkFastFeed();
  await checkDashboard();
  await checkLayouts();
  await checkTransitions();
  const updateRequests=[];
  const repo='DirtNasty1/Watchkeeper';
  launch({location:{origin:'https://watchkeeper.invalid'},async fetch(url,options){
    if(!url.startsWith('/api/update')&&!url.startsWith('/api/install-update'))return globals.fetch(url,options);
    updateRequests.push(url);
    if(url==='/api/update-info')return {ok:true,json:async()=>({version:'0.1.0-beta.2',repository:repo,canInstall:true})};
    if(url==='/api/updates?repo='+repo && options.headers['X-Watchkeeper-Check']==='1')
      return {ok:true,json:async()=>[{tag_name:'v0.1.0-beta.3',draft:false,assets:[
        {name:'Watchkeeper-Windows-0.1.0-beta.3.zip',state:'uploaded',digest:'sha256:'+'4'.repeat(64)}]}]};
    throw Error('Unexpected update request '+url);
  }});
  await settle();
  assert.equal($('#dialog').open,true);
  assert.match(html('#updateBody'),/Patch notes/);
  assert.match(html('#updateBody'),/Later/);
  assert.match(html('#checkUpdates'),/Update available/);
  assert.ok($('#checkUpdates').classList.contains('updateReady'));
  click({action:'close'});await periodic();
  assert.equal($('#dialog').open,false);
  click({action:'updates'});await settle();
  assert.match(html('#updateBody'),/Download &amp; Install Update/);
  click({action:'close'});await periodic();await settle();
  assert.deepEqual(updateRequests,['/api/update-info','/api/updates?repo='+repo]);
  console.log('Desktop opens patch notes once and keeps the update available after Later.');
  await checkWheelClock();
  console.log('App integration passed for custom layouts, view transitions, automatic dashboard views, inventory changes, navigation, subsecond turns, live and saved readings, quest pins, settings, storage chart links, history and disconnects.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
