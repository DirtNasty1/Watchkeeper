'use strict';
// Synthetic bridge and save snapshots. No game, server, or save files needed.
const assert=require('node:assert/strict');
const test=require('node:test');
require('./deck.js');
require('./dashboard.js');
const {merge,capacity,fresh,mode,nearDeck}=globalThis.Dashboard;
const now=1800000000000;
const metal=(count=4)=>({id:'DA_Material_ScrapMetal',count});
const wire=(count=7)=>({id:'DA_Part_Copper_Wire',count});
const ship='BP_Inventory_PlayerBox_C78231';
const shore='BP_Inventory_PlayerBox_Large_C_48332';
const saved={
 backpack:[{...metal(),name:'Scrap Metal'}],pack:{usedSlots:2,maxSlots:null},
 boxes:[
  {id:ship,name:'Parts',x:5,y:4,z:1,aboard:true,items:[{...wire(),name:'Copper Wire'}],usedSlots:3},
  {id:shore,name:'Dock',x:9,y:2,z:0,aboard:false,items:[{...metal(13),name:'Scrap Metal'}],usedSlots:1}
 ]
};
const getBox=(inventory,id)=>inventory.boxes.find(b=>b.id===id);
const point=(x,y=0,z=0)=>({x,y,z});
const live=(player=point(.02),vessel={driving:false,yaw:0})=>
 ({at:now,session:'world',player,boat:point(0),vessel});
const auto=(pose,previous=null,offset=0,manifest=null,reading=null)=>
 mode('auto',pose,null,manifest,reading,previous,now+offset);

test('The 8×8 stays in Explore even alongside the barge unless a dashboard is pinned',()=>{
 const pose=live(point(0),{driving:true});
 const reading={runner:true,direct:true};
 assert.equal(auto(pose,null,0,{aboard:true},reading).name,'explore');
 assert.equal(mode('aboard',pose,null,null,reading,null,now).name,'aboard');
});

test('Unmatched live cargo cannot add a second world to a saved inventory',()=>{
 const added={id:'BP_Inventory_PlayerBox_C99',items:[metal(5)]};
 const unmatched=merge(saved,{boxes:[added,{id:ship,items:null}]});
 assert.equal(unmatched.boxMatch,false,'Malformed rows cannot establish an actor match');
 assert.deepEqual(unmatched.boxes.map(b=>b.id),[added.id]);
 assert.equal(unmatched.backpack,null,'Do not count the saved backpack alongside unrelated live cargo');
 assert.equal(unmatched.pack,undefined);
 const empty=merge(saved,{boxes:[],backpack:[]},null,null,unmatched.boxMatch);
 assert.equal(empty.boxMatch,false);
 assert.deepEqual(empty.boxes,[]);
 assert.deepEqual(empty.backpack,[]);
 const clash={id:ship,items:[],aboard:true};
 const ambiguous=merge(saved,{boxes:[clash,added]},null,null,empty.boxMatch);
 assert.equal(ambiguous.boxMatch,false,'One ID among two otherwise different sets is not enough');
 assert.deepEqual(ambiguous.boxes.map(b=>b.id),[ship,added.id]);
 assert.equal(ambiguous.backpack,null);
 assert.equal(ambiguous.boxes[0].x,undefined,'Do not borrow a matching name or position');
 assert.notEqual(ambiguous.boxes[0].name,'Parts');
 assert.ok(!Deck.model(ship,ambiguous,{inventory:saved,boat:{x:5,y:4,yaw:0}}).target);
 const linked=merge(saved,{boxes:[{id:ship,items:[]},{id:shore,items:[]},added]},null,null,ambiguous.boxMatch);
 assert.equal(linked.boxMatch,true);
 assert.equal(linked.boxes.length,3,'Match re-enables saved boxes outside the live scan');
 const unloaded=merge(saved,{boxes:[]},null,null,linked.boxMatch);
 assert.equal(unloaded.boxMatch,true,'A valid empty scan retains the existing source match');
 const distant=merge(saved,{boxes:[added]},null,null,unloaded.boxMatch);
 assert.deepEqual(getBox(distant,shore),saved.boxes[1]);
 assert.equal(distant.boxMatch,true);
 assert.deepEqual(saved.boxes.map(b=>b.id),[ship,shore]);
});

