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
let periodic, fastTimer, chartModel, centered, cargoProps, cargoPosition, pending;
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
  makeChart:()=>chart,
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
  assert.match(html('#status'),/Saved .* GPS live/);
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
async function main(){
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
  click({track:centered.point.name});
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
  console.log('App integration passed for custom layouts, view transitions, automatic dashboard views, inventory changes, navigation, subsecond turns, live and saved readings, quest pins, settings, storage chart links, history and disconnects.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
