// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const grid=require('./layout-grid.js');
const ids=['map','return','route','nearby','tanks','reserves','voyage','humans','pack','ship','pinned','quests','gauges','locator'];
const find=(rows,id)=>rows.find(r=>r.id===id);
const rect=(id,x,y,w=8,h=8)=>({id,x,y,w,h});
function valid(rows,width){
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 for(const [i,r] of rows.entries()){
  assert.ok(ids.includes(r.id));
  assert.ok([r.x,r.y,r.w,r.h].every(n=>Number.isInteger(n*(r.fine?8:1))));
  assert.ok(r.x>=0&&r.x+r.w<=24&&r.y>=0&&r.y<=96+(ids.length-1)*36);
  assert.ok(r.h>=grid.minHeight(r.id)&&r.h<=36);
  const pixels=(width+8)*r.w/24-8;
  if(r.compact)assert.ok(['gauges','route','tanks'].includes(r.id));
  assert.ok(pixels>=Math.min(width,r.id==='map'?335:r.compact?222:250)-1e-8);
  for(const other of rows.slice(i+1)){
   assert.ok(r.x>=other.x+other.w||other.x>=r.x+r.w||
    r.y>=other.y+other.h||other.y>=r.y+r.h,'Overlap '+r.id+' and '+other.id);
  }
 }
 assert.deepEqual(grid.normalize(JSON.parse(JSON.stringify(rows)),width),rows,'Stable save and reload');
}

test('Activity defaults fit a wide desktop, narrow window and stacked layout',()=>{
 assert.equal(globalThis.LayoutGrid,grid);
 for(const mode of ['sailing','aboard','explore']){
  for(const width of [320,600,640,720,816,949,950,1024,1366,1920,3840]){
   const rows=grid.defaults(mode,width);
   valid(rows,width);
   assert.equal(rows[0].id,'map');
   assert.equal(!!find(rows,'pack'),mode!=='sailing');
   assert.equal(!!find(rows,'ship'),mode==='aboard');
   assert.equal(!!find(rows,'return'),mode==='explore');
   if(width>=950){
    assert.equal(rows[0].w,{sailing:16,aboard:14,explore:9}[mode]);
    if(mode==='explore'){
     assert.equal(find(rows,'return').x,9);
     assert.equal(find(rows,'pack').x,16);
     assert.ok(rows.every(r=>r.y+r.h<=24));
    }
   }
   valid(grid.normalize(rows,720),720);
  }
 }
});

for(const id of ['humans','reserves'])test(id+' is optional and resizes without duplicating the panel or changing presets',()=>{
 for(const mode of ['sailing','explore','aboard'])for(const layout of [grid.defaults,grid.helm]){
  const preset=layout(mode,1440);
  assert.ok(!find(preset,id));
  const rows=grid.add(preset,id,1440);
  assert.ok(find(rows,id));
  assert.ok(!find(preset,id));
  for(const width of [320,750,1024,1366,1920,2560]){
   const resized=grid.normalize([...rows,rect(id,0,0)],width);
   assert.equal(resized.filter(r=>r.id===id).length,1);
   valid(resized,width);
  }
 }
});
test('Humans reserves room for the warning and save time at the shortest Helm row pitch',()=>{
 // layout.js uses 14px rows in a short Helm window, with an 8px trailing gap.
 const room=row=>assert.ok(row.h*14-8>=118,'Short Humans panel clips saved readings');
 for(const width of [320,700,800,1024,1440,1920]){
  const saved=[rect('humans',0,0,8,6),rect('pack',0,6,8,10)];
  const restored=grid.normalize(saved,width);
  room(find(restored,'humans'));
  valid(restored,width);
  const added=grid.add([],'humans',width);
  room(find(added,'humans'));
  room(find(grid.change(added,'humans',{h:1},width),'humans'));
 }
});
test('Invalid IDs and duplicates cannot inject panels or create unbounded coordinates',()=>{
 for(const value of [undefined,'bad',{},null,[]])assert.deepEqual(grid.normalize(value,1000),[]);
 const raw=[null,{},7,{id:'junk'},{id:'__proto__'},{id:'toString'},
  rect('map',-4.3,-9,NaN,Infinity),rect('map',0,1),
  rect('ship',1e99,1e99,-1,1e99),rect('tanks',2.4,'0',1,0)];
 const rows=grid.normalize(raw,1040);
 assert.deepEqual(rows.map(r=>r.id),['map','ship','tanks']);
 valid(rows,1040);
 assert.deepEqual(grid.add(rows,'__proto__',1040),rows);
 assert.deepEqual(grid.change(rows,'missing',{x:2},1040),rows);
});

test('Moving a box exchanges occupied slots and preserves unrelated blank areas',()=>{
 const rows=[rect('pack',0,0),rect('tanks',8,0),rect('quests',8,16)];
 const original=structuredClone(rows);
 const moved=grid.change(rows,'pack',{x:8},1024);
 assert.deepEqual(moved,[rect('pack',8,0),rect('tanks',0,0),rect('quests',8,16)]);
 assert.deepEqual(original,rows);
 const vertical=grid.change(rows,'quests',{y:0},1024);
 assert.equal(find(vertical,'tanks').y,16);
 const movedMap=grid.change(grid.defaults('sailing',1024),'map',{x:8},1024);
 assert.equal(find(movedMap,'map').x,8);
 for(const id of ['tanks','nearby','quests'])assert.equal(find(movedMap,id).x,0);
 valid(movedMap,1024);
});

