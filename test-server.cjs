'use strict';
const {strict:assert}=require('node:assert'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'watchkeeper-test-'));
if(process.env.WATCH_TEST_FIXTURES==='1')process.env.WATCH_SAVES=tmp;
const file=process.env.WATCH_FEED=path.join(tmp,'simulation.json');
const cargoFile=path.join(tmp,'watchkeeper-inventory.json');
process.env.WATCH_NO_OPEN='1';
process.env.WATCH_PORT=String(48000+Math.floor(Math.random()*1000));
const {serve,position}=require('./server.cjs');
const server=serve(),base='http://127.0.0.1:'+process.env.WATCH_PORT;
async function run(){
 await once(server,'listening');
 for(const resource of ['/feedback-model.js','/report-model.js','/feedback.js','/feedback.css','/hotkey.js']){
  const res=await fetch(base+resource);assert.equal(res.status,200);assert.ok((await res.text()).length>100);
 }
 const badge=await fetch(base+'/mark.svg');
 assert.equal(badge.status,200);
 assert.match(badge.headers.get('content-type'),/^image\/svg\+xml\b/);
 assert.deepEqual(Buffer.from(await badge.arrayBuffer()),fs.readFileSync(path.join(__dirname,'mark.svg')));
 const page=await (await fetch(base+'/')).text();
 assert.match(page,/<link rel="icon" href="mark\.svg"/);
 assert.match(page,/<img src="mark\.svg"/);
 for(const resource of [...['item-icons.js','item-icons.css','chart-skin.js','instruments.js','field.js','onboard.js','dark-helm.css','instruments.css','field.css','onboard.css'].map(name=>'/'+name),'/ship.svg','/style.css','/chart.js','/ports.js','/app.js','/helm.js','/dashboard.js','/cargo.js','/cargo.css','/deck.js','/deck.css','/layout-grid.js','/layout.js','/layout.css','/layout-panels.css','/release.js','/updates.js','/updates.css']){
  const res=await fetch(base+resource);assert.equal(res.status,200);assert.ok((await res.text()).length>100);
 }
 assert.equal((await fetch(base+'/settings.json')).status,404);
 const info=await(await fetch(base+'/api/update-info')).json();
 assert.equal(info.version,require('./package.json').version);
 assert.equal((await fetch(base+'/api/updates?repo=invalid/test')).status,403);
 const denied=await fetch(base+'/api/updates?repo=other.invalid',{headers:{'X-Watchkeeper-Check':'1'}});
 assert.deepEqual(await denied.json(),{error:'invalid'});
 assert.equal((await fetch(base+'/api/updates?repo=example/project',{headers:{'X-Watchkeeper-Check':'1',Origin:'https://example.org'}})).status,403);
 assert.equal((await fetch(base+'/api/state',{headers:{Origin:'https://example.org'}})).status,403);
 assert.equal((await fetch(base+'/api/state',{method:'POST'})).status,403);
 assert.equal((await fetch(base+'/api/live',{headers:{Origin:'https://example.org'}})).status,403);
 assert.equal((await fetch(base+'/api/live',{method:'POST'})).status,403);
 assert.equal((await fetch(base+'/api/save?tag=arbitrary')).status,409);
 const state=async()=>await (await fetch(base+'/api/state')).json();
 const frame=async()=>{
  const r=await fetch(base+'/api/live');
  assert.equal(r.status,200);
  assert.equal(r.headers.get('cache-control'),'no-store');
  return r.json();
 };
 assert.equal(await frame(),null);
 const s=await state();
 assert.equal(s.inventory,null);
 assert.equal((await fetch(base+'/watchkeeper-inventory.json')).status,404);
 for(const slot of s.slots){
  assert.ok(!slot.file);
  const data=await (await fetch(base+'/api/save?tag='+slot.tag)).json();
  assert.ok(Number.isFinite(data.player.x));
  console.log('Loaded',slot.label,'quests',data.quests.length,'map cells',data.cells.length);
 }
 const p={x:124500,y:-28100,z:400,yaw:12};
 const at=Date.now()/1000;
 fs.writeFileSync(file,JSON.stringify({at,player:p,boat:p}));
 const live=(await state()).live;
 assert.deepEqual(live.player,{x:12.45,y:-2.81,z:4,yaw:12});
 assert.equal(live.boat.x,12.45);
 assert.equal(live.runner,null);
 assert.equal(live.at,at*1000);
 assert.deepEqual(await frame(),live,'The original bridge should still work');
 fs.writeFileSync(file,'{"player":');
 assert.deepEqual(position(),live);
 fs.writeFileSync(file,JSON.stringify({at,player:{x:0,y:0,z:0,yaw:0}}));
 assert.equal(position(),null,'Main menu pawn should never appear on the map');
 fs.writeFileSync(file,JSON.stringify({at,player:p,boat:p}));
 assert.deepEqual(position(),live);
 fs.writeFileSync(file,JSON.stringify({at:at-45,player:p}));
 const clock=Date.now;
 try{Date.now=()=>clock()+6000;assert.equal(position(),null)}
 finally{Date.now=clock}
 // A sequenced bridge can send multiple distinct poses within one os.time second.
 const start=clock()+120, now=Math.floor(clock()/1000);
 const sample={session:'test-A',at:now,seq:1,player:p,boat:p,vessel:{yaw:126.5,driving:false,battery:0},
  quests:[{id:'DA_Quest_Test',status:'InProgress',tasks:[{index:1,value:2}]}]};
 const write=(value,ms)=>{
  fs.writeFileSync(file,JSON.stringify(value));
  fs.utimesSync(file,ms/1000,ms/1000);
  return Math.trunc(fs.statSync(file).mtimeMs);
 };
 const stamp=write(sample,start);
 const a=await frame();
 assert.equal(a.at,stamp);assert.equal(a.seq,1);assert.equal(a.session,sample.session);
 assert.deepEqual(a.vessel,sample.vessel);assert.deepEqual(a.quests,sample.quests);
 assert.deepEqual((await state()).live,a);
 assert.strictEqual(position(),position(),'Unchanged bytes should reuse the parsed object');
 const next={...sample,gameTime:'08:32',sunZ:-0.25,moonZ:0.2,seq:2,player:{...p,yaw:45},runner:{x:15300,y:25000,z:420,yaw:0,speed:10.5}};
 const stamp2=write(next,start+125);
 const b=await frame();
 assert.equal(b.sunZ,-0.25);assert.equal(b.moonZ,0.2);assert.equal(b.gameTime,'08:32');assert.equal(b.at,stamp2);assert.equal(b.player.yaw,45);assert.ok(b.at>a.at);
 assert.deepEqual(b.runner,{x:1.53,y:2.5,z:4.2,yaw:0,speed:10.5});
 assert.deepEqual((await state()).live,b,'Both endpoints must agree on the vehicle being driven');
 write({...sample,gameTime:'24:60',seq:3,player:{...p,yaw:62}},start+125);
 const c=await frame();
 assert.equal(c.gameTime,undefined);assert.equal(c.at,b.at+1,'A distinct sequence must survive a file time collision');
 assert.equal(c.seq,3);assert.equal(c.player.yaw,62);
 assert.equal(c.runner,null,'Exiting the 8x8 must clear the previous runner reading');
 // The slow endpoint owns cargo. Verify a transfer without touching any save.
 const cargo={at:now,session:sample.session,aboard:true,pack:{usedSlots:1,maxSlots:15},
  backpack:[{id:'DA_Material_Test',count:2}],
  boxes:[{id:'BP_Inventory_PlayerBox_C11',aboard:true,usedSlots:0,maxSlots:20,items:[]}]};
 const inventory=async()=> (await state()).inventory;
 const put=data=>fs.writeFileSync(cargoFile,JSON.stringify(data));
 assert.equal(await inventory(),null,'A missing sidecar is not an empty backpack');
 put(cargo);
 assert.deepEqual(await inventory(),cargo);
 assert.deepEqual(await frame(),c,'Motion responses must not contain inventory');
 const transfer={...cargo,backpack:[],pack:{usedSlots:0,maxSlots:15},
  boxes:[{...cargo.boxes[0],usedSlots:1,items:cargo.backpack}]};
 put(transfer);
 assert.deepEqual(await inventory(),transfer);
 fs.writeFileSync(cargoFile,'{"at":');
 assert.deepEqual(await inventory(),transfer,'Keep counts while a write completes');
 fs.writeFileSync(cargoFile,'');
 assert.deepEqual(await inventory(),transfer,'Truncation is not an empty inventory');
 fs.unlinkSync(cargoFile);
 assert.equal(await inventory(),null,'Removing the file clears the snapshot');
 for(const invalid of [{session:'old'},{session:null},{session:''},{session:23},
   {at:now-10},{at:now+15},{at:now+.5},{at:String(now)}]){
  put(cargo);assert.deepEqual(await inventory(),cargo);
  put({...cargo,...invalid});
  assert.equal(await inventory(),null,'Wrong session, missing fields or wrong source time');
 }
 put({session:sample.session,at:now});
 assert.equal(await inventory(),null);
 put(cargo);
 fs.utimesSync(cargoFile,now-60,now-60);
 assert.equal(await inventory(),null,'The file and source clocks must both be current');
 put({...cargo,padding:' '.repeat(1048576)});
 assert.equal(await inventory(),null,'Oversized snapshots are not read');
 for(const fields of [{backpack:[]},{boxes:[]},{aboard:false}]){
  const partial={session:sample.session,at:now,...fields};
  put(partial);
  assert.deepEqual(await inventory(),partial,'Accept complete individual sources');
 }
 put(cargo);
 assert.deepEqual(await inventory(),cargo);
 for(const seq of [3,2,0,-1,1.5]){
  write({...next,seq},start+250);
  assert.deepEqual(await frame(),c,'Ignore repeated, regressing or invalid sequences');
 }
 write({...next,seq:4,at:now-40},start+375);
 assert.deepEqual(await frame(),c,'A fresh file must not legitimize an old payload');
 write({...next,seq:4},start-40000);
 assert.deepEqual(await frame(),c,'A fresh payload must not legitimize an old file');
 fs.writeFileSync(file,'{"seq":4,');
 assert.deepEqual(await frame(),c,'Preserve the last good pose during an incomplete write');
 write({...sample,seq:4,player:{x:0,y:0,z:0,yaw:0},boat:null},start+500);
 assert.equal(await frame(),null,'Title screen clears the signal');
 assert.equal(await inventory(),null,'Menu must not leak a still-fresh inventory');
 write({...next,seq:3},start+625);
 assert.equal(await frame(),null,'Older frames must not resurrect a previous world');
 write({...sample,session:'test-B'},start+750);
 assert.equal((await frame()).seq,1,'A new session can restart its sequence');
 assert.equal(await inventory(),null,'A new world must not inherit the previous inventory');
 put({...cargo,session:'test-B'});
 assert.deepEqual(await inventory(),{...cargo,session:'test-B'});
 fs.writeFileSync(cargoFile,'{"at":');
 try{
  Date.now=()=>start+9000;
  write({...sample,seq:2,session:'test-B',at:now+9},start+9000);
  const after=await state();
  assert.equal(after.live.seq,2);assert.equal(after.inventory,null,'Partial writes cannot extend freshness');
 }finally{Date.now=clock}
 write({...sample,seq:3,session:'test-B'},start+1000);
 const beforeExpiry=position();
 assert.equal(beforeExpiry.seq,3);
 put({...cargo,session:'test-B',at:now+1});
 assert.ok(await inventory());
 fs.writeFileSync(file,'');
 assert.deepEqual(position(),beforeExpiry);
 try{
  Date.now=()=>start+7000;
  assert.equal(position(),null,'Partial files must not extend freshness');
  assert.equal(await inventory(),null,'No inventory when the live position has expired');
 }
 finally{Date.now=clock}
 for(const session of [null,'','  ',17]){
  write({...sample,session},start+1400);
  put({...cargo,session});
  const rejected=await state();
  assert.ok(rejected.live);
  assert.equal(rejected.inventory,null,'An invalid live session cannot select any inventory');
 }
 const truck={...sample,session:'test-truck',boat:null,player:{x:0,y:0,z:0,yaw:0},runner:{x:25000,y:-14000}};
 write(truck,start+1500);
 assert.deepEqual((await frame()).runner,{x:2.5,y:-1.4,z:null,yaw:null,speed:null},'A truck alone supplies a live position');
 write({...truck,seq:2,runner:{...truck.runner,speed:0}},start+1600);
 assert.equal((await frame()).runner.speed,0,'A stopped truck is distinct from an unavailable speed');
 write({...next,seq:3,session:truck.session,runner:{x:'bad',y:0}},start+1700);
 const malformed=await frame();
 assert.equal(malformed.runner,null);
 assert.deepEqual(malformed.boat,live.boat,'An invalid truck must not suppress the player or boat signal');
 console.log('HTTP, save loading, motion, 8x8, inventory transfers, expiry, session, partial and title-screen checks passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
 server.close();for(const p of [file,cargoFile])if(fs.existsSync(p))fs.unlinkSync(p);fs.rmdirSync(tmp);
});

