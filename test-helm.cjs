'use strict';
// node test-helm.cjs [optional-save-directory-or-file]
// No UI, network, game process, file changes or player-specific fixtures.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {parseSaveAsync} = require('./save.cjs');
require('./helm.js');
const H = globalThis.Helm;
test('Live attachments replace saved extras only on verified readings',()=>{
 const saved={main:{diesel:2000,battery:6000},diesel:[{kind:'container',amount:450}],battery:[],petrol:[]};
 const raw={version:1,count:2,units:{BP_Module_Diesel_Container_C1:{amount:0,capacity:2000},
  BP_Module_Battery_C2:{amount:3500,capacity:6000}}};
 const decode=r=>H.liveReserves(r,saved,656598);
 const reading=H.reserves(decode(raw),{dieselMain:false},656598);
 assert.equal(reading.diesel.capacity,2000);
 assert.equal(reading.diesel.total,0);
 assert.equal(reading.battery.total,9500);
 assert.equal(H.liveReserves(raw,saved,1),null);
 for(const bad of [{...raw,count:3},{...raw,version:2},{...raw,units:[]},
  {...raw,count:1,units:{BP_Module_Diesel_Container_C3:{amount:2,capacity:500}}},
  {...raw,count:1,units:{BP_Module_Battery_C3:{amount:-1,capacity:6000}}}])assert.equal(decode(bad),null);
 saved.petrol.push({kind:'barrel',amount:0});
 const mixed={...raw,count:4,units:{...raw.units,BP_Module_Petrol_Barrel_C4:{amount:0,capacity:500},
  BP_Module_Petrol_Container_C5:{amount:1530.719,capacity:2000}}};
 assert.equal(H.reserves(decode(mixed),{},656598).petrol.capacity,2500);
 assert.equal(H.reserves(decode(mixed),{petrol:'container'},656598).petrol.capacity,2000);
 mixed.units.BP_Module_Petrol_Barrel_C4.amount=501;
 assert.equal(decode(mixed),null);
 saved.diesel.push({kind:'barrel',amount:0});
 assert.equal(decode(raw),null);
});
const point = (x, y, yaw) => ({x,y,yaw});
const close = (actual, expected) => assert(Math.abs(actual-expected) < 1e-7,
  'Expected ' + expected + ', got ' + actual);
const tick = (sec, player, boat, vessel, session='a') =>
  ({at:sec*1000, player, boat, vessel, session});
const east = point(0,0,0);
const north = point(0,0,-90);
const sea = point(0,0);

test('Marker easing handles missed frames, long pauses and saved or missing readings without changing telemetry',()=>{
 let scheduled=0;
 const move=H.markerMotion(100,()=>scheduled++);
 const start=Object.freeze(point(12,10)),end=Object.freeze(point(12.01,10));
 assert.equal(move(start,1000,'a',0),start);
 close(move(end,1100,'a',100).x,12);
 close(move(end,1100,'a',195).x,12.005);
 close(move(end,1100,'a',310).x,end.x);
 assert.equal(scheduled,2);
 assert.equal(move(start,2000,'a',325),start);
 assert.equal(move(end,2100,'a',2000),end);
 assert.equal(move(start,2200,'b',2100),start);
 assert.equal(move(null,2300,'b',2200),null);
 assert.equal(move(end,2400,'b',2300),end);
 assert.equal(move(start,null,'b',2400),start);
 assert.equal(scheduled,2);
});

test('UE yaw converts to geographic bearings, including negative and wrapped turns', () => {
  assert.deepEqual([-90,0,90,180,-180,270,630].map(yaw => H.yaw({yaw})),[0,90,180,270,270,0,0]);
  for (const yaw of [undefined, null, NaN, Infinity, '12']) assert.equal(H.yaw({yaw}),null);
  assert.equal(H.angle(-721),359);
  close(H.distance(point(.1,.1),point(.4,.5)),50);
  assert.equal(H.distance(null,sea),Infinity);
});