test('Backpack and box totals stay separate until a valid box joins the sources',()=>{
 const scan={boxes:[],backpack:[wire(2)]};
 const unlinked=merge(saved,scan);
 assert.deepEqual(unlinked.boxes,saved.boxes,'A backpack alone cannot rule out the saved world');
 assert.equal(unlinked.boxMatch,null);
 assert.equal(unlinked.boxes.some(b=>b.live),false);
 assert.deepEqual(unlinked.backpack,[{...wire(2),name:'Copper Wire'}]);
 const matched=merge(saved,{boxes:[{id:ship,items:[]}]},null,null,unlinked.boxMatch);
 const partial=merge(saved,scan,null,null,matched.boxMatch);
 assert.equal(partial.boxMatch,true);
 assert.deepEqual(partial.boxes,saved.boxes,'Confirmed sources can use saved boxes outside the current scan');
 assert.deepEqual(partial.backpack,unlinked.backpack);
 const noBoxes=merge({...saved,boxes:[]},{boxes:[{id:ship,items:[metal(3)]}]});
 assert.equal(noBoxes.backpack,null,'Live boxes alone cannot borrow a backpack from a boxless save');
});

test('A transfer replaces both affected inventories, including the emptied backpack',()=>{
 const before=structuredClone(saved);
 const snapshot={backpack:[],pack:{usedSlots:0,maxSlots:12},
  boxes:[{id:ship,items:[metal(1),metal(3),wire(0)],usedSlots:2,maxSlots:10}]};
 const merged=merge(saved,snapshot);
 assert.deepEqual(merged.backpack,[]);
 assert.equal(merged.pack.live,true);
 assert.equal(capacity(merged.pack).pct,0);
 const changed=getBox(merged,ship);
 assert.equal(changed.live,true);
 assert.deepEqual(changed.items,[{...metal(4),name:'Scrap Metal'}]);
 assert.equal(changed.usedSlots,2,'Multiple occupied slots may contain one item type');
 assert.equal(capacity(changed).pct,20);
 assert.deepEqual(getBox(merged,shore),saved.boxes[1]);
 assert.ok(!getBox(merged,shore).live);
 assert.deepEqual(saved,before);
 const reverse=merge(saved,{backpack:[wire(2)],boxes:[{id:ship,items:[]}]});
 assert.deepEqual(reverse.backpack,[{...wire(2),name:'Copper Wire'}]);
 assert.equal(reverse.pack.usedSlots,null,'No inferred capacity from the count of item types');
 assert.ok(getBox(reverse,ship).live);
 assert.deepEqual(getBox(reverse,ship).items,[]);
 assert.equal(getBox(reverse,ship).usedSlots,0);
});

test('Live actor spelling variants preserve saved routing IDs, names, and attachment evidence',()=>{
 const merged=merge(saved,{boxes:[
  {id:'BP_Inventory_PlayerBox_C_78231',items:[wire(5)],x:11,y:21,z:4},
  {id:'BP_Inventory_PlayerBox_Large_C48332',items:[],x:NaN,y:3}
 ]});
 assert.equal(merged.boxes.length,2);
 const a=getBox(merged,ship),b=getBox(merged,shore);
 assert.equal(a.aboard,true);assert.equal(b.aboard,false);
 assert.equal(a.name,'Parts');assert.equal(b.name,'Dock');
 assert.deepEqual([a.x,a.y,a.z,a.livePosition],[11,21,4,true]);
 assert.deepEqual([b.x,b.y,b.z,b.livePosition],[9,2,0,false]);
 assert.deepEqual(merged.backpack,saved.backpack);
 assert.deepEqual(merged.pack,saved.pack);
 const moved=merge(saved,{boxes:[
  {id:ship,items:[],aboard:false,name:'Moved'},
  {id:shore,items:[wire()],aboard:true,name:'Moved'}
 ]});
 assert.equal(getBox(moved,ship).aboard,false);
 assert.equal(getBox(moved,shore).aboard,true);
 assert.deepEqual(moved.boxes.map(b=>b.name),['Moved','Moved']);
 assert.notEqual(moved.boxes[0].id,moved.boxes[1].id);
});

