'use strict';
// Run node test-cargo.cjs to check the UI's search, totals and distances.
const assert = require('node:assert/strict');
const {catalog, matches, range, origin, capacity} = require('./cargo.js');
const plate = count => ({id:'DA_Plate',name:'Aluminium plate',count});
const ore = {id:'iron',name:'Iron ore',count:17};
const data = {
  boxes:[
    {id:1,name:'Forward locker',items:[plate(5),ore,plate(4)]},
    {id:2,name:'Café',items:[plate(3)]},
    {id:3,name:'Fwd <locker>',items:[]}
  ],
  backpack:[plate(2),plate(0)]
};
const result = catalog(data);
assert.equal(result.boxes.length,3);
assert.equal(result.items.length,2);
assert.equal(result.carried.length,1);
assert.equal(result.items[0].count,14);
assert.deepEqual(result.items[0].sources.map(s=>s.count),[2,9,3]);
assert.equal(data.boxes[0].items[0].count,5);
assert.deepEqual(matches(result.items,'  Plate  alumINum '),[result.items[0]]);
assert.deepEqual(matches(result.boxes,'cafe'),[result.boxes[1]]);
assert.deepEqual(matches(result.boxes,'plate forward'),[result.boxes[0]]);
assert.deepEqual(matches(result.carried,'iron'),[]);
assert.deepEqual(matches(result.boxes,'<locker>').map(x=>x.id),[1,3]);
{
  const food={id:'DA_Food_Genesis_Prime',name:'Food Genesis Prime',count:1};
  const snack={id:'DA_Food_Nutri-Core',name:'Food Nutri-Core',count:2};
  const book={id:'DA_Memory_Books_SunTzu',name:'Memory Books Sun Tzu',count:1};
  const supply=catalog({backpack:[food,snack],boxes:[
    {id:1,name:'Nutrients',items:[food,book]},
    {id:2,name:'Other',items:[{id:'DA_Food_Unknown',name:'Food Unknown',count:5}]}
  ]});
  for(const query of ['Ultimate Genesis','ultimateGenesis','Prime Genesis','DA_Food_Genesis_Prime']){
    assert.deepEqual(matches(supply.items,query).map(r=>[r.id,r.count]),[[food.id,2]]);
    assert.deepEqual(matches(supply.carried,query).map(r=>r.id),[food.id]);
    assert.deepEqual(matches(supply.boxes,query).map(r=>r.id),[1]);
  }
  for(const query of ['Nutri-Core','NutriCore','nutri core'])
    assert.deepEqual(matches(supply.items,query).map(r=>r.id),[snack.id]);
  assert.deepEqual(matches(supply.boxes,'Nutrients Art of War').map(r=>r.id),[1]);
  assert.deepEqual(matches(supply.boxes,'primememory'),[]);
}
assert.equal(catalog(null).carried,null);
assert.deepEqual(catalog({backpack:[]}).carried,[]);
const here={x:2,y:2};
assert.equal(range({x:5,y:6},here),'500 m');
assert.equal(range({x:2,y:19},here),'1.7 km');
assert.equal(range({x:2,y:-700},here),'Via gate');
assert.equal(range({x:null,y:2},here),'—');
assert.equal(range(here,null),'—');

