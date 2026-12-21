// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
require('./item-icons.js');
require('./deck.js');
require('./dashboard.js');
const Cargo=require('./cargo.js');
const copper={id:'DA_Material_Copper',name:'Copper',count:23};
const first={id:'BP_Inventory_PlayerBox_C1',name:'Locker <A>',aboard:true,shipLocal:{starboard:-3,forward:6,up:1},items:[copper]};
const second={...first,id:'BP_Inventory_PlayerBox_C2',name:'Resources #68001',shipLocal:{starboard:4.9,forward:-1.9,up:-3},items:[{...copper,count:297}]};
const shore={...first,id:'BP_Inventory_PlayerBox_C3',name:'Island',aboard:false};
const inventory={boxes:[first,second,shore],backpack:[copper]};
const data={inventory,player:{x:0,y:0,yaw:90,z:2.3},boat:{x:0,y:0,yaw:0,z:0}};
const sample={data,inventory,shipPage:'items'};
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
function dashboard(){
 const callbacks={},rows={},tabs={},point={},height={},opened=[];
 const loc={closest:()=>false,querySelector:id=>id==='.obPointer'?point:height};
 const input={id:'shipSearch',value:'',closest:()=>({querySelector:()=>tabs}),focus(){}};
 const elements={'#shipSearch':input,'#shipRows':rows,'#onboardLocator':loc};
 const document={querySelector:id=>elements[id],addEventListener:(event,fn)=>{callbacks[event]=fn}};
 let clock=0,frame=null;
 const context=vm.createContext({document,Cargo,Dashboard,Deck,performance:{now:()=>clock},
  requestAnimationFrame:fn=>{frame=fn;return 1}});
 const advance=ms=>{clock+=ms;const next=frame;frame=null;next?.(clock);return !!frame};
 for(const name of ['item-icons.js','helm.js','field.js','onboard.js']){
  vm.runInContext(readFileSync(require('node:path').join(__dirname,name),'utf8'),context,{filename:name});
 }
 const ob=context.makeOnboard({
  esc:v=>String(v).replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
  icon:k=>'<i>'+k+'</i>',openDeck:(...args)=>opened.push(args)
 });
 ob.bind(()=>{});
 const type=value=>{input.value=value;callbacks.input({target:input})};
 const click=dataset=>callbacks.click({target:{closest:()=>({dataset,tagName:'BUTTON',closest:()=>false})}});
 const clear=()=>callbacks.keydown({key:'Escape',target:input,preventDefault(){},stopImmediatePropagation(){}});
 return {ob,loc,point,height,rows,elements,tabs,type,click,input,opened,clear,advance};
}
test('Deck motion follows the player between readings, turns the short way and holds the line on the selected box',()=>{
 const {ob,point,advance,click}=dashboard();
 const attrs={};
 point.querySelector=selector=>({setAttribute:(key,value)=>{attrs[selector]=value}});
 const pose=(seq,y,yaw)=>({...sample,live:{...data,seq,at:seq*100,session:'deck',player:{...data.player,y,yaw}}});
 ob.locator(pose(1,0,179));
 click({obBox:first.id});
 advance(100);
 ob.tick(pose(2,.01,-179));
 assert.match(point.innerHTML,/translate\(210 274\)/);
 assert.equal(advance(95),true);
 assert.equal(attrs.g,'translate(215.75 274)');
 assert.match(attrs['.obLine'],/^M215\.75 274L175\.5 205$/);
 assert.equal(attrs[':scope > g > path'],'rotate(-180)');
 assert.equal(advance(100),false);
 assert.equal(attrs.g,'translate(221.5 274)');
 assert.equal(attrs[':scope > g > path'],'rotate(-179)');
 ob.tick(pose(3,.02,40));
 ob.tick({...pose(4,0,0),manifest:{aboard:false}});
 assert.equal(advance(16),false);
 assert.equal(point.innerHTML,'');
});
function assertNeutral(html,markers){
 assert.doesNotMatch(html,/class="obTarget"|class="obMatch"|data-ob-detail|data-ob-clear|class="obLevel"|No matching boxes/);
 assert.equal((html.match(/data-ob-box=/g)||[]).length,markers);
}
test('A neutral locator keeps the boxes and live player visible without pointing at a box',()=>{
 const {ob,point}=dashboard();
 assertNeutral(ob.locator(sample),2);
 assert.doesNotMatch(ob.storage({...sample,shipPage:'boxes'}),/data-selected="true"/);
 ob.tick({...sample,live:data});
 assert.match(point.innerHTML,/rotate\(90\)/);
 ob.tick({...sample,live:{...data,player:{...data.player,yaw:132}}});
 assert.match(point.innerHTML,/rotate\(132\)/);
 assert.doesNotMatch(point.innerHTML,/stroke-dasharray/);
 assertNeutral(ob.locator({...sample,inventory:{boxes:[first]}}),1);
});
test('Clear removes a manual highlight across live updates, even without Ship storage',()=>{
 for(const storage of [true,false]){
  const {ob,click,loc,elements}=dashboard();
  if(!storage){delete elements['#shipSearch'];delete elements['#shipRows']}
  const state={...sample,shipPage:'boxes'};
  ob.locator(state);
  click({obBox:second.id});
  const picked=ob.locator(state);
  assert.match(picked,/class="obTarget"/);
  assert.match(picked,/data-ob-clear/);
  assert.match(picked,/Clear/);
  click({obClear:''});
  assertNeutral(loc.outerHTML,2);
  const updated={...state,inventory:{boxes:[second,first]}};
  assertNeutral(ob.locator(updated),2);
  assert.doesNotMatch(ob.storage(updated),/data-selected="true"/);
 }
});
test('A missing selection never jumps to another box or returns when the original reappears',()=>{
 const {ob,click}=dashboard();
 ob.locator(sample);
 click({obBox:second.id});
 assert.match(ob.locator(sample),/class="obTarget"/);
 assertNeutral(ob.locator({...sample,inventory:{boxes:[first]}}),1);
 assertNeutral(ob.locator(sample),2);
});
test('Clearing the search by button, deletion or Escape removes all highlights',()=>{
 const {ob,click,type,loc,input,tabs,clear}=dashboard();
 ob.storage(sample);
 for(const reset of [()=>click({obClear:''}),()=>type(''),clear]){
  type('Copper');
  assert.match(loc.outerHTML,/class="obMatch"/);
  assert.match(loc.outerHTML,/class="obTarget"/);
  reset();
  assert.equal(input.value,'');
  assert.equal(tabs.hidden,false);
  assertNeutral(loc.outerHTML,2);
  assertNeutral(ob.locator({...sample,inventory:{boxes:[second,first]}}),2);
 }
});
test('Inline locator and item counts stay scoped to onboard boxes',()=>{
 const {ob,click,rows,tabs,loc}=dashboard();
 assert.ok(ob.storage(sample).includes(ItemIcons.render('Copper')));
 assert.match(ob.storage(sample),/Copper<\/span><b>320</);
 click({obBox:first.id});
 assert.match(text(ob.locator(sample)),/From saved marker 3\.0 m Port 6\.0 m Forward/);
 click({obItem:copper.id});
 assert.equal(tabs.hidden,true);
 assert.match(rows.innerHTML,/Locker &lt;A&gt;/);
 assert.doesNotMatch(rows.innerHTML,/Island|<A>/);
 assert.match(rows.innerHTML,/× 297/);
 assert.match(loc.outerHTML,/Saved position/);
 click({obBox:second.id});
 const html=ob.locator(sample);
 assert.match(text(html),/From saved marker 4\.9 m Starboard 1\.9 m Aft 5\.3 m Below/);
 assert.match(html,/class="obTarget"/);
 assert.doesNotMatch(html,/NaN|undefined|<A>/);
});
test('Typing, live changes and legacy layouts keep accurate quantities and box identities',()=>{
 const {ob,type,click,elements,rows,input,opened}=dashboard();
 const mixed={...sample,inventory:{boxes:[first,{...second,live:true}]}};
 ob.storage(mixed);
 type('cOppEr');
 assert.equal(input.value,'cOppEr');
 assert.match(rows.innerHTML,/Live · Copper/);
 assert.match(rows.innerHTML,/Saved · Copper/);
 click({obBox:second.id});
 const changed={...mixed,inventory:{boxes:[{...second,id:second.id.replace('_C2','_C_2'),items:[{...copper,count:2}]},first]}};
 const refreshed=ob.storage(changed);
 assert.match(refreshed,/× 2</);
 assert.match(refreshed,/25 Copper · 2 boxes/);
 assert.match(text(ob.locator(changed)),/4\.9 m Starboard/);
 assert.match(text(ob.locator(changed)),/Copper ×2 /);
 type('"><unsafe>');
 assert.match(ob.storage(changed),/No matching boxes/);
 assert.doesNotMatch(ob.storage(changed),/<unsafe>/);
 assert.doesNotMatch(ob.locator(changed),/class="obTarget"/);
 type('cop');
 delete elements['#onboardLocator'];
 click({obBox:first.id});
 assert.equal(opened[0][0],first);
 assert.equal(opened[0][1].id,copper.id);
});
test('Unknown, absent, off-ship and unpaired positions never invent a marker',()=>{
 const {ob,click}=dashboard();
 assert.match(ob.storage({}),/Waiting for inventory/);
 assert.match(ob.locator({inventory:{boxes:[shore]}}),/No boxes detected aboard/);
 const partial={inventory:{boxes:[{...first,live:true,shipLocal:null}]}};
 ob.storage(partial);
 click({obBox:first.id});
 const html=ob.locator(partial);
 assert.match(html,/No reliable position/);
 assert.doesNotMatch(html,/class="obTarget"|NaN|undefined|Saved position/);
 assert.match(ob.storage({...sample,shipPage:'boxes'}),/Boxes 2</);
});
test('Live pose updates change the player and level without replacing the search box',()=>{
 const {ob,point,height,rows,type,input,tabs,clear}=dashboard();
 ob.storage(sample);type('copper');
 ob.tick({...sample,live:data});
 assert.match(point.innerHTML,/rotate\(90\)/);
 assert.equal(text(height.innerHTML),'From you 3.0 m Port 6.0 m Forward 1.3 m Below');
 ob.tick({...sample,live:{...data,player:{...data.player,z:0,yaw:170}}});
 assert.match(point.innerHTML,/rotate\(170\)/);
 assert.equal(text(height.innerHTML),'From you 3.0 m Port 6.0 m Forward 1.0 m Above');
 ob.tick({...sample,live:data,manifest:{aboard:false}});
 assert.equal(point.innerHTML,'');
 assert.equal(text(height.innerHTML),'From ship origin 3.0 m Port 6.0 m Forward');
 assert.equal(input.value,'copper');
 clear();
 assert.equal(input.value,'');assert.equal(tabs.hidden,false);
 assert.match(rows.innerHTML,/Copper<\/span><b>320</);
});
test('Removing the storage tile never strands a hidden query or item filter',()=>{
 const {ob,click,type,loc,elements}=dashboard();
 ob.storage(sample);
 type('absent <box>');
 delete elements['#shipSearch'];delete elements['#shipRows'];
 const filtered=ob.locator(sample);
 assert.match(filtered,/data-ob-clear/);
 assert.match(filtered,/absent &lt;box&gt;/);
 assert.match(filtered,/No matching boxes/);
 assert.doesNotMatch(filtered,/<box>/);
 click({obClear:''});
 assertNeutral(loc.outerHTML,2);
 assert.doesNotMatch(ob.locator(sample),/data-ob-clear|No matching boxes/);
 assert.match(ob.storage(sample),/value=""/);
 const selectedOnly=dashboard();
 selectedOnly.ob.storage(sample);
 selectedOnly.click({obItem:copper.id});
 delete selectedOnly.elements['#shipSearch'];delete selectedOnly.elements['#shipRows'];
 const empty={inventory:{boxes:[{...first,items:[]}]}};
 assert.match(selectedOnly.ob.locator(empty),/data-ob-clear.*Copper/);
 selectedOnly.click({obClear:''});
 assertNeutral(selectedOnly.loc.outerHTML,1);
 selectedOnly.click({obBox:first.id});
 assert.match(selectedOnly.ob.locator(empty),/Empty box/);
});
test('Aboard fixture groups stacks and highlights only positioned matches',()=>{
 const {ob,type,click,rows,loc}=dashboard();
 const al={id:'alu',name:'Aluminium',count:5};
 const third={...first,id:'Box_C3',name:'Container #45475',items:[{...copper,count:16}]};
 const other={...first,id:'Box_C4',name:'Other',items:[al]};
 const example={...sample,inventory:{boxes:[
  {...second,items:[al,{...copper,count:200},{...copper,count:97}]},
  {...first,items:[{...copper,count:42}]},third,other,shore],backpack:[copper]}};
 ob.storage(example);type('Copper');
 assert.match(rows.innerHTML,/355 Copper · 3 boxes/);
 assert.equal(loc.outerHTML.match(/class="obMatch"/g).length,2);
 assert.match(text(loc.outerHTML),/Copper ×297 Aluminium ×5/);
 click({obBox:other.id});
 assert.doesNotMatch(ob.locator(example),/obMatch|Clear filter/);
 assert.match(ob.locator(example),/data-ob-clear/);
 assert.match(text(ob.locator(example)),/Other Saved position Aluminium ×5/);
 const broad={...sample,inventory:{boxes:[{...second,items:[copper,{id:'ore',name:'Copper ore',count:15}]}]}};
 ob.storage(broad);type('copper');
 assert.match(rows.innerHTML,/role="status">1 box</);
 assert.doesNotMatch(rows.innerHTML,/38 Copper/);
 click({obItem:copper.id});
 assert.match(rows.innerHTML,/23 Copper · 1 box/);
});
test('All three distances measure from the player when known, with explicit source and safe Z fallback',()=>{
 const {ob,point,height,click}=dashboard();
 const boat={x:16.39,y:8.15,z:10,yaw:0};
 const live={session:'example',player:{x:boat.x+.012,y:boat.y-.004,z:13.3,yaw:-138},boat};
 const manifest={aboard:true,boat,session:'example',storageVersion:2};
 const box={...second,live:true,livePosition:true,x:boat.x-.019,y:boat.y+.049,z:8};
 const state={live,manifest,inventory:{boxes:[box]}};
 ob.storage(state);
 click({obBox:box.id});
 const plan=ob.locator(state);
 assert.match(text(plan),/Live estimate.*From you 5\.3 m Starboard 3\.1 m Aft 5\.3 m Below/);
 ob.tick({...state,live:{...live,player:{x:boat.x-.05,y:boat.y+.06,yaw:84}}});
 assert.match(point.innerHTML,/rotate\(84\)/);
 assert.equal(text(height.innerHTML),'From you 1.1 m Port 3.1 m Forward');
 ob.tick({...state,live:{...live,player:null}});
 assert.equal(point.innerHTML,'');
 assert.equal(text(height.innerHTML),'From ship origin 4.9 m Starboard 1.9 m Aft');
 const unknown={inventory:{boxes:[{...first,items:undefined}]}};
 ob.storage(unknown);
 click({obBox:first.id});
 assert.match(ob.locator(unknown),/Contents unavailable/);
 assert.doesNotMatch(ob.locator(unknown),/Empty box|undefined|NaN/);
});
test('Contents preview prioritizes matches, escapes labels and links to the full box',()=>{
 const {ob,click,loc}=dashboard();
 const items=[{id:'gold',name:'Gold <ore>',count:71},{id:'tin',name:'Tin',count:5},{id:'ruby',name:'Ruby',count:4}];
 const state={...sample,inventory:{boxes:[{...first,items}]}};
 ob.storage(state);
 click({obItem:'tin'});
 assert.match(text(loc.outerHTML),/Tin ×5 Gold &lt;ore&gt; ×71 \+1 more/);
 assert.doesNotMatch(loc.outerHTML,/<ore>/);
 assert.match(loc.outerHTML,/data-cargo="ship" data-box="BP_Inventory_PlayerBox_C1">\+1 more/);
});