test('Signed box IDs match across save, live, stack and deck without losing the sign',()=>{
 const base='BP_Inventory_PlayerBox_C',negative=base+'_-78231',child='BP_Inventory_PlayerBox_Small_C-2';
 const original={boxes:[saved.boxes[0],{...saved.boxes[0],id:negative,name:'Spare'}]};
 const prior=merge(original,{boxes:[{id:negative,items:[]}]});
 const result=merge(original,{boxes:[
  {id:base+'-78231',items:[wire(6)],aboard:true},
  {id:negative,items:[wire(10)],aboard:true},
  {id:child,items:[],parentBox:base+'_-78231'},
  ...['--1','-_1','-','-9x','-'+'5'.repeat(21)].map(s=>({id:base+s,items:[],aboard:true}))
 ]},null,null,prior.boxMatch);
 assert.equal(result.boxes.length,3);
 assert.equal(getBox(result,negative).items[0].count,6);
 assert.equal(getBox(result,negative).name,'Spare');
 assert.deepEqual(getBox(result,ship),saved.boxes[0]);
 assert.equal(getBox(result,child).aboard,true);
 assert.equal(Deck.model(base+'-78231',result,{inventory:original}).box.id,negative);
});

test('A small box keeps its saved identity when live, even with the same number as a standard box',()=>{
 const id='BP_Inventory_PlayerBox_Small_C_78231';
 const input={boxes:[...saved.boxes,{id,name:'Cables',aboard:true,items:[wire(3)]}]};
 const prior=merge(input,{boxes:[{id,items:[]}]});
 const result=merge(input,{boxes:[
  {id:'BP_Inventory_PlayerBox_Small_C78231',items:[wire(7)]},
  {id,items:[wire(7)]},
  {id:'BP_Inventory_PlayerBox_Small_C123',aboard:true,items:[]},
  {id:'BP_Inventory_Container_Small_C124',aboard:true,items:[]}
 ]},null,null,prior.boxMatch);
 assert.equal(result.boxes.length,4);
 assert.equal(getBox(result,id).name,'Cables');
 assert.equal(getBox(result,id).items[0].count,7);
 assert.equal(getBox(result,id).aboard,true);
 assert.equal(getBox(result,'BP_Inventory_PlayerBox_Small_C123').name,'Small box');
 assert.equal(getBox(result,ship).name,'Parts');
});

test('An unloaded box is different from an empty one, and duplicate actors never inflate totals',()=>{
 assert.deepEqual(merge(saved,{boxes:[]}),saved);
 const prior=merge(saved,{boxes:[{id:ship,items:[]}]});
 const merged=merge(saved,{boxes:[
  {id:ship,items:[wire(3)]},{id:'BP_Inventory_PlayerBox_C_78231',items:[wire(3)]},
  {id:'BP_Inventory_PlayerBox_Large_C1900',items:[metal()],name:'  <A>\u0000\u202e  '},
  {id:'BP_Inventory_Invalid_C1901',items:[metal()]},null
 ]},null,null,prior.boxMatch);
 assert.equal(merged.boxes.length,3);
 assert.equal(getBox(merged,ship).items[0].count,3);
 assert.deepEqual(getBox(merged,shore),saved.boxes[1]);
 const added=getBox(merged,'BP_Inventory_PlayerBox_Large_C1900');
 assert.equal(added.aboard,null);assert.equal(added.livePosition,false);
 assert.equal(added.name,'A');
});