test('Vessel heading follows the bow even when drifting sideways or reversing', () => {
  const player = point(.04,0,135);
  const prev = H.sample(tick(0,player,east,{driving:true}));
  const h = H.sample(tick(1,player,point(-.12,0,0),{driving:true,yaw:-90,speed:14}),prev);
  assert.equal(h.driving,true);
  assert.equal(h.heading,0);
  assert.equal(H.yaw(h.nav),0);
  assert.equal(h.speed,14);
  assert.equal(h.estimated,false);
  assert.equal(h.auto,false);
  assert.equal(h.nav.x,-.12);
  const noVesselYaw = H.sample(tick(2,player,point(-.24,0,0),{driving:true}),h);
  assert.equal(noVesselYaw.heading,90);
  close(noVesselYaw.speed,12);
  close(noVesselYaw.smooth,12*.33+14*.67);
});

test('8×8 follows the chassis while reversing, without borrowing boat or camera readings', () => {
  const riding=(s,x,speed,yaw)=>({...tick(s,north,east,{speed:20,driving:true}),runner:{x,y:2,yaw,speed}});
  const start=H.sample(riding(1,1,0,0));
  assert.ok(start.runner && start.direct && !start.driving);
  assert.equal(start.speed,0);
  assert.equal(start.heading,90);
  assert.equal(start.nav.y,2);
  const moving=H.sample(riding(2,.9,10,0),start);
  assert.equal(moving.speed,10);
  assert.equal(moving.heading,90);
  close(H.route(moving.nav,point(1.9,2),moving.smooth).seconds,10);
  const stop=H.sample(riding(3,.9,0,-90),moving);
  assert.equal(stop.smooth,0);
  assert.equal(stop.heading,0);
  assert.equal(H.sample(riding(3,.9,1,0),null,'boat').speed,20);
  assert.equal(H.sample(riding(3,.9,1,0),null,'player').nav,north);
  const out=H.sample(tick(4,north,null),moving);
  assert.ok(!out.runner && !out.driving);
  assert.equal(out.speed,null);
  assert.equal(out.smooth,null);
  const trail=[];
  for(const sample of [H.sample(tick(0,north,null)),start,moving,out])H.addPoint(trail,sample);
  assert.deepEqual(trail.map(p=>[p.runner,p.break]),[[false,true],[true,true],[true,false],[false,true]]);
});

test('8×8 can estimate movement on older bridges and rejects gaps, warps and source changes', () => {
  const frame=(s,x,session='a')=>tick(s,point(x,4,-90),null,null,session);
  const manual=(s,x,prev,session)=>H.sample(frame(s,x,session),prev,'runner');
  const initial=manual(1,1);
  assert.ok(initial.runner && !initial.direct && initial.estimated);
  assert.equal(initial.heading,null);
  assert.equal(initial.speed,null);
  const moved=manual(1.1,1.01,initial);
  close(moved.speed,10);
  assert.equal(moved.heading,90);
  const stopped=manual(2,1.01,moved);
  assert.equal(stopped.speed,0);
  assert.equal(stopped.heading,90);
  for(const bad of [manual(1.1,2,moved),manual(2,50,moved),manual(8,1.2,moved),manual(2,1.2,moved,'b')]){
    assert.equal(bad.speed,null);
    assert.equal(bad.heading,null);
  }
  const direct=(s,x,speed,prev)=>H.sample({...frame(s,0),runner:{x,y:5,speed}},prev);
  const enter=direct(2,1.05,undefined,moved);
  assert.equal(enter.speed,null);
  const travel=direct(3,1.1,undefined,enter);
  close(travel.speed,5);
  assert.equal(travel.heading,90);
  close(direct(4,1.2,0,travel).speed,10);
  assert.equal(direct(4,1.1,0,travel).speed,0);
  assert.equal(manual(4,1.2,travel).speed,null);
  assert.equal(H.sample(frame(4,1.2),travel).runner,false);
});

test('Explicit controls take precedence over proximity and automatic selection', () => {
  const player = point(.07,0,90);
  const foot = tick(1,player,north,{driving:false});
  const helm = tick(1,player,north,{driving:true});
  assert.equal(H.sample(foot).driving,false);
  assert.equal(H.sample(helm).driving,true);
  const forcePlayer = H.sample(helm,null,'player');
  assert.equal(forcePlayer.nav,player);
  assert.equal(forcePlayer.heading,180);
  assert.equal(forcePlayer.driving,false);
  assert.equal(forcePlayer.auto,false);
  const forceBoat = H.sample(foot,null,'boat');
  assert.equal(forceBoat.heading,0);
  assert.equal(forceBoat.driving,true);
  assert.equal(forceBoat.auto,false);
  assert.equal(H.sample(tick(1,player,null,{driving:true}),null,'boat').nav,player);
  assert.equal(H.sample(null),null);
  assert.equal(H.sample({boat:north}),null);
});

