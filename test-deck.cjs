// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
require('./dashboard.js');
require('./item-icons.js');
require('./deck.js');
const {model,local,direction,render}=globalThis.Deck;
const esc=value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;');
const id='BP_Inventory_PlayerBox_C987';
const item={id:'DA_Material_Copper',name:'Copper <ore>',count:4};
const low={id,name:'Locker',aboard:true,x:14.06,y:1.97,z:-2,items:[item],
 shipLocal:{forward:6,starboard:-3,up:-3}};
const high={...low,id:id+'1',name:'Parts <A>',z:-1,shipLocal:{forward:6.4,starboard:-3,up:-2}};
const shore={...low,id:id+'2',aboard:false};
const saved={boat:{x:14,y:2,z:1,yaw:0},player:{x:14.03,y:2,z:3,yaw:70},inventory:{boxes:[low,high,shore]}};
const live={...saved,at:1700000123379,session:'session',vessel:{yaw:0,speed:0}};
const manifest={at:1700000123,session:live.session,aboard:true,
 boxes:[{...low,id:id.replace('_C','_C_'),items:[item]}]};
const merged=Dashboard.merge(saved.inventory,manifest);
test('Projection uses metres, ship yaw and both sides of the centerline',()=>{
 for(const yaw of [-179,-90,0,39,90,180,270,359]){
  const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const p=local({x:14+(6*c+3*s)/100,y:2+(6*s-3*c)/100,z:-2},{boat:{...saved.boat,yaw}});
  assert.ok(Math.abs(p.forward-6)<1e-9&&Math.abs(p.starboard+3)<1e-9);
  assert.equal(p.up,-3);
  assert.deepEqual(direction(p),{side:'Port · left',length:'Toward bow'});
 }
 assert.equal(direction({starboard:1,forward:-2}).side,'Starboard · right');
 assert.equal(direction({starboard:1,forward:-2}).length,'Toward stern');
 assert.equal(local(low,{boat:{x:1,y:2}}),null);
});
test('Exact attachment beats a tilted save, excludes shore boxes and locates both heights',()=>{
 const view=model(id,saved.inventory,{...saved,boat:null});
 assert.equal(view.points.length,2);
 assert.equal(view.stack.box.id,high.id);
 assert.equal(view.target.source,'Saved position');
 assert.equal(view.player,null);
 assert.equal(model(shore.id,saved.inventory,saved).target,undefined);
 const html=render(view,item,esc);
 assert.match(html,/class="itemIcon"/);
 assert.match(html,/Lower box · 1.0 m below Parts &lt;A&gt;/);
 assert.match(html,/Copper &lt;ore&gt;.*× 4/);
 assert.doesNotMatch(html,/<A>|<ore>|NaN|undefined/);
 assert.match(render(model(high.id,saved.inventory,saved),null,esc),/Upper box/);
});
test('Correlated poses avoid drifting positions, handle changed counts and flag stale readings',()=>{
 const v=model(id,merged,saved,live,manifest,live);
 assert.equal(v.target.source,'Live match');
 assert.equal(v.player.yaw,70);
 assert.match(render(v,item,esc),/5.0 m below/);
 for(const pose of [{...live,session:'old'},{...live,at:live.at+3000},{...live,vessel:{speed:4,yaw:22}},null]){
  assert.equal(model(id,merged,saved,live,manifest,pose).target.source,'Saved position');
 }
 const moved={...manifest,boxes:[{...low,y:2.024,items:[]}]};
 const view=model(id,Dashboard.merge(saved.inventory,moved),saved,live,moved,live);
 assert.equal(view.target.source,'Live estimate');
 assert.ok(view.target.starboard>2);
 assert.match(render(view,item,esc),/No longer listed/);
 assert.equal(model(id,merged,saved,live,{...manifest,aboard:false},live).player,null);
});
test('Unknown, absent and partial readings do not invent heights or use the wrong reference frame',()=>{
 const box={...low,shipLocal:undefined,z:null};
 const v=model(id,{boxes:[box]},saved);
 assert.equal(v.target.source,'Saved estimate');
 assert.doesNotMatch(render(v,null,esc),/deckProfile|NaN|undefined/);
 assert.match(render(model(id,{boxes:[]},saved),null,esc),/no longer/);
 assert.match(render(model(id,{boxes:[{...box,live:true,livePosition:true}]},null),null,esc),/No reliable/);
 assert.equal(model(id,{boxes:[{...box,x:Infinity}]},saved).target,null);
});