test('A rotated barge picks up loose boxes and supported tiers, excluding the dock and unknown attachments',()=>{
 const boat={...point(30,5,3),yaw:90};
 const rows=[
  // Local forward, starboard, up in metres.
  [14,5.7,-3],[-.61,-5,-2.28],[14,5.7,-1],[14,5.7,1],[14,5.7,3],[14,5.7,5],
  [0,6.5,-2],[16,0,-2],[2,0,-5],[1,0,6],[2,2,-2],[2,2,-2],[2,2,null]
 ].map(([f,s,h],i)=>({id:ship+i,items:[],x:30-s/100,y:5+f/100,z:h==null?null:3+h,aboard:null,loose:true}));
 rows[10].aboard=false;
 delete rows[11].loose;
 const source={boxes:rows.reverse()},copy=structuredClone(source);
 const result=merge(source,null,boat);
 assert.equal(result.boxes.filter(b=>b.aboard).length,6);
 for(let i=0;i<6;i++)assert.equal(getBox(result,ship+i).estimatedAboard,true);
 assert.equal(getBox(result,ship+10).aboard,false);
 assert.deepEqual(source,copy);
 for(const frame of [null,{...boat,yaw:null},{...boat,z:NaN},{...boat,x:Infinity}]){
  assert.equal(merge(source,null,frame).boxes.some(b=>b.aboard),false);
 }
});

test('A stack follows its own base regardless of order, while invalid or detached links cannot establish a ship',()=>{
 const boat={...point(0),yaw:0};
 const box=(i,parent,extra={})=>({id:ship+i,items:[],...point(.01,0,-2),aboard:null,
  ...(parent!=null?{parentBox:(ship+parent).replace('_C','_C_')}:{}),...extra});
 const source={boxes:[
  box(2,1),box(1,0),box(0,null,{aboard:true}),box(3,4),box(4,null,{aboard:false}),
  box(5,6),box(6,5),box(7,7),box(8,88),box(9,0,{x:1}),
  box(10,11),box(11,null,{loose:true}),box(12,0,{aboard:false})
 ]};
 const result=merge(source,null,boat);
 assert.deepEqual(result.boxes.filter(b=>b.aboard).map(b=>b.id),[2,1,0,10,11].map(i=>ship+i));
 assert.equal(getBox(result,ship+3).aboard,false);
 assert.equal(getBox(result,ship+2).estimatedAboard,undefined);
 assert.equal(getBox(result,ship+10).estimatedAboard,true);
 const partial={storageVersion:2,boat,boxes:[box(1,0)]};
 assert.equal(getBox(merge(source,partial,boat),ship+1).aboard,null,'A live stack needs a live base');
});

test('A moved box cannot inherit a saved mounting point or mix boat and box readings from different times',()=>{
 const boat={...point(5,4,3),yaw:0},old={...saved.boxes[0],shipLocal:{forward:1,starboard:0,up:-2}};
 const source={boxes:[old]};
 const scan={storageVersion:2,boat,boxes:[{id:ship,items:[wire()],loose:true,...point(5.03,4,1)}]};
 const read=(s,pose)=>getBox(merge(source,s,boat,pose),ship);
 const match=read(scan);
 assert.equal(match.estimatedAboard,true);
 assert.equal(match.shipLocal,undefined);
 assert.ok(Math.abs(match.deckOffset.forward-3)<1e-7);
 assert.equal(read({...scan,boat:{...boat,x:7}}).aboard,null);
 assert.equal(read({...scan,boat:null},live()).aboard,null);
 assert.equal(read({...scan,boxes:[{id:ship,loose:true,items:[]}]}).aboard,null);
 assert.equal(read({...scan,boxes:[{...scan.boxes[0],aboard:false}]}).aboard,false);
 assert.equal(merge(source,null,boat).boxes[0],old);
});