test('Automatic mode detects sustained shared motion, then follows a distant player', () => {
  let h = null;
  for (let s=0; s<=2; s++) {
    h = H.sample(tick(s,point(s*.1,.08,180),point(s*.1,0,0)),h);
    assert.equal(h.auto,true);
    assert.equal(h.driving,s>=2);
  }
  close(h.speed,10);
  assert.equal(h.heading,90);
  const away = H.sample(tick(3,point(.3,.5,180),point(.3,0,0)),h);
  assert.equal(away.driving,false);
  assert.equal(away.heading,270);
  // Nearby equal-speed motion in opposite directions is not a shared ride.
  let other;
  for (let i=0;i<3;i++) {
    other=H.sample(tick(i,point(.1-.01*i,0),point(.01*i,0)),other);
    assert.equal(other.driving,false);
  }
});

test('Missing yaw uses travel direction, holds a stationary heading and rejects stale jumps', () => {
  const drive = {driving:true};
  const start = H.sample(tick(0,sea,sea,drive));
  assert.equal(start.heading,null);
  const underway = H.sample(tick(1,sea,point(0,.08),drive),start);
  assert.equal(underway.estimated,true);
  assert.equal(underway.heading,180);
  close(underway.speed,8);
  const stopped = H.sample(tick(2,sea,point(0,.08),drive),underway);
  assert.equal(stopped.heading,180);
  assert.equal(stopped.smooth,0);
  for (const next of [tick(2,sea,sea,drive),tick(1,sea,sea,drive),
    tick(9,sea,sea,drive),tick(3,sea,sea,drive,'new')]) {
    const h = H.sample(next,stopped);
    assert.equal(h.speed,null);
    assert.equal(h.heading,null);
  }
  const jump = H.sample(tick(3,sea,point(90,0),drive),stopped);
  assert.equal(jump.speed,null);
  assert.equal(jump.smooth,null);
  const walking = H.sample(tick(4,point(0,.015),null),H.sample(tick(3,sea,null)));
  close(walking.smooth,1.5);
});

test('Short samples keep the course at low speed and smooth ETA consistently', () => {
  const start=H.sample(tick(0,sea,sea,{driving:true,speed:10}));
  const drive={driving:true,speed:2};
  let fast=start;
  for(let i=1;i<=10;i++){
    fast=H.sample(tick(i/10,sea,point(i*.002,0),drive),fast);
    close(fast.heading,90);
  }
  close(fast.smooth,H.sample(tick(1,sea,point(.02,0),drive),start).smooth);
});

test('Course, shortest signed turn, ETA, arrival radius and region separation', () => {
  for (const [dest,heading,turn] of [[point(0,-1),0,-90],[point(1,0),90,0],
    [point(0,1),180,90],[point(-1,0),270,-180]]) {
    const route = H.route(east,dest,2);
    assert.deepEqual([route.to,route.turn,route.meters,route.seconds],[heading,turn,100,50]);
  }
  assert.equal(H.route(point(0,0,-91),point(0,-1),2).turn,1);
  assert.equal(H.route(point(0,0,-89),point(0,-1),2).turn,-1);
  assert.equal(H.route(sea,point(1,0),0).turn,null);
  assert.equal(H.route(sea,point(1,0),.39).seconds,null);
  assert.equal(H.route(sea,point(.049,0),1).arrived,true);
  assert.equal(H.route(sea,point(0,-600),5),null);
  assert.equal(H.route(null,sea,1),null);
  assert.deepEqual([undefined,-1,12,60,70,3601].map(H.eta),['\u2014','\u2014','12s','1m','2m','1h 1m']);
});