const mixed = {
  boxes:[
    {id:'A',name:'Deck box',aboard:true,live:true,usedSlots:3,maxSlots:8,x:0,y:0,items:[plate(6),ore]},
    {id:'B',name:'Base locker',aboard:false,live:false,usedSlots:1,maxSlots:null,items:[plate(2)]},
    {id:'C',name:'Unknown attachment',aboard:null,usedSlots:1,items:[plate(4)]},
    {id:'D',name:'Empty hold',aboard:true,live:true,usedSlots:0,maxSlots:4,x:3,y:1,items:[]}
  ],
  backpack:[plate(3)],pack:{usedSlots:2,live:true,weight:30,maxWeight:120}
};
const model=catalog(mixed);
assert.deepEqual(model.ship.map(r=>r.id),['A','D']);
assert.deepEqual(matches(model.ship,'ore').map(r=>r.id),['A']);
assert.deepEqual(matches(model.ship,'base'),[]);
assert.equal(origin(model.locations.items),'Live + saved');
assert.equal(origin(model.locations.ship),'Live');
assert.equal(origin(model.locations.carried),'Live');
assert.equal(origin(result.locations.items),'Saved');
assert.equal(origin([]),'');
const allPlates=model.items.find(r=>r.id==='DA_Plate');
assert.equal(allPlates.count,15);
assert.equal(allPlates.sources.filter(s=>s.live).reduce((n,s)=>n+s.count,0),9);
assert.deepEqual(capacity(model.locations.ship),{used:3,max:12,text:'3 / 12 slots'});
assert.deepEqual(capacity(model.locations.boxes),{text:'5 slots used'});
assert.equal(capacity(model.locations.carried).used,30);
assert.match(capacity(model.locations.carried).text,/2 slots used.*25% of weight limit/);
assert.equal(capacity([{weight:0,maxWeight:20}]).used,0);
assert.equal(capacity([{usedSlots:0,maxSlots:2}]).used,0);
assert.equal(capacity([{usedSlots:6,maxSlots:4}]).max,undefined);
assert.equal(capacity([{usedSlots:1,maxSlots:0}]).max,undefined);
assert.equal(capacity([{weight:-1,maxWeight:20}]).max,undefined);
assert.equal(capacity([{weight:4,maxWeight:0}]).max,undefined);
assert.deepEqual(capacity(result.locations.boxes),{text:'Capacity unknown'});
assert.deepEqual(capacity([]),{text:'Capacity unknown'});
assert.equal(origin(catalog({backpack:[],pack:{live:true}}).locations.carried),'Live');
assert.equal(origin(catalog({backpack:null,pack:{live:true}}).locations.carried),'');
const separate=catalog({...data,boxMatch:null,pack:{live:true}});
assert.equal(separate.items.find(t=>t.id==='DA_Plate').count,12);
assert.equal(separate.carried[0].count,2);
assert.equal(origin(separate.locations.items),'Saved');
assert.equal(origin(separate.locations.carried),'Live');
console.log('Storage scopes, quantity totals, capacities, mixed sources, search, and distances passed.');