test('Older mod needs explicit saved loose evidence, a matching session and a nearly stationary boat',()=>{
 const boat={...point(0),yaw:0},pose=live();
 const source={boxes:[{...saved.boxes[0],aboard:null,loose:true},saved.boxes[1]]};
 const scan={at:now/1000,session:pose.session,boxes:[ship,shore].map(id=>({id,items:[],aboard:false,...point(.03,0,-2)}))};
 const result=merge(source,scan,boat,pose);
 assert.equal(getBox(result,ship).estimatedAboard,true);
 assert.equal(getBox(result,shore).aboard,false);
 for(const p of [null,{...pose,session:'other'},{...pose,at:now+2300},{...pose,vessel:{yaw:0,speed:5}}])
  assert.equal(getBox(merge(source,scan,boat,p),ship).aboard,false);
 assert.equal(getBox(merge(source,{...scan,boat,storageVersion:2},boat,pose),ship).aboard,false);
});

test('Reject malformed containers as a unit while allowing unaffected live sources',()=>{
 for(const bad of [null,{},[null],[{count:7,id:'not-an-asset'}],[metal(-1)],[metal(1.5)],
   [metal(Infinity)],[metal('4')],[metal(600000000),metal(600000000)],Array(16385).fill(wire())]){
  const merged=merge(saved,{backpack:bad,pack:{maxSlots:75},boxes:[
   {id:ship,items:[metal(1),{id:'bad',count:4}]},{id:shore,items:[]}
  ]});
  assert.deepEqual(merged.pack,saved.pack);
  assert.deepEqual(merged.backpack,saved.backpack);
  assert.deepEqual(getBox(merged,ship),saved.boxes[0]);
  assert.ok(getBox(merged,shore).live);
 }
 assert.deepEqual(merge(saved,{boxes:Array(2049).fill({id:ship,items:[]})}),saved);
});

test('Saved-only, missing and live-only inventories preserve unknown versus empty sources',()=>{
 assert.deepEqual(merge(saved,null),saved);
 assert.equal(merge(null,null),null);
 assert.equal(merge(null,{aboard:true}),null);
 const emptyPack=merge(null,{backpack:[]});
 assert.ok(emptyPack.pack.live);
 assert.deepEqual(emptyPack.backpack,[]);
 assert.deepEqual(emptyPack.boxes,[]);
 const noPack=merge(null,{boxes:[{id:ship,items:[wire(6)],aboard:true}]});
 assert.equal(noPack.backpack,null);
 assert.ok(!noPack.pack);
 assert.equal(noPack.boxes[0].items[0].count,6);
 assert.equal(noPack.boxes[0].aboard,true);
});

test('Only positive, consistent capacity evidence enables a percentage',()=>{
 for(const entry of [null,{},saved.pack,{usedSlots:0},{usedSlots:3,maxSlots:0},
  {usedSlots:3,maxSlots:1},{usedSlots:3.5,maxSlots:8},{usedSlots:-1,maxSlots:8},
  {weight:5,maxWeight:Infinity},{weight:NaN,maxWeight:4},{weight:-1,maxWeight:8},
  {maxSlots:10},{maxWeight:9}])assert.equal(capacity(entry).pct,null);
 assert.equal(capacity({usedSlots:1}).label,'1 slot used');
 assert.equal(capacity({usedSlots:2,maxSlots:8}).pct,25);
 assert.equal(capacity({weight:0,maxWeight:10}).pct,0);
 assert.equal(capacity({weight:2,maxWeight:5}).pct,40);
 assert.equal(capacity({weight:11,maxWeight:10}).pct,100,'A bar must fit even when overweight');
 const invalid=merge(null,{backpack:[wire(),metal()],pack:{usedSlots:1,maxSlots:9}});
 assert.equal(capacity(invalid.pack).pct,null,'Contradictory slot metadata must not generate a meter');
});