test('Each tank independently prefers valid live values, including zero and expanded grids', () => {
  const saved = {diesel:450,battery:5900};
  const live = vessel=>({boat:sea,vessel});
  const orig = H.tanks(saved,null);
  assert.deepEqual(orig.diesel,{val:450,max:2000,fresh:false,grid:false});
  assert.equal(orig.battery.max,6000);
  assert.deepEqual(H.tanks(saved,{vessel:{diesel:0}}),orig);
  for (const bad of [NaN,Infinity,-2,1e9,'7',null]) {
    assert.deepEqual(H.tanks(saved,live({diesel:bad})).diesel,orig.diesel);
  }
  const mixed = H.tanks(saved,live({diesel:0,dieselMax:1000}));
  assert.deepEqual(mixed.diesel,{val:0,max:1000,fresh:true,grid:false});
  assert.deepEqual(mixed.battery,orig.battery);
  const grid = H.tanks(saved,live({battery:8200,batteryScope:'grid',batteryMax:12000}));
  assert.deepEqual(grid.battery,{val:8200,max:12000,fresh:true,grid:true});
  assert.equal(H.tanks(saved,live({battery:300,batteryScope:'grid',batteryMax:50})).battery.max,null);
  assert.equal(H.tanks({diesel:2700},null).diesel.max,null);
  assert.equal(H.tanks(null,null).diesel.val,null);
});

test('Reserve fills use rated capacity of complete selected storage on supported builds',()=>{
  const build=656598, sample={main:{diesel:1000,battery:3000},
    diesel:[{kind:'container',amount:500},{kind:'barrel',amount:500}],
    petrol:[{kind:'portable',amount:100}],battery:[{kind:'battery',amount:1500},{kind:'large',amount:30000}]};
  const all=H.reserves(sample,{},build);
  assert.equal(all.diesel.fill,2000/4500);
  assert.equal(all.petrol.fill,.5);
  assert.equal(all.battery.fill,34500/42000);
  assert.equal(H.reserves(sample,{dieselMain:false,diesel:'container'},build).diesel.fill,.25);
  for(const key of ['diesel','petrol','battery']){
    const fuel=key!=='battery';
    for(const [kind,cap] of Object.entries(fuel?{portable:200,barrel:500,container:2000}:{portable:500,battery:6000,large:30000})){
      for(const amount of [0,cap/2,cap,cap+1,null,NaN,-1]){
        const r=H.reserves({[key]:[{kind,amount}]},{[key+'Main']:false},build)[key];
        assert.equal(r.fill,amount!=null&&amount>=0&&amount<=cap?amount/cap:null);
      }
    }
  }
  for(const b of [undefined,612251,999999])assert.equal(H.reserves(sample,{},b).battery.fill,null);
  for(const row of [{kind:'large',amount:500},{kind:'barrel',amount:null},{kind:'portable',amount:201}]){
    const r=H.reserves({...sample,diesel:[row]}, {},build).diesel;
    assert.equal(r.fill,null);
    assert.ok(r.total>=1000);
  }
  const uncertain={...sample,partial:{diesel:['portable']}};
  assert.equal(H.reserves(uncertain,{},build).diesel.fill,null);
  assert.equal(H.reserves(uncertain,{diesel:'barrel'},build).diesel.fill,2000/4500);
  assert.equal(H.reserves({petrol:[]},{},build).petrol.fill,null);
});

test('Saved reserves use one main reading and each attached module once, independent of fill level',()=>{
  const sample={main:{diesel:2000,battery:0},diesel:[
    {kind:'container',amount:2000},{kind:'container',amount:2000}],
    battery:[{kind:'portable',amount:500},{kind:'battery',amount:2500},{kind:'large',amount:1}]};
  assert.equal(H.reserves(null,{}),null);
  const all=H.reserves(sample);
  assert.equal(all.diesel.total,6000);
  assert.equal(all.diesel.extra,4000);
  assert.equal(all.diesel.count,2);
  assert.equal(all.battery.total,3001);
  assert.equal(all.battery.partial,false);
  const large=H.reserves(sample,{diesel:'large',battery:'battery'});
  assert.equal(large.diesel.total,2000);
  assert.equal(large.battery.total,2501);
  assert.equal(large.battery.count,2);
  assert.equal(H.reserves(sample,{dieselMain:false}).diesel.total,4000);
  assert.equal(H.reserves(sample,{dieselMain:false,diesel:'large'}).diesel.total,null);
  assert.equal(H.reserves(sample,{battery:'large'}).battery.total,1);
  sample.diesel.push({kind:'barrel',amount:110},{kind:'portable',amount:200},{kind:'large',amount:0});
  assert.equal(H.reserves(sample,{diesel:'barrel'}).diesel.total,6110);
  assert.equal(H.reserves(sample,{diesel:'container'}).diesel.total,6000);
  assert.equal(H.reserves(sample,{diesel:'large',dieselMain:false}).diesel.total,0);
  assert.equal(H.reserves(sample,{diesel:'__proto__',dieselMain:'false'}).diesel.total,6310);
});