test('Resizing from either corner anchors the opposite edge and resolves collisions',()=>{
 const rows=[rect('pack',8,0),rect('tanks',8,8),rect('quests',8,16)];
 const right=grid.change(rows,'pack',{w:100,h:11},1024);
 assert.deepEqual(right,[rect('pack',8,0,16,11),rect('tanks',8,11),rect('quests',8,19)]);
 const left=grid.change(rows,'pack',{x:4,w:12,h:11},1024);
 assert.deepEqual(left[0],rect('pack',4,0,12,11));
 const edge=grid.change(left,'pack',{x:-200,y:-30},1024);
 assert.deepEqual(edge[0],rect('pack',0,0,12,11));
 const crowded=grid.change(rows,'quests',{y:4},1024);
 assert.equal(find(crowded,'quests').y,4);
 for(const result of [right,left,edge,crowded])valid(result,1024);
});

test('Widening the map or sidebar keeps adjacent panels visible when room permits',()=>{
 const rows=grid.defaults('aboard',1024);
 const wider=grid.change(rows,'map',{w:16,h:24},1024);
 for(const id of ['pack','ship','tanks']){
  const row=find(wider,id);
  assert.equal(row.x,16);assert.equal(row.w,8);
  assert.equal(row.y,find(rows,id).y);
 }
 const fromRight=grid.change(rows,'pack',{x:11,w:13,h:8},1024);
 assert.deepEqual(find(fromRight,'map'),rect('map',0,0,11,24));
 valid(wider,1024);valid(fromRight,1024);
});

test('Adding reuses available gaps and leaves a removed map optional',()=>{
 const rows=[rect('pack',0,0),rect('tanks',16,0),rect('quests',0,8,24,10)];
 const withRoute=grid.add(rows,'route',1024);
 assert.equal(find(withRoute,'map'),undefined);
 assert.deepEqual(find(withRoute,'route'),rect('route',8,0,8,5));
 assert.deepEqual(grid.add(withRoute,'route',1024),withRoute);
 const withMap=grid.add(withRoute,'map',1024);
 assert.equal(find(withMap,'map').y,18);
 valid(withMap,1024);
 assert.equal(rows.length,3);
});

test('Saved geometry remains deterministic through mixed gestures and window sizes',()=>{
 let seed=504;
 const random=n=>Math.floor(n*(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 let rows=[];
 for(let i=0;i<350;i++){
  const width=320+random(1600),id=ids[random(ids.length)];
  if(i%30===0)rows=ids.map(key=>rect(key,random(30),random(240),random(30),random(50)));
  if(i%7===0)rows=rows.filter(r=>r.id!==id);
  const before=structuredClone(rows);
  const patch=i%2?{x:random(26)-1,y:random(100)}:{w:random(30),h:random(40)};
  const action=r=>grid.change(grid.add(r,id,width),id,patch,width);
  const next=action(rows);
  assert.deepEqual(next,action(rows));
  assert.deepEqual(before,rows);
  valid(next,width);
  rows=next;
 }
});

test('Helm presets stay usable on overlays and fit the desktop, including quest pins',()=>{
 for(const mode of ['sailing','aboard','explore']){
  for(const width of [320,480,600,640,720,748,808,855,881,930,950,1024,1380,1920,3840]){
   for(const pin of [true,false]){
    const rows=grid.helm(mode,width,pin);
    valid(rows,width);
    assert.equal(!!find(rows,'pinned'),pin);
    assert.equal(!!find(rows,'gauges'),mode==='sailing');
    assert.equal(!!find(rows,'locator'),mode==='aboard');
    assert.equal(!!find(rows,'return'),mode==='explore');
    assert.ok(find(rows,'map')&&find(rows,'tanks'));
    if(width>=950)assert.ok(rows.every(r=>r.y+r.h<=24));
    if(mode==='sailing'&&!pin)assert.equal(find(rows,'map').w,24);
    if(mode==='explore'&&width>=950)assert.equal(find(rows,'pack').x,16);
   }
  }
 }
});

test('Compact Sailing keeps all three instruments visible and Classic keeps its minimums',()=>{
 for(const w of [682,720,734,765,766,800]){
  const rows=grid.helm('sailing',w);
  valid(rows,w);
  for(const id of ['gauges','tanks','route']){
   const r=find(rows,id);
   assert.equal(r.w,8);
   assert.equal(r.h+r.y,24);
  }
  assert.ok(grid.defaults('sailing',w).every(r=>!r.compact));
  assert.equal(grid.minWidth('tanks',w),Math.ceil(24*258/(w+8)));
 }
});
test('Fine changes survive collision handling, new panels and restoration',()=>{
 const rows=grid.helm('sailing',734).map(p=>({...p,fine:true}));
 const moved=grid.change(rows,'gauges',{y:14.125},734);
 assert.equal(find(moved,'gauges').y,14.125);
 assert.equal(find(moved,'gauges').w,8);
 const more=grid.add(moved,'ship',734);
 assert.ok(find(more,'ship').fine);
 valid(more,734);
});