test('Sidecar is accepted only for the matching live session and less than eight seconds',()=>{
 const current=live(), raw={at:now/1000,session:current.session,backpack:[]};
 assert.deepEqual(fresh(raw,current,now+7999),raw);
 assert.equal(fresh(raw,current,now+8000),null);
 assert.equal(fresh(raw,current,now-8000),null);
 assert.equal(fresh({...raw,at:now},current,now),null,'Seconds and milliseconds must not be mixed');
 for(const at of [null,NaN,Infinity,'1800000000',undefined])
  assert.equal(fresh({...raw,at},current,now),null);
 for(const pose of [null,{},{session:''},{session:'other-world'}])
  assert.equal(fresh(raw,pose,now),null);
 assert.equal(fresh(null,current,now),null);
 assert.deepEqual(merge(saved,fresh(raw,current,now+8100)),saved);
});

test('Manual dashboard choices stay locked until Auto is selected',()=>{
 for(const name of ['sailing','aboard','explore']){
  const manual=mode(name,live(point(1),{driving:true}),null,{aboard:false},null,null,now);
  assert.equal(manual.name,name);
  assert.equal(manual.basis,'Manual');
  assert.equal(mode(name,null,null,null,null,null,now).name,name);
  assert.equal(auto(live(point(.5)),manual).name,'explore');
  assert.equal(auto(live(),manual).name,'aboard');
 }
});

test('Helm state, reported attachment, and estimates take priority in that order',()=>{
 const sailing=auto(live(point(.02),{driving:true}),null,0,{aboard:false});
 assert.equal(sailing.name,'sailing');
 assert.equal(sailing.basis,'Auto');
 const disembark=auto(live(),sailing,1,{aboard:true});
 assert.equal(disembark.name,'aboard');
 assert.equal(disembark.basis,'Auto');
 const land=auto(live(),disembark,2,{aboard:false});
 assert.equal(land.name,'explore','An explicit report beats proximity');
 assert.equal(auto(live(point(.5)),land,3,{aboard:true}).name,'aboard');
 const moving={auto:true,driving:true};
 assert.equal(auto(live(),null,0,null,moving).name,'aboard','Explicit helm release beats estimated travel');
 const inferred=auto(live(point(.02),{}),null,0,null,moving);
 assert.equal(inferred.name,'sailing');assert.equal(inferred.basis,'Estimated');
 assert.equal(auto(live(),inferred,5).name,'aboard','Leaving the helm must reveal the onboard dashboard immediately');
});

test('Deck proximity respects the yaw, vertical position and edge margin',()=>{
 const boat=point(0);
 assert.ok(nearDeck(point(.14),boat,0,false));
 assert.ok(!nearDeck(point(.14),boat,90,false));
 assert.ok(nearDeck(point(0,.14),boat,-90,false));
 assert.ok(!nearDeck(point(0,0,-8),boat,0,false));
 assert.ok(!nearDeck(point(0,0,16),boat,0,false));
 assert.ok(!nearDeck(point(0,.073),boat,0,false));
 assert.ok(nearDeck(point(0,.073),boat,0,true));
 assert.ok(!nearDeck(point(0),null,0,true));
});

test('Brief estimated excursions cancel, sustained transitions settle and new sessions reset',()=>{
 const deck=live(),land=live(point(.5));
 let current=auto(deck);
 assert.equal(current.name,'aboard');assert.equal(current.basis,'Estimated');
 current=auto(land,current,100);
 assert.equal(current.name,'aboard');
 current=auto(deck,current,950);
 current=auto(land,current,1550);
 current=auto(land,current,2649);
 assert.equal(current.name,'aboard','Crossing back on deck resets the pending time');
 current=auto(land,current,2650);
 assert.equal(current.name,'explore');
 current=auto(deck,current,2800);
 assert.equal(current.name,'explore');
 assert.equal(auto(deck,current,3900).name,'aboard');
 assert.equal(auto({...deck,session:'fresh'},current,2801).name,'aboard');
});