test('Missing values produce a subtotal only for the affected selection and never imply empty',()=>{
  for(const amount of [null,NaN,Infinity,-1,1e9,'10',undefined]){
    const sample={main:{diesel:amount,battery:0},diesel:[],battery:[
      {kind:'portable',amount},{kind:'large',amount:3500}]};
    const {diesel,battery}=H.reserves(sample);
    assert.equal(diesel.total,null);
    assert.equal(diesel.partial,true);
    assert.equal(battery.total,3500);
    assert.equal(battery.missing,1);
    assert.equal(battery.partial,true);
    assert.equal(H.reserves(sample,{battery:'large'}).battery.partial,false);
    assert.equal(H.reserves({...sample,partial:{battery:['unknown']}},{battery:'large'}).battery.partial,true);
  }
  for(const diesel of [undefined,{},[null],[{kind:'bad',amount:2}],Array(1025)]){
    const result=H.reserves({main:{diesel:0},diesel}).diesel;
    assert.equal(result.partial,true);
    assert.equal(result.total,0);
  }
});

test('Petrol stays separate and an uncertain barrel only affects filters that count it',()=>{
  const saved={main:{diesel:500,battery:200,petrol:900},diesel:[],battery:[],
    petrol:[{kind:'portable',amount:10},{kind:'container',amount:1400}],partial:{diesel:['barrel']}};
  const totals=H.reserves(saved);
  assert.equal(totals.petrol.total,1410);
  assert.equal(totals.petrol.includeMain,false);
  assert.equal(totals.diesel.total,500);
  assert.equal(totals.diesel.partial,true);
  assert.equal(totals.battery.partial,false);
  assert.equal(totals.petrol.partial,false);
  const big=H.reserves(saved,{diesel:'container',petrol:'barrel'});
  assert.equal(big.petrol.total,1400);
  assert.equal(big.diesel.partial,false);
});

test('Quest IDs, duplicates, invalid counters, bounds and sorting are validated', () => {
  const q = {id:'DA_Quest_Log_1',status:'InProgress'};
  for (const value of [null,{},[],[null],[q,q],Array(2049).fill(q),
    [{...q,id:'DA_Quest_<tag>'}],[{...q,id:1}],[{...q,status:4}],[{...q,status:'foo&bar'}]]) {
    assert.equal(H.quests(value),null);
  }
  const tasks = [null,{index:-1,value:1},{index:4096,value:0},{index:0,value:NaN},
    {index:1,value:-1},{index:2,value:'9'},{index:3,value:12,goal:0,name:'x'.repeat(200)},
    {index:0,value:0,goal:7,private:'ignored'}];
  assert.deepEqual(H.quests([{...q,tasks}]),[{...q,tasks:[
    {index:0,value:0,goal:7,name:''},{index:3,value:12,goal:null,name:'x'.repeat(150)}
  ]}]);
  assert.deepEqual(H.quests([q]),[{...q,tasks:[]}]);
});

test('Tracks ignore jitter, split on warp, pause, time reversal or restart and cap memory', () => {
  const list = [];
  const append = (at,x,session='boat') => H.addPoint(list,{nav:point(x,0),at,session,driving:true});
  assert.equal(H.addPoint(list,null),false);
  assert.equal(append(0,0),true);
  assert.equal(append(1000,.015),false);
  append(2000,.1);
  append(3000,10);
  append(4000,10.3);
  append(20000,10.4);
  append(19000,10.5);
  append(20000,10.6,'new');
  assert.deepEqual(list.map(p=>p.break),[true,false,true,false,true,true,true]);
  const groups = H.summary(list);
  assert.deepEqual(groups.map(g=>g.points),[2,2,1,1,1]);
  close(groups.reduce((total,g)=>total+g.meters,0),40);
  assert.deepEqual(H.summary([]),[]);
  for (let i=0;i<12003;i++) append(i*1000,i*.04,'long');
  assert.equal(list.length,12000);
  const [retained] = H.summary(list);
  assert.equal(retained.points,12000);
  close(retained.meters,11999*4);
  const switched=[];
  for (const [x,at,driving] of [[0,0,false],[.1,0,false],[.2,1000,true],[.3,2000,true]]) {
    H.addPoint(switched,{at,session:'one',driving,nav:point(x,0)});
  }
  close(H.summary(switched).reduce((n,g)=>n+g.meters,0),10);
});