// Exercise dashboard links and refresh behavior with no game, browser or external dependencies.
function checkStorageUI(){
  class Elem{
    constructor(tag='div',id=''){this.tag=tag;this.id=id;this.children=[];this.classList={toggle:()=>{}};this.className='';this.dataset={};this.scrollTop=0;this.value='';this.attrs={};this._text='';}
    setAttribute(k,v){this.attrs[k]=v}
    set innerHTML(value){
     if(this.id==='storage')for(const field of ['cargo-query','cg-stamp','cg-count','cg-list','cg-detail','seg'])this.append(new Elem('div',field));
    }
    set textContent(v){this._text=v;this.replaceChildren()}
    get textContent(){return this._text+' '+this.children.map(c=>c.textContent).join(' ')}
    get lastChild(){return this.children.at(-1)}
    get offsetTop(){return this.parentElement.children.indexOf(this)*40}
    get offsetHeight(){return 40}
    insertAdjacentHTML(_where,html){this.markup=(this.markup||'')+html}
    append(...nodes){for(const n of nodes){ if(n.tag==='fragment')this.append(...n.children);else{this.children.push(n);n.parentElement=this}}}
    replaceChildren(){this.children=[];}
    contains(n){return n===this||this.children.some(c=>c.contains(n))}
    querySelectorAll(sel){return this.children.flatMap(c=>[c,...c.querySelectorAll('')]).filter(c=>!sel||c.tag===sel||sel.slice(1)===c.id||sel==='.'+c.className||sel==='[aria-selected="true"]'&&c.attrs['aria-selected']==='true')}
    querySelector(sel){return this.querySelectorAll(sel)[0]||null}
    focus(){document.activeElement=this}
    scrollIntoView(){this.inView=true}
  }
  require('./item-icons.js');
  const window={ItemIcons:globalThis.ItemIcons},document={createElement:t=>new Elem(t),createDocumentFragment:()=>new Elem('fragment'),activeElement:null};
  const vm=require('node:vm'),source=require('node:fs').readFileSync(__dirname+'/cargo.js','utf8');
  vm.runInNewContext(source,{window,document});
  const food=window.Cargo.catalog({backpack:[{id:'DA_Food_Genesis_Prime',count:1}]});
  assert.equal(window.Cargo.matches(food.items,'Ultimate Genesis').length,1);
  const el=new Elem('div','storage'),position={x:0,y:0},plate=count=>({id:'plate',name:'Plate',count}),motor=count=>({id:'motor',name:'Motor',count});
  const inventory={boxes:[{id:'A',name:'Deck',live:true,items:[plate(6)],aboard:true,x:0,y:0,usedSlots:1,maxSlots:6},{id:'B',name:'Base',items:[plate(7)],aboard:false,x:7,y:5},{id:'C',name:'Hold',live:true,aboard:true,x:3,y:5,items:[motor(5)],usedSlots:1,maxSlots:6}],backpack:[plate(2)],pack:{live:true,usedSlots:1,weight:20,maxWeight:40}};
  let located=null,locatedItem;
  const render=(i,scope,boxId)=>window.Cargo.render({el,inventory:i,scope,boxId,position,savedAt:1234567890,
    onLocate:(box,item)=>{located=box;locatedItem=item}});
  render(inventory);
  const $=s=>el.querySelector(s),detail=$('#cg-detail'),list=$('#cg-list'),query=$('#cargo-query'),count=$('#cg-count'),stamp=$('#cg-stamp');
  assert.ok(list.children.every(row=>row.markup?.includes('class="itemIcon"')));
  assert.match($('#seg').textContent,/All boxes/);
  assert.match(stamp.textContent,/Live \+ saved/);
  list.children[1].onclick();
  assert.match(detail.textContent,/8 live \+ 7 saved/);assert.match(detail.textContent,/x 15/);
  render(inventory,'ship','C');
  assert.equal(list.children.length,2);assert.equal(list.children[1].inView,true);assert.match(detail.textContent,/Hold/);assert.match(count.textContent,/2 \/ 12 slots/);assert.match(detail.textContent,/1 \/ 6 slots/);
  detail.querySelector('button').focus();list.scrollTop=45;detail.scrollTop=12;
  const next=structuredClone(inventory); next.boxes[2].name='Cove';next.boxes[2].items=[motor(8)]; next.boxes[2].x=1;
  render(next);assert.match(detail.textContent,/Cove/);assert.match(detail.textContent,/x 8/);assert.equal(list.scrollTop,45);assert.equal(detail.scrollTop,12);
  assert.equal(document.activeElement,detail.querySelector('button'));document.activeElement.onclick();assert.equal(located.x,1);assert.equal(located.id,'C');
  query.focus();query.value='motor';query.oninput();render(structuredClone(next));assert.equal(document.activeElement,query);assert.equal(query.value,'motor');assert.equal(list.children.length,1);
  render(next,'carried');assert.equal(query.value,'');assert.match(count.textContent,/50% of weight limit/);assert.match(detail.textContent,/Backpack/);
  render({boxes:[],pack:{usedSlots:0,live:true},backpack:[]});assert.match(detail.textContent,/backpack is empty/);assert.match(count.textContent,/0 slots used/);
  render(null);assert.match(detail.textContent,/No inventory readings/);
  next.boxes[2].livePosition=false;render(next,'ship','C');assert.match(detail.textContent,/Saved grid/);assert.match(detail.querySelector('button').title,/saved location/);
  console.log('Scoped opens, source labels, empty backpack, focus/scroll preservation, refreshed chart links and capacity display passed with a DOM double.');

  // A search may find a pile in the backpack, multiple ship boxes and a base.
  // Only the selected box's quantity belongs in the locator.
  const stock=structuredClone(inventory);
  stock.boxes[0].estimatedAboard=true;
  render(stock,'ship','A');
  assert.match(detail.textContent,/Ship \(estimated\)/);
  assert.match(list.textContent,/Est\. aboard/);
  stock.boxes[0].items.push(plate(2),motor(3));
  stock.boxes.push(
    {id:'D',name:'Cabin',aboard:true,shipLocal:{forward:0,starboard:-2},items:[plate(4)]},
    {id:'E',name:'Unplaced',aboard:true,x:null,y:0,shipLocal:{forward:1,starboard:null},items:[plate(3)]},
    {id:'F',name:'Unknown',aboard:null,shipLocal:{forward:2,starboard:1},items:[plate(2)]}
  );
  render(stock,'items');
  query.value='pla';query.oninput();
  const button=key=>detail.querySelectorAll('button').find(b=>b.dataset.focusKey===key);
  assert.match(detail.textContent,/x 26/);
  assert.match(detail.textContent,/Location unknown/);
  assert.match(detail.textContent,/Saved ship position/);
  assert.equal(detail.querySelectorAll('button').filter(b=>b.className==='cg-locate').length,3);
  assert.equal(button('pin-E'),undefined);assert.equal(button('pin-F'),undefined);
  assert.match(button('pin-D').textContent,/Locate on ship/);
  button('pin-D').onclick();
  assert.equal(located,stock.boxes[3]);assert.equal(locatedItem.count,4);
  assert.match(button('pin-B').textContent,/Show on chart/);
  button('pin-B').onclick();
  assert.equal(located,stock.boxes[1]);assert.deepEqual({...locatedItem},plate(7));
  assert.match(button('pin-A').textContent,/Locate on ship/);
  list.onkeydown({key:'Enter',preventDefault(){}});
  assert.equal(document.activeElement,button('pin-A'));
  detail.scrollTop=85;button('pin-A').onclick();
  assert.equal(located,stock.boxes[0]);assert.deepEqual({...locatedItem},plate(8));
  assert.equal(query.value,'pla');assert.equal(detail.scrollTop,85);
  const refreshed=structuredClone(stock);refreshed.boxes[0].items=[plate(11),motor(1)];
  render(refreshed);
  assert.equal(query.value,'pla');assert.equal(detail.scrollTop,85);
  assert.equal(document.activeElement,button('pin-A'));
  button('pin-A').onclick();
  assert.equal(located,refreshed.boxes[0]);assert.deepEqual({...locatedItem},plate(11));
  button('inspect-A').onclick();
  assert.equal(query.value,'pla');assert.match(detail.textContent,/Motor/);
  assert.match(button('pin-A').textContent,/Locate on ship/);
  button('pin-A').onclick();assert.equal(locatedItem,null);
  button('item-plate').onclick();
  assert.equal(query.value,'pla');assert.match(detail.textContent,/x 29/);
  button('inspect-B').onclick();assert.match(button('pin-B').textContent,/Show on chart/);
  button('pin-B').onclick();assert.equal(locatedItem,null);
  render(refreshed,'ship','E');
  assert.equal(button('pin-E'),undefined);assert.match(detail.textContent,/Location unknown/);
  assert.match(detail.textContent,/Plate/);
  refreshed.boxes[1].items[0].name='Metal sheet';
  render(refreshed,'items');query.value='plate';query.oninput();
  button('inspect-B').onclick();
  assert.match(detail.textContent,/Base/);assert.match(detail.textContent,/Metal sheet/);
  const split={boxes:[inventory.boxes[1]],pack:{live:true},backpack:[plate(2)],boxMatch:null};
  render(split,'items');query.value='';query.oninput();
  assert.match(stamp.textContent,/Saved.*Live backpack counted separately/);
  assert.match(detail.textContent,/x 7\b/);
  render(split,'carried');
  assert.match(stamp.textContent,/Live/);assert.match(detail.textContent,/x 2\b/);
  console.log('Ship and chart actions, per-box counts, missing positions, search retention and contents inspection passed.');
}
checkStorageUI();