test('Saved view remains an estimate and live data never borrows a missing boat from a save',()=>{
 const pose=live();
 const choice=mode('auto',null,pose,null,null,null,now);
 assert.equal(choice.name,'aboard');assert.equal(choice.basis,'Saved estimate');
 assert.equal(mode('auto',null,live(point(.25)),null,null,null,now).name,'explore');
 assert.equal(mode('auto',{...pose,boat:null},pose,null,null,null,now).name,'explore');
 assert.equal(mode('auto',null,null,null,null,null,now).name,'sailing');
});

test('Equal container labels preserve IDs and paired deck positions without generated suffixes',()=>{
 const boxes=['Resources','Resources','Kit #12',undefined].map((name,i)=>({
  name,id:'BP_Inventory_PlayerBox_C'+(12000+i),items:i?[metal()]:[],aboard:true,x:.05,y:i?.03:-.03,z:1
 }));
 const scan={boxes,at:now/1000,storageVersion:2,boat:{...point(0),yaw:0},session:'world'};
 const result=Deck.labelPositions(merge(null,scan,null,live()),null,live(),scan,live());
 assert.deepEqual(result.boxes.map(b=>b.name),['Resources','Resources','Kit #12','Storage box']);
 assert.equal(result.boxes[0].location,'Port · Toward bow');
 assert.equal(result.boxes[1].location,'Starboard · Toward bow');
 assert.equal(new Set(result.boxes.map(b=>b.id)).size,4);
 assert.equal(Deck.labelPositions(merge(null,scan,null,live()),null,live(),null,null).boxes[0].location,undefined);
});

test('Build preview and placement do not inflate All boxes or change Ship or save matching',()=>{
 const {catalog}=require('./cargo.js');
 const preview={id:'BP_Inventory_PlayerBox_C2147452573',loose:true,x:0,y:0,z:0,items:[],usedSlots:0};
 const placement={...preview,id:'BP_Inventory_PlayerBox_C2147452112'};
 const finished={id:'BP_Inventory_PlayerBox_C661564388',aboard:true,name:'Container',
  x:92.046,y:39.015,z:2.001,maxWeight:100,weight:0,usedSlots:0,items:[]};
 const old={id:ship,items:[],aboard:true};
 const scan=boxes=>merge(saved,{storageVersion:2,boxes:[old,{id:shore,items:[],aboard:false},...boxes]});
 for(const extras of [[],[preview],[preview,placement],[preview,placement,finished],[finished]]){
  const view=scan(extras),m=catalog(view);
  assert.equal(view.boxMatch,true);
  assert.equal(m.boxes.length,extras.includes(finished)?3:2);
  assert.equal(m.ship.length,extras.includes(finished)?2:1);
  assert.equal(m.boxes.some(r=>r.id===preview.id||r.id===placement.id),false);
 }
 assert.equal(merge(saved,{boxes:[old,preview,placement]}).boxMatch,true);
 assert.deepEqual(merge(saved,{boxes:[preview,placement]}),saved);
 assert.equal(merge(saved,{boxes:[{...preview,id:ship}]}).boxes[0].items[0].count,7);
 for(const evidence of [{x:1},{z:.01},{name:'Dock'},{maxWeight:100},{maxSlots:8},
    {aboard:true},{aboard:false},{parentBox:ship},{items:[wire()]},{loose:false}]){
  const real={...preview,...evidence};
  assert.ok(getBox(merge(null,{boxes:[real]}),real.id));
 }
 assert.equal(getBox(merge(null,{boxes:[preview,{...finished,id:preview.id}]}),preview.id).aboard,true);
});