const ctx = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'ports.js'),'utf8'),ctx);
const ports = Array.from(ctx.window.PORTS, ([name,x,y])=>({name,x,y}));
test('Discovered locations link to chart names and aliases without inventing missing positions', () => {
  const ids = ['Nomad_Tower','Sector_A_Warehouse_Storage','Habitat_Node_02','Lazarus_Complex',
    'Unmapped_Harbor','Nomad_Tower'].map(id=>'DA_Location_'+id);
  const rows=H.discoveries(ids,ports);
  assert.deepEqual(rows.map(r=>r.name),['Nomads Tower','Central Warehouse Alpha',
    'Habitat Node 02-23','Lazarus Complex','Unmapped Harbor']);
  for (const row of rows.slice(0,4)) assert.equal(row.place,ports.find(p=>p.name===row.name));
  assert.equal(rows[4].place,null);
  assert.deepEqual(H.discoveries(null,ports),[]);
  assert.equal(H.discoveries(['DA_Location_constructor'],ports)[0].place,null);
  for (const name of ['Brighton','Winston','Dover','Lincoln','Hampton']) {
    const id='DA_Location_'+name+'_Grave_Ruins';
    const [grave]=H.discoveries([id],ports);
    assert.equal(ports.filter(p=>p.name===name+' Grave').length,1);
    assert.equal(grave.id,id);
    assert.equal(grave.place,ports.find(p=>p.name===name+' Grave'));
  }
  assert.equal(H.discoveries(['DA_Location_York_Grave_Ruins'],ports)[0].place,null);
});

const home = process.env.USERPROFILE || '';
const folder = process.argv[2] || process.env.WATCH_SAVES || path.join(home,'AppData','Local','Voyage','Saved','SaveGames');
test('Local saves provide consistent storage distances and discovery links', async t=>{
  if (!fs.existsSync(folder)) {
    if (process.argv[2] || process.env.WATCH_SAVES) assert.fail('Requested saves not found');
    return t.skip('No local saves');
  }
  const files=fs.statSync(folder).isFile()?[folder]:fs.readdirSync(folder,{recursive:true,withFileTypes:true})
    .filter(f=>f.isFile()&&/(?:^|_)(AutoSave_)?\d+\.sav$/i.test(f.name))
    .map(f=>path.join(f.parentPath||f.path,f.name));
  assert(files.length>0);
  for (const file of files) {
    const before = fs.statSync(file);
    const data = await parseSaveAsync(fs.readFileSync(file));
    const ids = data.discovered.locations;
    const places = H.discoveries(ids,ports);
    assert.equal(places.length,new Set(ids).size);
    for (const row of places) {
      if (row.place) assert(Number.isFinite(H.distance(data.player,row.place)));
    }
    for (const box of data.inventory?.boxes || []) {
      assert(Number.isFinite(H.distance(data.player,box)));
      assert.equal(box.items.length,new Set(box.items.map(it=>it.id)).size);
    }
    if (data.quests.length) assert.equal(H.quests(data.quests)?.length,data.quests.length);
    assert.equal(fs.statSync(file).mtimeMs,before.mtimeMs);
  }
  t.diagnostic('Checked '+files.length+' real saves without writing or exposing player data.');
});

test('Identical box labels have independent stable chart keys',()=>{
 const box={cat:'Storage',name:'Box · Container',boxId:'BP_Inventory_PlayerBox_C_1'};
 assert.notEqual(H.placeKey(box),H.placeKey({...box,boxId:'BP_Inventory_PlayerBox_C2'}));
 assert.equal(H.placeKey(box),H.placeKey({...box,name:'Moved',boxId:'BP_Inventory_PlayerBox_C1'}));
});
