'use strict';
// Run with node test-save.cjs [directory-or-file]. Uses no network or writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {deflateSync} = require('node:zlib');
const {parseSave, parseSaveAsync} = require('./save.cjs');

function int(n) {
  const bytes = Buffer.alloc(4);
  bytes.writeInt32LE(n);
  return bytes;
}
const cat = (...parts) => Buffer.concat(parts);
const str = s => cat(int(s.length + 1), Buffer.from(s + '\0'));
const field = (name, type, value) =>
  cat(str(name), str(type), int(0), int(value.length), Buffer.from([0]), value);
const none = str('None');

// Synthetic tag stream. No part of a player's save is in these fixtures.
function fixture(questFields) {
  const vec = Buffer.alloc(24);
  vec.writeDoubleLE(-21250, 0);
  vec.writeDoubleLE(-10190000, 8);
  vec.writeDoubleLE(-5400, 16);
  const player = field('PlayerData', 'StructProperty',
    cat(field('LastLocation', 'StructProperty', vec), field('Level', 'IntProperty', int(7)), none));
  const quest = field('QuestState', 'MapProperty', cat(
    int(0), int(1), field('PrimaryAssetName', 'NameProperty', str('DA_Quest_Test')), none,
    questFields ?? cat(field('Status', 'EnumProperty', str('FVoyageQuestStatus::InProgress')),
      field('TaskProgress', 'MapProperty', cat(int(0), int(1), Buffer.from([2]), int(5)))), none
  ));
  const cells = field('VisitedCells', 'MapProperty', cat(
    int(0), int(1), int((-1019 << 14) | (-2 & 16383)), Buffer.from([175])
  ));
  return cat(Buffer.from('GVAS'), str('/Script/Voyage.VoyageSaveGame'), player, quest,
    Buffer.alloc(131072), cells, none, int(0));
}

function pack(data, codec = 3) {
  const chunks = [];
  for (let i = 0; i < data.length; i += 131072) {
    const raw = data.subarray(i, i + 131072);
    const compressed = codec === 2 ? cat(Buffer.from([0xcc, 0x06]), raw) : deflateSync(raw);
    const h = Buffer.alloc(49);
    h.writeUInt32LE(0x9e2a83c1);
    h.writeUInt32LE(0x22222222, 4);
    h.writeUInt32LE(131072, 8);
    h[16] = codec;
    for (const p of [17, 33]) {
      h.writeUInt32LE(compressed.length, p);
      h.writeUInt32LE(raw.length, p + 8);
    }
    chunks.push(h, compressed);
  }
  return Buffer.concat(chunks);
}

const raw = fixture(), framed = cat(int(raw.length), raw), compressed = pack(framed);
for (const data of [raw, framed, compressed]) {
  const result = parseSave(data);
  assert.deepEqual(result.player, {x: -2.125, y: -1019, z: -54, yaw: null});
  assert.equal(result.level, 7);
  assert.equal(result.boat, null);
  assert.equal(result.inventory, null);
  assert.equal(result.diesel, null);
  assert.equal(result.battery, null);
  assert.equal(result.logs, null);
  assert.deepEqual(result.cells, [[-2,-1019,175]]);
  assert.deepEqual(result.quests, [
    {id:'DA_Quest_Test', status:'InProgress', tasks:[{index:2, value:5}]}
  ]);
}
{
  const status = (key,value) => field(key,'EnumProperty',str('FVoyageQuestStatus::'+value));
  const tasks = field('TaskProgress','MapProperty',cat(int(0),int(3),
    Buffer.from([1]),int(6),Buffer.from([2]),int(0),Buffer.from([0]),int(9)));
  const current = status('Status','InProgress'), legacy = status('status','InProgress');
  for (const tags of [current,legacy,cat(current,legacy)]) {
    assert.deepEqual(parseSave(fixture(cat(tags,tasks))).quests,[
      {id:'DA_Quest_Test',status:'InProgress',tasks:[{index:0,value:9},{index:1,value:6},{index:2,value:0}]}
    ]);
  }
  assert.deepEqual(parseSave(fixture(cat(current,status('status','Completed')))).quests,[]);
  assert.deepEqual(parseSave(fixture(status('STATUS','Completed'))).quests,[]);
}
// A copied file has its own Windows timestamp. Only the typed world update
// time is authoritative for the loaded snapshot.
{
  const type = (name, children=0) => cat(str(name),int(children));
  function timeFixture(value, count=1, kind='Int64Property', ...creation) {
    const worlds = cat(int(0),int(count),str('voyageworld2'),...creation,
      field('LastUpdateTime',kind,cat(int(value),int(0))),none);
    const map = cat(str('GameProgress'),type('MapProperty',2),type('StrProperty'),
      type('StructProperty',1),type('GameProgress',1),type('/Script/Voyage'),
      int(worlds.length),Buffer.from([0]),worlds);
    return withActors(field('SlotName','StrProperty',str('test')),map);
  }
  assert.equal(timeFixture(1796297869).savedAt,1796297869000);
  assert.equal(timeFixture(0).savedAt,null);
  assert.equal(timeFixture(1796297869,2).savedAt,null);
  assert.equal(timeFixture(1796297869,1,'DoubleProperty').savedAt,null);
  const created=(t,kind='Int64Property')=>field('CreationTime',kind,cat(int(t),int(0)));
  const times=(...tags)=>timeFixture(1796297869,1,'Int64Property',...tags);
  assert.equal(times(created(1796200000)).createdAt,1796200000000);
  for (const tags of [[],[created(0)],[created(1796297870)],[created(1796200000,'DoubleProperty')],
      [created(1796200000),created(1796210000)]]) {
    assert.equal(times(...tags).createdAt,null);
    assert.equal(times(...tags).savedAt,1796297869000);
  }
  assert.equal(parseSave(raw).savedAt,null);
}
// Generate actor records with the same property boundaries as Voyage. The
// second component mirrors the first one's item map and must not double it.
const val = (key, data) => field(key, 'StructProperty', data);
function itemMap(stacks) {
  return field('Items', 'MapProperty', cat(int(0), int(stacks.length),
    ...stacks.map(([id, count, index], slot) => cat(int(index ?? slot),
      field('AssetName','NameProperty',str(id)),
      val('Data',cat(field('ItemCount','IntProperty',int(count)),none)),
      none))));
}
function component(slot, ...parts) {
  const body = cat(Buffer.from([0]), ...parts, none);
  return cat(int(slot),field('ByteData','ArrayProperty',cat(int(body.length),body)),none);
}
function actor(type, suffix, components, yaw = 0, extra = Buffer.alloc(0)) {
  const transform = Buffer.alloc(36);
  transform.writeDoubleLE(52300, 0);
  transform.writeDoubleLE(-4200, 8);
  transform.writeDoubleLE(630, 16);
  transform.writeUInt16LE(yaw,26);
  return cat(field('ActorClass','ObjectProperty',str('/Game/Test.Test.' + type)),
    field('ActorName','NameProperty',str(type+suffix)),
    val('Transform',transform), field('ComponentData','MapProperty',
      cat(int(0), int(components.length), ...components)), extra, none);
}
function withActors(...parts) {
  return parseSave(cat(raw.subarray(0, -none.length-4), ...parts, none, int(0)));
}

// Synthetic HumanGrow records and a pod's own ByteData. Unreal booleans are
// flags in a zero-length tag, not bytes in the value.
{
  const flag = (key, on) => {
    const t = field(key,'BoolProperty',Buffer.alloc(0));
    if (on) t[t.length-1] = 16;
    return t;
  };
  const seconds = (name, n) => field(name,'Int64Property',cat(int(n),int(0)));
  const score = (key, value) => {
    const bytes = Buffer.alloc(8);
    bytes.writeDoubleLE(value);
    return cat(str('/Game/Test/' + key + '.' + key), bytes);
  };
  const person = (id, type, ...scores) => cat(
    field('Type','EnumProperty',str('EVoyageResultType::'+type)),
    field('UniqueID','StrProperty',str(id)),
    seconds('Timestamp',1700000000),
    seconds('DeliveryTimestamp',type === 'Delivered' ? 1700000042 : 0),
    field('Properties','MapProperty',cat(int(0),int(scores.length),...scores)),none);
  const history = (...people) => field('HumanGrow','ArrayProperty',cat(int(people.length),...people));
  const pod = (suffix, fields, ...modules) => {
    const bytes = cat(Buffer.from([0]),...fields,none);
    return actor('BP_Module_Human_Pod_C',suffix,modules,0,
      field('ByteData','ArrayProperty',cat(int(bytes.length),bytes)));
  };
  const power = on => component(1,field('ModuleState','EnumProperty',str('EVoyageModuleState::On')),
    flag('bHasPower',on));
  const seed = flag('bHasSeedCurrent',true), noSeed = flag('bHasSeedCurrent',false);
  const growing = flag('bHasGrowingStarted',true), noHuman = flag('bHasHumanCurrent',false);
  const full = [noSeed,flag('bHasHumanCurrent',true),growing,field('HumanId','StrProperty',str('internal-2'))];
  const countdown = Buffer.alloc(4);
  countdown.writeFloatLE(12.5);
  const rackless = pod('-83',[seed,noHuman,flag('bHasRackCurrent',false),
    flag('bIsSeedRefrigeratedCurrent',false)],power(false));
  const occupied = pod('_5',full,power(true));
  const delivered = person('internal-1','Delivered',
    score('DA_Physical_Human_Property_Life_Expectancy',40),score('DA_Human_Property_Patience',10.125),
    score('DA_Human_Property_Undisclosed',37));
  const grown = person('internal-2','Success',score('DA_Physical_Human_Property_Intellect',31));
  const h = withActors(rackless,occupied,occupied,
    pod('3',[seed,noHuman,growing,flag('bIsSeedRefrigeratedCurrent',true)]),
    pod('4',[noSeed,noHuman,growing,field('GrowTimer','FloatProperty',countdown)]),
    pod('6',[noSeed,noHuman,flag('bHasGrowingStarted',false),flag('bIsSeedRefrigeratedCurrent',true)]),
    history(delivered,grown)).humans;
  assert.equal(h.partial,false);
  assert.deepEqual(h.people.map(p=>[p.status,p.pod,p.grownAt,p.deliveredAt]),[
    ['delivered',null,1700000000,1700000042],['grown',2,1700000000,null]]);
  assert.deepEqual(h.people[0].stats,{lifeExpectancy:40,height:null,weight:null,intellect:null,
    strength:null,empathy:null,patience:10.125,discipline:null,adaptability:null,communication:null,
    creativity:null,focus:null,leadership:null,logic:null,starChild:null,wisdom:null});
  const extra=withActors(history(person('test','Success',score('DA_Human_Property_Wisdom',7))),
    pod('7',[seed,noHuman,field('HumanPropertiesSimulated','MapProperty',
      cat(int(0),int(1),score('DA_Human_Property_Logic',32)))])).humans;
  assert.equal(extra.people[0].stats.wisdom,7);
  assert.equal(extra.people[0].stats.logic,null);
  assert.doesNotMatch(JSON.stringify(extra),/32|Simulated/);
  assert.equal(h.people[1].stats.intellect,31);
  // Conflicting entries must never choose a score based on map order.
  for (const values of [[79,21],[21,79],[79,21,9],[Infinity,9],[9,NaN]]) {
    const row = person('ambiguous','Delivered',score('DA_Human_Property_Wisdom',0),
      ...values.map(n=>score('DA_Human_Property_Logic',n)));
    const record = withActors(history(row)).humans;
    assert.equal(record.partial,true);
    assert.equal(record.people[0].stats.logic,null,'Duplicate scores are unknown');
    assert.equal(record.people[0].stats.wisdom,0);
    assert.equal(record.people[0].status,'delivered');
  }
  // Build 610707 used a lowercase field for the same saved attribute map.
  const legacy = Buffer.from(grown);
  const keyOffset = legacy.indexOf(str('Properties'));
  assert.ok(keyOffset >= 0);
  str('properties').copy(legacy,keyOffset);
  const older = withActors(occupied,history(legacy)).humans;
  assert.equal(older.partial,false);
  assert.deepEqual(older.people[0],{...h.people[1],pod:1});
  const both = cat(legacy.subarray(0,-none.length),grown.subarray(keyOffset));
  const ambiguousScores = withActors(occupied,history(both)).humans;
  assert.equal(ambiguousScores.partial,true);
  assert.equal(ambiguousScores.people[0].statsUnverified,true);
  assert.equal(older.people[0].statsUnverified,undefined);
  const damagedPods=withActors(occupied,pod('8',[flag('bHasPower',true)])).humans;
  assert.equal(damagedPods.podsIncomplete,true);
  assert.equal(damagedPods.pods.length,1);
  assert.equal(ambiguousScores.people[0].pod,1);
  assert.equal(ambiguousScores.people[0].stats.intellect,null);
  assert.deepEqual(h.pods.map(p=>p.status),['seed','grown','growing','growing','empty']);
  const unlinked = {rackPowered:null,paused:null,seedTimeLeft:null,position:{x:5.23,y:-0.42,z:6.3}};
  assert.deepEqual(h.pods[0],{...unlinked,status:'seed',rack:false,chilled:false,powered:false});
  assert.deepEqual(h.pods[1],{...unlinked,status:'grown',rack:null,chilled:null,powered:true});
  assert.equal(h.pods[2].chilled,true);
  assert.equal(h.pods[4].chilled,null);
  assert.doesNotMatch(JSON.stringify(h),/internal|BP_Module|Undisclosed|DA_Human/);
  assert.deepEqual(withActors(history()).humans,{people:[],pods:[],partial:false,historyAvailable:true});
  assert.equal(withActors().humans,null);
  assert.equal(withActors(pod('8',[flag('bHasPower',true)])).humans,null);
  assert.equal(withActors(field('HumanGrow','ArrayProperty',int(999999))).humans,null);
  const onlyPods = withActors(rackless,field('HumanGrow','ArrayProperty',int(1))).humans;
  assert.deepEqual(onlyPods,{people:[],pods:[h.pods[0]],partial:true,historyAvailable:false});
  // Conflicting copies of the whole history cannot establish delivery.
  const secondHistory = history(person('internal-2','Delivered'));
  for (const histories of [[history(grown),secondHistory],[secondHistory,history(grown)]]) {
    assert.deepEqual(withActors(rackless,...histories).humans,onlyPods);
    assert.equal(withActors(...histories).humans,null);
  }
  assert.deepEqual(withActors(history(grown),history(grown)).humans,withActors(history(grown)).humans);
  const onlyPeople = withActors(history(delivered,int(800)),pod('overflow',[seed])).humans;
  assert.deepEqual(onlyPeople,{people:[h.people[0]],pods:[],partial:true,podsIncomplete:true,historyAvailable:false});
  const ambiguous = withActors(history(grown),occupied,pod('_-7',full)).humans;
  assert.equal(ambiguous.people.length,1);
  assert.equal(ambiguous.people[0].pod,null);
  assert.equal(ambiguous.partial,true);
  const duplicate = withActors(history(grown,person('internal-2','Delivered')),occupied).humans;
  assert.equal(duplicate.people.length,1);
  assert.equal(duplicate.people[0].pod,null);
  assert.equal(duplicate.people[0].status,'unknown');
  assert.equal(duplicate.people[0].statsUnverified,true);
  assert.equal(duplicate.partial,true);
  const conflicts = withActors(history(person('internal-1','Delivered')),
    pod('1',[seed,flag('bHasHumanCurrent',true),flag('bIsSeedRefrigeratedCurrent',false)]),
    pod('2',[noSeed,noHuman]),
    pod('3',[seed,noHuman],power(true),power(false))).humans;
  assert.equal(conflicts.partial,true);
  assert.deepEqual(conflicts.pods.map(p=>p.status),['unknown','unknown','seed']);
  assert.equal(conflicts.pods[2].powered,null);
  assert.equal(conflicts.pods[0].chilled,null);
  const mirrors=withActors(history(grown),occupied,pod('_5',[noHuman,seed],power(false))).humans;
  assert.equal(mirrors.partial,true);
  assert.equal(mirrors.people[0].pod,null);
  assert.deepEqual(mirrors.pods,[{...unlinked,status:'unknown',powered:null,chilled:null,rack:null,position:null}]);
  const reversed = Buffer.from(delivered);
  reversed.writeInt32LE(1699999999,reversed.indexOf(int(1700000042)));
  const inconsistent = withActors(history(reversed)).humans;
  assert.equal(inconsistent.partial,true);
  assert.equal(inconsistent.people[0].deliveredAt,null);
  const uncertain = withActors(history(),pod('9',[noSeed,noHuman,
    field('GrowTimer','FloatProperty',countdown)])).humans;
  assert.equal(uncertain.pods[0].status,'unknown');
  assert.equal(uncertain.partial,true);
  const missing = withActors(history(person('a','FutureType'),
    person('b','Failed',score('DA_Physical_Human_Property_Weight',Infinity))),
    pod('8',[growing,noHuman,noSeed])).humans;
  assert.equal(missing.partial,true);
  assert.deepEqual(missing.people.map(p=>p.status),['unknown','failed']);
  assert.equal(missing.people[1].stats.weight,null);
  assert.equal(missing.people[1].grownAt,null);
  assert.equal(missing.pods[0].status,'unknown');
  // All positions are identical. Only a valid, unique component attachment
  // and the exact actor name can supply rack or seed state.
  const actorData = (...tags) => {
    const bytes = cat(Buffer.from([0]),...tags,none);
    return field('ByteData','ArrayProperty',cat(int(bytes.length),bytes));
  };
  const rackType = 'BP_Module_Lazarus_Rack_C';
  const rack = actor(rackType,'_7',[power(false)],0,actorData(flag('bPaused',true)));
  const onRack = attached('PersistentLevel.'+rackType+'_7.Root');
  const chilled = flag('bIsSeedRefrigeratedCurrent',true);
  const idle = pod('12',[seed,noHuman,chilled,flag('bHasRackCurrent',true),
    flag('bHasGrowingStarted',false),field('GrowTimer','FloatProperty',countdown)],power(true));
  const item = (suffix, cold=true, time=countdown) => cat(
    attached('PersistentLevel.BP_Module_Human_Pod_C12.StaticMesh'),
    actor('BP_Item_HumanSeed_C',suffix,[],0,actorData(flag('bInitialized',true),
      flag('bRefrigerated',cold),field('TimeLeft','FloatProperty',time))));
  const linked = withActors(item('9'),onRack,idle,rack,history()).humans;
  assert.equal(linked.partial,false);
  assert.deepEqual(linked.pods,[{...unlinked,status:'seed',powered:true,chilled:true,
    rack:true,rackPowered:false,paused:true,seedTimeLeft:12.5}]);
  assert.equal(withActors(rack,idle).humans.pods[0].rack,null);
  assert.equal(withActors(onRack,idle,actor(rackType,'_7Switch',[])).humans.pods[0].rack,null);
  // Exact copies of the same attachment are harmless. A third copy must
  // never restore a value after two different records disagreed.
  assert.deepEqual(withActors(item('9'),onRack,idle,rack,rack,item('9'),history()).humans,linked);
  const oppositeRack = actor(rackType,'_7',[power(true)],0,actorData(flag('bPaused',false)));
  for (const racks of [[rack,oppositeRack,rack],[oppositeRack,rack]]) {
    const conflict = withActors(onRack,idle,...racks,history()).humans;
    assert.equal(conflict.partial,true);
    assert.deepEqual(conflict.pods,[{...linked.pods[0],rack:null,rackPowered:null,paused:null,seedTimeLeft:null}]);
  }
  assert.equal(withActors(onRack,idle,actor('BP_Item_HumanSeed_C','9',[],0,
    actorData(flag('bInitialized',true),field('TimeLeft','FloatProperty',countdown)))).humans.pods[0].seedTimeLeft,null);
  assert.equal(withActors(idle,item('1'),item('2')).humans.pods[0].seedTimeLeft,null);
  const otherTime = Buffer.alloc(4);
  otherTime.writeFloatLE(23);
  for (const other of [item('1',true,otherTime),item('1',false),item('2')]) {
    const conflict = withActors(history(),idle,item('1'),other,item('1')).humans;
    assert.equal(conflict.partial,true);
    assert.equal(conflict.pods[0].seedTimeLeft,null);
    assert.equal(conflict.pods[0].chilled,null);
    assert.equal(conflict.pods[0].powered,true);
  }
  assert.equal(withActors(idle,item('1',false)).humans.pods[0].chilled,null);
  const invalidTime = Buffer.alloc(4);
  invalidTime.writeFloatLE(Infinity);
  assert.equal(withActors(idle,item('1',true,invalidTime)).humans.pods[0].seedTimeLeft,null);
  // Duplicate tags inside one record must not silently select the last value.
  const conflictingCold = withActors(history(),pod('12',[seed,noHuman,chilled,
    flag('bIsSeedRefrigeratedCurrent',false)],power(true))).humans;
  assert.equal(conflictingCold.partial,true);
  assert.equal(conflictingCold.pods[0].status,'seed');
  assert.equal(conflictingCold.pods[0].chilled,null);
  assert.equal(conflictingCold.pods[0].powered,true);
  const badPower = component(1,field('ModuleState','EnumProperty',str('EVoyageModuleState::On')),
    flag('bHasPower',false),flag('bHasPower',true));
  const conflictingPower = withActors(history(),pod('12',[seed,noHuman,chilled],badPower)).humans;
  assert.equal(conflictingPower.partial,true);
  assert.equal(conflictingPower.pods[0].powered,null);
  assert.equal(conflictingPower.pods[0].chilled,true);
  const conflictingPause = withActors(history(),onRack,idle,
    actor(rackType,'_7',[power(true)],0,actorData(flag('bPaused',true),flag('bPaused',false)))).humans;
  assert.equal(conflictingPause.partial,true);
  assert.equal(conflictingPause.pods[0].paused,null);
  assert.equal(conflictingPause.pods[0].rackPowered,true);
  const conflictingSeed = withActors(history(),idle,attached('PersistentLevel.BP_Module_Human_Pod_C12.StaticMesh'),
    actor('BP_Item_HumanSeed_C','9',[],0,actorData(flag('bInitialized',true),flag('bRefrigerated',false),
      flag('bRefrigerated',true),field('TimeLeft','FloatProperty',countdown)))).humans;
  assert.equal(conflictingSeed.partial,true);
  assert.equal(conflictingSeed.pods[0].chilled,null);
  assert.equal(conflictingSeed.pods[0].seedTimeLeft,null);
  const type = (name,n=0) => cat(str(name),int(n));
  const typedField = (key,types,data) => cat(str(key),...types,int(data.length),Buffer.from([0]),data);
  const set = (...assets) => typedField('Traits',[type('SetProperty',1),type('ObjectProperty')],
    cat(int(0),int(assets.length),...assets.map(str)));
  const job = 'DA_Profession_Teacher';
  const path = '/Game/Data/Assets/HumanGrow/Traits/Professions/Teacher/'+job+'.'+job;
  const worker = cat(set('/Game/Other/DA_Mutation_X.DA_Mutation_X',path),delivered);
  const seat = (number,id='internal-1',asset=job) => cat(int(number),field('HumanId','StrProperty',str(id)),
    typedField('Profession',[type('StructProperty',1),type('PrimaryAssetId',1),type('/Script/CoreUObject')],
      cat(field('PrimaryAssetName','NameProperty',str(asset)),none)),none);
  const committee = (...seats) => typedField('CommitteeData',[type('MapProperty',2),type('NameProperty'),
    type('StructProperty',1),type('VoyageCommitteeData',1),type('/Script/Voyage')],
    cat(int(0),int(1),str('HAB_CARE'),field('State','EnumProperty',str('EVoyageCommitteeState::Active')),
      typedField('Seats',[type('MapProperty',2),type('IntProperty'),type('StructProperty',1),
        type('VoyageCommitteeSeat',1),type('/Script/Voyage')],cat(int(0),int(seats.length),...seats)),none));
  const seated = withActors(history(worker),committee(seat(2))).humans;
  assert.equal(seated.partial,false);
  for(const [a,b] of [[0,2],[2,0],[2,2]]){
    const copies=withActors(history(worker),committee(seat(a)),committee(seat(b))).humans;
    assert.equal(copies.partial,a!==b);
    assert.deepEqual(copies.people[0].committee,a===b?seated.people[0].committee:null);
  }
  assert.equal(seated.people[0].profession,'Teacher');
  assert.deepEqual(seated.people[0].committee,{name:'HAB_CARE',seat:3,active:true});
  assert.doesNotMatch(JSON.stringify(seated),/internal|DA_Profession|Mutation|\/Game\//);
  for (const seats of [[],[seat(0,'another')],[seat(0),seat(1)],[seat(0),seat(0,'another')],
    [seat(0,'internal-1','DA_Profession_Room_Supervisor')]]) {
    assert.equal(withActors(history(worker),committee(...seats)).humans.people[0].committee,null);
  }
  const duplicateWorker = withActors(history(worker,worker),committee(seat(0))).humans;
  assert.equal(duplicateWorker.people[0].profession,null);
  assert.equal(duplicateWorker.people[0].committee,null);
  const colleague = cat(set(path),person('colleague','Delivered'));
  const mismatched = seat(1,'colleague','DA_Profession_Room_Supervisor');
  const repeatedJob = cat(int(1),field('HumanId','StrProperty',str('colleague')),
    typedField('Profession',[type('StructProperty',1),type('PrimaryAssetId',1),type('/Script/CoreUObject')],
      cat(field('PrimaryAssetName','NameProperty',str('DA_Profession_Room_Supervisor')),
        field('PrimaryAssetName','NameProperty',str(job)),none)),none);
  for (const rejected of [[mismatched],[repeatedJob],[mismatched,seat(0,'colleague')],
      [seat(0,'colleague'),seat(1,'colleague')],[seat(1,'colleague'),seat(1,'other')]]) {
    for (const seats of [[seat(2),...rejected],[...rejected,seat(2)]]) {
      const partial = withActors(history(worker,colleague),committee(...seats)).humans;
      assert.equal(partial.partial,true);
      assert.deepEqual(partial.people[0].committee,seated.people[0].committee);
      assert.equal(partial.people[1].committee,null);
      assert.doesNotMatch(JSON.stringify(partial),/colleague|internal|DA_Profession|\/Game\//);
    }
  }
  assert.equal(withActors(history(cat(set(path,path),delivered))).humans.people[0].profession,null);
  const food = '/Game/Data/Assets/HumanGrow/Food/DA_Food_Nutri-Core.DA_Food_Nutri-Core';
  const used = (...entries) => typedField('ConsumedItems',[type('MapProperty',2),type('ObjectProperty'),type('IntProperty')],
    cat(int(0),int(entries.length),...entries.map(([asset,n])=>cat(str(asset),int(n)))));
  const inputs = used([food,7]);
  const fed = pod('8',[...full,inputs]);
  assert.deepEqual(withActors(history(grown),fed).humans.people[0].consumed,[{name:'Nutri-Core',count:7}]);
  assert.equal(withActors(history(grown),fed,occupied).humans.people[0].consumed,null);
  assert.equal(withActors(history(grown),fed,pod('8',full)).humans.people[0].consumed,null);
  const ambiguousId = withActors(history(grown,person('another','Success')),
    pod('8',[...full,field('HumanId','StrProperty',str('another')),inputs])).humans;
  assert.equal(ambiguousId.partial,true);
  assert.equal(ambiguousId.pods[0].status,'grown');
  assert(ambiguousId.people.every(p=>p.pod === null && p.consumed === null));
  const ambiguousUse = withActors(history(grown),pod('8',[...full,inputs,used([food,9])])).humans;
  assert.equal(ambiguousUse.partial,true);
  assert.equal(ambiguousUse.people[0].pod,1);
  assert.equal(ambiguousUse.people[0].consumed,null);
  const unlisted = food.replaceAll('Nutri-Core','Unlisted');
  for (const asset of [unlisted,food.replace('HumanGrow','Untrusted'),food.replace('/Food/','/Memories/')]) {
    const mixed = withActors(history(grown),pod('8',[...full,used([asset,3],[food,7])])).humans;
    assert.equal(mixed.partial,true);
    assert.deepEqual(mixed.people[0].consumed,[{name:'Nutri-Core',count:7}]);
    assert.doesNotMatch(JSON.stringify(mixed),/Unlisted|Untrusted|\/Game\/|DA_/);
  }
  assert.equal(withActors(history(grown),pod('8',[...full,used([unlisted,0])])).humans.partial,false);
  const teddy = '/Game/Data/Assets/HumanGrow/Memories/Toys/DA_ItemLoot_Teddy_01.DA_ItemLoot_Teddy_01';
  const known = withActors(history(grown),
    pod('8',[...full,used([food.replaceAll('Nutri-Core','ImmuneBoost'),2],[teddy,1])])).humans;
  assert.equal(known.partial,false);
  assert.deepEqual(known.people[0].consumed,[{name:'Immune Boost',count:2},{name:'Teddy 01',count:1}]);

  // A genuine active rack has separate elapsed, predicted duration and
  // short cancel timers. Its target is provisional until a history row exists.
  const float = (key, n) => {
    const bytes = Buffer.alloc(4);
    bytes.writeFloatLE(n);
    return field(key,'FloatProperty',bytes);
  };
  const target = '/Game/Data/Assets/HumanGrow/Traits/Professions/Cultivators/' +
    'DA_Profession_Nutrient_Handler.DA_Profession_Nutrient_Handler';
  const art = '/Game/Data/Assets/HumanGrow/Memories/DA_Memory_Books_SunTzu.DA_Memory_Books_SunTzu';
  const genesis = '/Game/Data/Assets/HumanGrow/Food/DA_Food_Genesis_Prime.DA_Food_Genesis_Prime';
  const processing = (...entries) => typedField('ProcessingItemsCurrent',
    [type('MapProperty',2),type('StrProperty'),type('ObjectProperty')],
    cat(int(0),int(entries.length),...entries.map(([slot,asset])=>cat(str(slot),str(asset)))));
  const timers = (...entries) => typedField('HumanProgressTimerCurrent',
    [type('MapProperty',2),type('StrProperty'),type('DoubleProperty')],
    cat(int(0),int(entries.length),...entries.map(([slot,time])=>{
      const bytes = Buffer.alloc(8);
      bytes.writeDoubleLE(time);
      return cat(str(slot),bytes);
    })));
  const scores = (name,...values) => typedField(name,
    [type('MapProperty',2),type('ObjectProperty'),type('DoubleProperty')],
    cat(int(0),int(values.length),...values));
  const active = (...extra) => pod('12',[seed,noHuman,growing,chilled,...extra],power(true));
  const conflictingTimer = withActors(history(),pod('12',[noSeed,noHuman,flag('bHasGrowingStarted',false),
    float('GrowTimer',60),float('GrowTimer',0)])).humans;
  assert.equal(conflictingTimer.partial,true);
  assert.equal(conflictingTimer.pods[0].status,'unknown');
  const targetField = field('TargetProfession','ObjectProperty',str(target));
  const sample = [targetField,float('GrowTimer',60),float('TotalGrowTimer',64),
    float('GrowTimeSimulated',450),float('GrowSpeed',1),processing(['Food',genesis],['Item',art]),
    timers(['Item',28],['Food',7]),
    scores('HumanPropertiesCurrent',score('DA_Physical_Human_Property_Weight',25.6),score('DA_Human_Property_Logic',0)),
    scores('HumanPropertiesSimulated',score('DA_Physical_Human_Property_Weight',99)),
    scores('HumanPropertyMultipliersCurrent',score('DA_Human_Property_Logic',71))];
  const rising = withActors(history(),onRack,active(...sample),rack).humans;
  assert.equal(rising.partial,false);
  assert.equal(rising.pods[0].paused,true);
  assert.equal(rising.people.length,0);
  assert.deepEqual(rising.pods[0].growth,{elapsed:64,duration:450,speed:1,profession:'Nutrient Handler',
    processing:['The Art of War','Ultimate Genesis'],stats:{...h.people[0].stats,lifeExpectancy:null,
      patience:null,weight:25.6,logic:0}});
  assert.doesNotMatch(JSON.stringify(rising),/DA_|\/Game\/|Simulated|Multipliers|99|71/);
  const final = withActors(history(cat(set(target),grown)),pod('13',[...full,...sample])).humans;
  assert.equal(final.people[0].profession,'Nutrient Handler');
  assert.equal(final.people[0].stats.weight,null);
  assert.equal(final.pods[0].growth,undefined);
  assert.equal(withActors(history(),pod('13',[seed,noHuman,flag('bHasGrowingStarted',false),
    ...sample])).humans.pods[0].growth,undefined);
  assert.equal(h.pods[3].growth,undefined);
  const blankGrowth={elapsed:null,duration:null,speed:null,profession:null,stats:null,processing:[]};
  const simulated = field('TraitsSimulated','SetProperty',cat(int(0),int(1),str(path)));
  assert.deepEqual(withActors(history(),active(simulated,float('GrowTimer',60),
    scores('HumanPropertiesSimulated',score('DA_Human_Property_Logic',88)))).humans.pods[0].growth,blankGrowth);
  const crayon = '/Game/Data/Assets/HumanGrow/Memories/DA_Memory_Crayon.DA_Memory_Crayon';
  const currentItems = processing(['Food',food],['Item',crayon]);
  const readItems = (...fields) => withActors(history(),active(currentItems,...fields)).humans;
  for (const [itemTime,foodTime] of [[-32,8],[-115,5],[0,3]]) {
    const record = readItems(timers(['Item',itemTime],['Food',foodTime]));
    assert.equal(record.partial,false);
    assert.deepEqual(record.pods[0].growth.processing,['Nutri-Core']);
  }
  assert.deepEqual(readItems(timers(['Item',1])).pods[0].growth.processing,['Crayon']);
  assert.deepEqual(readItems(timers(['Food',-2])).pods[0].growth.processing,[]);
  assert.deepEqual(readItems().pods[0].growth.processing,[]);
  for (const invalid of [timers(['Food',NaN]),timers(['Item',Infinity]),
    timers(['Item',1],['Item',3]),field('HumanProgressTimerCurrent','MapProperty',int(4)),
    typedField('HumanProgressTimerCurrent',[type('MapProperty',2),type('StrProperty'),type('DoubleProperty')],
      cat(int(0),int(1),str('Item'),int(1)))]) {
    const record = readItems(invalid);
    assert.equal(record.partial,true);
    assert.deepEqual(record.pods[0].growth.processing,[]);
  }
  assert.deepEqual(readItems(timers(['Food',1]),timers(['Food',2])).pods[0].growth.processing,[]);
  const badGrowth = withActors(history(),active(float('TotalGrowTimer',-1),float('GrowTimeSimulated',NaN),
    float('GrowSpeed',Infinity),field('TargetProfession','NameProperty',str(target)),
    processing(['Item',art],['Item',art]),timers(['Item',2]),
    scores('HumanPropertiesCurrent',score('DA_Human_Property_Logic',8),score('DA_Human_Property_Logic',9)))).humans;
  assert.equal(badGrowth.partial,true);
  assert.deepEqual(badGrowth.pods[0].growth,blankGrowth);
  const collision = withActors(history(),active(...sample,targetField,float('TotalGrowTimer',2))).humans;
  assert.equal(collision.partial,true);
  assert.equal(collision.pods[0].growth.elapsed,null);
  assert.equal(collision.pods[0].growth.profession,null);
  const unknownInputs = withActors(history(),active(timers(['Food',2],['Item',3],['Other',1]),
    processing(['Food',art],['Item',food],['Other',genesis]),
    field('TargetProfession','ObjectProperty',str(target.replace('HumanGrow','Untrusted'))))).humans;
  assert.deepEqual(unknownInputs.pods[0].growth,blankGrowth);
  assert.equal(unknownInputs.partial,true);
  for (const entries of [[['Food',unlisted]],[],[['Food',art]]]) {
    const mixed = withActors(history(),active(timers(['Food',2],['Item',3]),
      processing(['Item',art],...entries))).humans;
    assert.equal(mixed.partial,true);
    assert.deepEqual(mixed.pods[0].growth.processing,['The Art of War']);
    assert.doesNotMatch(JSON.stringify(mixed),/Unlisted|\/Game\/|DA_/);
  }
  assert.equal(withActors(history(),active(timers(['Food',2]))).humans.partial,true);
  assert.equal(withActors(history(),active(timers(['Other',2]),processing(['Other',food]))).humans.partial,true);
  assert.equal(withActors(history(),active(timers(['Food',0]),processing(['Food',unlisted]))).humans.partial,false);
  const contradictory = withActors(history(),active(...sample),active(float('TotalGrowTimer',12))).humans;
  assert.equal(contradictory.pods[0].growth,undefined);
  assert.equal(contradictory.pods[0].status,'unknown');
  assert.equal(contradictory.partial,true);
  const overrun = withActors(history(),active(float('TotalGrowTimer',451),float('GrowTimeSimulated',450))).humans;
  assert.equal(overrun.pods[0].growth.elapsed,null);
  assert.equal(overrun.partial,true);
  console.log('Human history, pod states, privacy, duplicates and incomplete human records passed.');
}
const iron = 'DA_Material_Iron', wire = 'DA_Part_WireSpool';
const cargo = itemMap([[iron,10],[wire,3],[iron,7]]);
const literal = label => field('Name','TextProperty',cat(int(18),Buffer.from([255]),int(1),str(label)));
const translated = key => field('Name','TextProperty',cat(int(0),Buffer.from([11]),str('ST_Inventory'),str(key)));
const boxType = 'BP_Inventory_PlayerBox_Large_C';
const box = actor(boxType,'12345',[
  component(1,val('bRequirementsMet',int(0)),cargo),
  component(2,cargo,literal('Parts'))
]);
const bag = actor('BP_FirstPersonCharacter_New_C','98765',[
  component(1,cargo,translated('Equipment')),
  component(2,itemMap([[iron,4]]),translated('Backpack'))
]);
const invalid = actor(boxType,'23456',[component(1,itemMap([[wire,-5]]),literal('Damaged'))]);
const empty = actor('BP_Inventory_PlayerBox_C','6',[component(3,itemMap([]),translated('Container'))]);
const storage = withActors(box, box, invalid, empty, bag).inventory;
assert.equal(storage.boxes.length,2);
assert.deepEqual(storage.boxes[0],{
  id:boxType+'12345',name:'Parts',x:5.23,y:-0.42,z:6.3,
  aboard:null, usedSlots:3, maxSlots:null,
  items:[{id:iron,name:'Iron',count:17},{id:wire,name:'Wire Spool',count:3}]
});
assert.deepEqual(storage.backpack,[{id:iron,name:'Iron',count:4}]);
assert.deepEqual(storage.pack,{usedSlots:1,maxSlots:null,weight:null,maxWeight:null});
assert.deepEqual(storage.boxes[1].items,[]);
assert.equal(storage.boxes[1].usedSlots,0);
assert.equal(withActors(empty).inventory.backpack,null);
assert.equal(withActors(empty).inventory.pack,null);
assert.deepEqual(withActors(bag).inventory.boxes,[]);
assert.equal(withActors(invalid).inventory,null);
const stackedBag = actor('BP_FirstPersonCharacter_New_C','9',[
  component(1,itemMap([[iron,4,0],[wire,0,23],[iron,8,52]]),translated('Backpack'))
]);
const sparse = withActors(stackedBag).inventory;
assert.deepEqual(sparse.backpack,[{id:iron,name:'Iron',count:12}]);
assert.deepEqual(sparse.pack,{usedSlots:2,maxSlots:null,weight:null,maxWeight:null});
const badSlots = actor(boxType,'8',[component(1,itemMap([[iron,1,8],[wire,2,8]]),literal('Duplicate'))]);
assert.equal(withActors(badSlots).inventory,null);

// Real attachment paths have two length-prefixed strings and a counted
// subpath without a trailing NUL. Every box fixture shares the same position.
function attached(subpath, length = subpath?.length, transform = val('AttachTransform',Buffer.alloc(40))) {
  const payload = subpath ? cat(int(1),str('/Game/Maps/Sample'),str('Sample'),
    int(length),Buffer.from(subpath)) : int(0);
  return attachmentField(payload,transform);
}
function attachmentField(payload, transform = Buffer.alloc(0), type = 'SoftObjectProperty') {
  return cat(field('persistentId','UInt64Property',Buffer.alloc(8)),
    str('AttachParent'),str('OptionalProperty'),int(1),str(type),int(0),
    int(payload.length),Buffer.from([0]),payload,transform);
}
const barge = actor('BP_Boat_Barge_C','23',[]);
const onBoat = 'PersistentLevel.BP_Boat_Barge_C23.VehicleMesh';
const ashore = 'PersistentLevel.WorldStaticActor.Box';

// Synthetic, typed storage components. The built-in tanks are separate
// level-instance actors. Extras attach by exact VehicleMesh path.
{
  const typed = (key, bytes, ...types) => cat(str(key),
    ...types.map(([type, count = 0]) => cat(str(type),int(count))),
    int(bytes.length),Buffer.from([0]),bytes);
  const double = n => { const b = Buffer.alloc(8); b.writeDoubleLE(n); return b; };
  const reading = (n, unit='Diesel', type='DoubleProperty', count=1) => typed('Resources',
    cat(int(0),int(count),...Array.from({length:count},()=>cat(
      str('EModuleResourceType::'+unit),double(n)))),
    ['MapProperty',2],['EnumProperty',2],['EModuleResourceType',1],['/Script/Voyage'],
    ['ByteProperty'],[type]);
  const part = (slot, ...fields) => {
    const body = cat(Buffer.from([0]),...fields,none,Buffer.alloc(8));
    return cat(int(slot),typed('ByteData',cat(int(body.length),body),
      ['ArrayProperty',1],['ByteProperty']),none);
  };
  const components = (...parts) => typed('ComponentData',cat(int(0),int(parts.length),...parts),
    ['MapProperty',2],['UInt32Property'],['StructProperty',1],['PersistentWorldComponentData',1],
    ['/Script/Voyage']);
  const storage = (cls, suffix, fields, mount=attached(onBoat)) => cat(mount,
    field('ActorClass','ObjectProperty',str('/Game/Test.'+cls)),
    field('ActorName','NameProperty',str(cls+suffix)),fields,none);
  const builtIn = (kind, fields, owner='BP_Boat_Barge_C23', tag=kind) => {
    const type = kind==='Diesel' ? 'Petrol_Container_C_0' : 'Battery_C_1';
    return cat(attached(null), typed('Tags',cat(int(2),str('BoatMainContainer'),str('Boat_'+tag)),
      ['ArrayProperty',1],['NameProperty']),field('ActorClass','ObjectProperty',int(0)),
      field('ActorName','NameProperty',str(owner+'LevelInstanceBP_Module_'+type)),fields,none);
  };
  const extras = (...actors) => withActors(barge,...actors).reserves;
  const data = n => components(part(2,reading(n)));
  const charge = n => components(part(7,reading(n,'Electricity')));
  const main = builtIn('Diesel',data(1700)), electric = builtIn('Electric',charge(4800));
  const tank = 'BP_Module_Diesel_Container_C', large = 'BP_Module_Diesel_ExtraLarge_Container_C';
  const battery = 'BP_Module_Battery_C', small = 'BP_SUModule_Battery_C';
  const one = storage(tank,'_-2',data(1781.25)), two = storage(tank,'3',data(1911));
  const row = (kind,amount) => ({kind,amount});
  const sample = extras(main,electric,one,two,one,
    storage('BP_SUModule_Diesel_C','72',data(0)),
    storage('BP_Module_Diesel_Barrel_C','-12',data(32)),
    storage(large,'_7',data(8000)),
    storage(battery,'11',charge(1234)),storage(small,'32',charge(0)),
    storage('BP_Module_BatteryLarge_C','4',charge(29998.75)),
    storage('BP_Module_DieselGenerator_C','6',data(9999)));
  assert.deepEqual(sample,{main:{diesel:1700,battery:4800},partial:{},petrol:[],
    diesel:[row('container',1781.25),row('container',1911),row('portable',0),
      row('barrel',32),row('large',8000)],
    battery:[row('battery',1234),row('portable',0),row('large',29998.75)]});
  assert.doesNotMatch(JSON.stringify(sample),/BP_|ActorName|PersistentLevel|VehicleMesh/);
  assert.equal(withActors(one).reserves,null);
  assert.equal(withActors(barge.subarray(barge.indexOf(str('/Game/Test.Test.BP_Boat_Barge_C'))),one).reserves,null);
  assert.equal(withActors(barge,actor('BP_Boat_Barge_C','24',[]),one).reserves,null);
  const unknown = extras(storage('BP_Module_BatteryUltra_C','1',charge(500)),one);
  assert.deepEqual(unknown.partial,{battery:['unknown']});
  assert.deepEqual(unknown.battery,[]);
  const duplicateParent = cat(attached(ashore),attached(onBoat).subarray(attached(onBoat).indexOf(str('AttachParent'))));
  for (const mount of [attached(null),attached(ashore),attached(onBoat+'2'),
    attached(onBoat.replace('C23','C231')),attached(onBoat,5), Buffer.alloc(0),duplicateParent]) {
    assert.deepEqual(extras(storage(tank,'1',data(555),mount)).diesel,[]);
  }
  assert.deepEqual(withActors(actor('BP_Boat_Barge_C','-23',[]),
    storage(tank,'_5',data(0),attached(onBoat.replace('C23','C-23')))).reserves.diesel,
    [row('container',0)]);
  const dock = storage(tank,'-2',data(200),attached(ashore));
  for (const conflict of [[one,dock],[dock,one]]) {
    const r = extras(...conflict,one,two);
    assert.deepEqual(r.partial,{diesel:['container']});
    assert.deepEqual(r.diesel,[row('container',1911)]);
  }
  const conflict = extras(one,storage(tank,'-2',data(600)),one);
  assert.deepEqual(conflict.partial,{diesel:['container']});
  assert.deepEqual(conflict.diesel,[row('container',null)]);
  // In-game check: a mounted standard diesel tank at 0 L has a
  // fully typed Resources map with no removed keys and no entries.
  const emptyMap = reading(0,'Diesel','DoubleProperty',0);
  const removedMap = Buffer.from(emptyMap);
  removedMap.writeUInt32LE(1,removedMap.length-8);
  const trailingMap = reading(0);
  trailingMap.writeUInt32LE(0,emptyMap.length-4);
  const empty = components(part(3,emptyMap));
  const dry = storage(tank,'41',empty);
  const sampleDry = extras(builtIn('Diesel',data(2000)),dry,dry,storage(tank,'42',data(566.9878)));
  assert.deepEqual(sampleDry.diesel,[row('container',0),row('container',566.9878)]);
  assert.deepEqual(sampleDry.partial,{});
  assert.deepEqual(extras(dry,storage(tank,'41',data(1))).diesel,[row('container',null)]);
  assert.deepEqual(extras(storage(tank,'41',empty,attached(ashore))).diesel,[]);
  const dryMain = fields => extras(builtIn('Diesel',fields),builtIn('Electric',fields)).main;
  assert.deepEqual(dryMain(empty),{diesel:0,battery:0});
  const observed = [[large,'diesel'],['BP_Module_Diesel_Barrel_C','diesel'],
    ['BP_Module_Petrol_Barrel_C','petrol'],[battery,'battery'],[tank,'diesel']];
  for(const [cls,key] of observed){
    const unit=storage(cls,'41',empty);
    const result=extras(unit,unit);
    assert.deepEqual(result[key].map(x=>x.amount),[0]);
    assert.deepEqual(result.partial,{});
    assert.deepEqual(extras(storage(cls,'41',empty,attached(ashore)))[key],[]);
  }
  for(const [cls,key] of [['BP_SUModule_Diesel_C','diesel'],['BP_SUModule_Petrol_C','petrol'],
    ['BP_Module_Petrol_Container_C','petrol'],['BP_Module_Petrol_ExtraLarge_Container_C','petrol'],
    [small,'battery'],['BP_Module_BatteryLarge_C','battery']]){
    assert.equal(extras(storage(cls,'41',empty))[key][0].amount,null);
  }
  for(const invalid of [components(),components(part(3)),components(part(3,removedMap)),
    components(part(3,trailingMap)),components(part(3,emptyMap,emptyMap)),
    components(part(3,reading(0,'Diesel','IntProperty',0)))]){
    assert.deepEqual(dryMain(invalid),{diesel:null,battery:null});
    for(const [cls,key] of observed)assert.equal(extras(storage(cls,'41',invalid))[key][0].amount,null);
  }
  for (const bad of [data(NaN),data(-1),data(Infinity),data(Number.MAX_VALUE),charge(500),components(),
    components(part(3)),
    components(part(3,reading(0,'Diesel','IntProperty',0))),
    components(part(3,emptyMap,emptyMap)),
    components(part(3,emptyMap),part(4,reading(400))),
    components(part(3,removedMap)),
    components(part(3,trailingMap)),
    components(part(3,reading(100,'Diesel','DoubleProperty',2))),
    components(part(3,reading(200,'Diesel','IntProperty'))),
    components(part(3,reading(200),reading(400))),
    components(part(1,reading(200)),part(2,reading(200))),
    components(part(1,reading(200)),part(1)),
    components(part(1,field('Nested','StructProperty',reading(200)))),
    components(part(1,str('Resources'),int(999999))),
    field('ComponentData','MapProperty',int(0))]) {
    const result = extras(builtIn('Diesel',bad),electric,storage(tank,'9',bad),two);
    assert.deepEqual(result.main,{diesel:null,battery:4800});
    assert.deepEqual(result.diesel,[row('container',null),row('container',1911)]);
  }
  // The older gauge reader searches a window for Resources. Its reading
  // must never be added back to extras when the built-in has no own value.
  const missing = withActors(barge,builtIn('Diesel',components()),one);
  assert.equal(missing.reserves.main.diesel,null);
  assert.deepEqual(missing.reserves.diesel,[row('container',1781.25)]);
  assert.equal(extras(builtIn('Diesel',data(1500),'BP_Boat_Barge_C230')).main.diesel,null);
  assert.equal(extras(builtIn('Diesel',data(1500),undefined,'Electric')).main.diesel,null);
  assert.equal(extras(main,main).main.diesel,1700);
  assert.equal(extras(main,builtIn('Diesel',data(900))).main.diesel,null);
  assert.equal(extras(builtIn('Diesel',data(0))).main.diesel,0);
  // A module can be installed on a platform, or on a pallet mounted to
  // that platform. Only the exact chain back to the barge counts.
  const mesh='BP_DynamicMeshActor_C', pallet='BP_Donk_Pallet_New_C';
  const link=(type,suffix)=>attached('PersistentLevel.'+type+suffix+'.MeshComponent');
  const platform=storage(mesh,'-7',Buffer.alloc(0));
  for(const shore of [false,true]){
    const many=extras(...Array.from({length:33},(_,i)=>[
      storage(mesh,String(i),Buffer.alloc(0),shore&&i<32?attached(null):attached(onBoat)),
      storage('BP_SUModule_Diesel_C',String(i),data(10),link(mesh,String(i)))
    ]).flat());
    assert.equal(many.diesel.length,shore?1:33);
    assert.equal(many.diesel.reduce((sum,r)=>sum+r.amount,0),shore?10:330);
    assert.deepEqual(many.partial,{});
  }
  const rack=storage(pallet,'_2',Buffer.alloc(0),link(mesh,'-7'));
  const portable=storage('BP_SUModule_Diesel_C','48',data(200),link(pallet,'_2'));
  assert.deepEqual(extras(portable,rack,platform).diesel,[row('portable',200)]);
  const badName=storage(tank,'37',cat(field('ActorName','NameProperty',str(tank+'38')),
    data(400)),link(mesh,'-7'));
  const boatThenDock=cat(attached(onBoat),attached(ashore).subarray(attached(ashore).indexOf(str('AttachParent'))));
  for (const broken of [badName,storage(tank,'39',data(555),boatThenDock),
    storage(tank,'39',data(555),duplicateParent)]) {
    const r=extras(main,platform,broken);
    assert.deepEqual(r.diesel,[]);
    assert.deepEqual(r.partial,{diesel:['container']});
  }
  const recipe=field('Recipe','ObjectProperty',str('/Game/Test.'+tank));
  assert.deepEqual(extras(main,recipe).partial,{});
  const land=storage(mesh,'-7',Buffer.alloc(0),attached(ashore));
  for(const supports of [[land],[land,platform],[platform,land],[],
    [storage(mesh,'7',Buffer.alloc(0))],[storage(mesh,'-7',Buffer.alloc(0),link(pallet,'_2'))]]){
    assert.deepEqual(extras(portable,rack,...supports).diesel,[]);
  }
  const petrol=n=>components(part(2,reading(n,'Petrol')));
  const fuels=extras(main,storage('BP_SUModule_Petrol_C','42',petrol(134)),
    storage('BP_Module_Petrol_Barrel_C','-2',petrol(500)),
    storage('BP_Module_Petrol_Container_C','7',petrol(1530)),
    storage('BP_Module_Petrol_ExtraLarge_Container_C','8',petrol(9340)),
    storage('BP_Module_Petrol_Container_C','9',data(1000)),
    storage('BP_Module_PetrolGenerator_Portable_C','4',petrol(300)));
  assert.deepEqual(fuels.diesel,[]);
  assert.deepEqual(fuels.petrol,[row('portable',134),row('barrel',500),row('container',1530),
    row('large',9340),row('container',null)]);
  const many = Array.from({length:1024},(_,i)=>storage(small,''+i,charge(1)));
  assert.equal(extras(...many,one).battery.length,1024);
  assert.equal(extras(...many,storage(small,'1024',charge(1))),null);
  console.log('Saved reserves, exact attachments, duplicate tanks, partial readings and module limits passed.');
}

// Eleven standard/large boxes plus 25 small ones previously appeared as 11.
const smallType = 'BP_Inventory_PlayerBox_Small_C';
const smallBox = suffix => actor(smallType,suffix,[component(1,itemMap([[wire,2]]),translated('Container'))]);
// Some worlds assign a negative suffix to every player-built container.
// Preserve the sign and keep world loot and invalid identifiers excluded.
const signedBarge=actor('BP_Boat_Barge_C','-23',[]);
const signedShip=withActors(signedBarge,
  attached(onBoat.replace('C23','C-23')),actor(boxType,'-12345',[component(1,cargo,literal('Metal'))]),
  attached(ashore),box,
  attached(ashore),smallBox('_-42'),
  attached(ashore),actor('BP_Inventory_PlayerBox_C','-1',[component(1,itemMap([]),literal('Empty'))]),
  attached(ashore),actor('BP_Inventory_Container_Small_C','-1',[component(1,cargo,literal('Loot'))])).inventory;
assert.deepEqual(signedShip.boxes.map(b=>[b.id,b.aboard,b.usedSlots]),[
  [boxType+'-12345',true,3],[boxType+'12345',false,3],
  [smallType+'_-42',false,1],['BP_Inventory_PlayerBox_C-1',false,0]]);
for (const suffix of ['-','--1','-_1','_--1','1-2','+1','-1abc','-'+'8'.repeat(21)]) {
  assert.equal(withActors(smallBox(suffix)).inventory,null);
}
assert.equal(withActors(smallBox('_-'+'8'.repeat(20))).inventory.boxes.length,1);
const mixedShip = withActors(barge,
  ...Array.from({length:36},(_,i)=>[attached(onBoat),i<11?
    actor(i%2?boxType:'BP_Inventory_PlayerBox_C',String(100+i),[component(1,itemMap([]),translated('Container'))]):
    smallBox('_'+i)]).flat(),
  attached(ashore),smallBox('58'),attached(onBoat+'.Other'),smallBox('59'),
  attached(onBoat),actor('BP_Inventory_Container_Small_C','60',[component(1,cargo,literal('Loot'))])).inventory;
assert.equal(mixedShip.boxes.length,38);
assert.equal(mixedShip.boxes.filter(b=>b.aboard===true).length,36);
assert.equal(mixedShip.boxes.filter(b=>b.aboard===false).length,1);
assert.equal(mixedShip.boxes.filter(b=>b.aboard===null).length,1);
assert.equal(mixedShip.boxes.filter(b=>b.aboard&&b.items[0]?.count===2).length,25);
assert.equal(mixedShip.boxes[11].name,'Small box');
const classified = withActors(attached(onBoat),box,barge,attached(ashore),empty).inventory;
assert.deepEqual(classified.boxes.map(b=>b.aboard),[true,false]);
assert(!Object.hasOwn(classified.boxes[0],'shipLocal'));
assert.equal(withActors(attached(onBoat),empty).inventory.boxes[0].aboard,null);
assert.equal(withActors(barge,attached(onBoat),box,empty).inventory.boxes[1].aboard,null);
const looseRows = withActors(barge,attached(null),box,empty).inventory.boxes;
assert.deepEqual(looseRows[0],{...storage.boxes[0],loose:true});
assert.deepEqual(looseRows[1],storage.boxes[1]);
for (const header of [attached(onBoat,1),attached(onBoat.replace('23','234')),
  attached(onBoat+'.Other'),attached('PersistentLevel.CustomParent.Box'),
  attachmentField(int(0),undefined,'ObjectProperty'),attachmentField(Buffer.alloc(3)),
  attachmentField(int(1)),attachmentField(int(2)),attachmentField(Buffer.alloc(8)),
  cat(attached(null),none),cat(attached(null),field('persistentId','UInt64Property',Buffer.alloc(8)))]) {
  const inventory = withActors(barge,header,box).inventory;
  assert.deepEqual(inventory.boxes[0],storage.boxes[0]);
}

// The saved attachment translation is in centimetres along the ship axes.
// World positions in these fixtures are deliberately unrelated and identical.
function packedOffset(forward, starboard, up, present = 1, type = 'VoyagePackedTransform') {
  const packed = Buffer.alloc(36);
  packed.writeDoubleLE(forward, 0);
  packed.writeDoubleLE(starboard, 8);
  packed.writeDoubleLE(up, 16);
  const data = present ? cat(int(present),packed) : int(0);
  return cat(str('AttachTransform'), str('OptionalProperty'), int(1), str('StructProperty'),
    int(1), str(type), int(1), str('/Script/Voyage'), int(0), int(data.length), Buffer.from([0]), data);
}
const local = packedOffset(-225,-450,32.5);
const parentWithOffset = (path, offset) => attached(path, path.length, offset);
// Feed a decoded stack into the same storage and locator code as the viewer.
require('./deck.js');
require('./dashboard.js');
const stackedSave=withActors(barge,
  parentWithOffset('PersistentLevel.'+boxType+'_12345.Mesh',local),empty,
  attached(null),box);
const stackedInventory=Dashboard.merge(stackedSave.inventory,null,stackedSave.boat);
assert.equal(stackedInventory.boxes.length,2);
assert(stackedInventory.boxes.every(b=>b.aboard&&b.estimatedAboard));
assert.equal(Deck.model(stackedInventory.boxes[0].id,stackedInventory,stackedSave).target.forward,0);
assert.equal(stackedSave.inventory.boxes[0].aboard,null);
for (const type of ['BP_Inventory_PlayerBox_C',smallType,boxType]) {
  for (const suffix of ['76','_76','-76','_-76']) {
    const parent = 'PersistentLevel.' + type + suffix + '.Mesh_1';
    const [child,other] = withActors(barge,parentWithOffset(parent,local),box,empty).inventory.boxes;
    assert.deepEqual(child,{...storage.boxes[0],parentBox:type+suffix.replace('_','')});
    assert.deepEqual(other,storage.boxes[1]);
  }
}
for (const path of ['OtherLevel.'+boxType+'9.Mesh','PersistentLevel.BP_Inventory_PlayerBox_Other_C2.Box',
  'PersistentLevel.'+boxType+'9.Mesh.Other','PersistentLevel.'+boxType+'__9.Mesh',
  'PersistentLevel.'+boxType+'9','PersistentLevel.'+boxType+'9.Mesh\0',
  'PersistentLevel.'+boxType+'9'.repeat(21)+'.Mesh']) {
  const row = withActors(barge,parentWithOffset(path,local),box).inventory.boxes[0];
  assert.deepEqual(row,storage.boxes[0]);
}
const mounted = withActors(barge, parentWithOffset(onBoat,local), box,
  parentWithOffset(onBoat,packedOffset(1300,210,-300)), empty).inventory.boxes;
assert.deepEqual(mounted.map(b => b.shipLocal), [
  {forward:-2.25,starboard:-4.5,up:0.325}, {forward:13,starboard:2.1,up:-3}
]);
for (const offset of [Buffer.alloc(0), packedOffset(1,2,3,0), packedOffset(1,2,3,2),
  packedOffset(1,2,3,1,'OtherTransform'), packedOffset(NaN,0,0), packedOffset(0,Infinity,0),
  packedOffset(0,0,-1e9)]) {
  const row = withActors(barge,parentWithOffset(onBoat,offset),box).inventory.boxes[0];
  assert.equal(row.aboard,true);
  assert(!Object.hasOwn(row,'shipLocal'));
  assert.equal(row.usedSlots,3);
}
for (const path of [ashore,onBoat.replace('23','234'),'PersistentLevel.CustomParent.Box']) {
  const row = withActors(barge,parentWithOffset(path,local),box).inventory.boxes[0];
  assert(!Object.hasOwn(row,'shipLocal'));
}
assert(!Object.hasOwn(withActors(barge,parentWithOffset(onBoat,local),box,empty).inventory.boxes[1],'shipLocal'));
const distance = Buffer.alloc(4);
distance.writeFloatLE(132.25);
const odo = cat(Buffer.from([0]),field('DistanceTravelledInMeters','FloatProperty',distance),none);
for (const [bits,yaw] of [[0,0],[0x8000,0],[0xd996,-178.75],[0x56b7,107.4375],
  [0x5c38,-90],[0x7e00,null],[0x7c00,null],[0x7bff,null]]) {
  const boat = withActors(actor('BP_Boat_Barge_C','7',[],bits,
    field('ByteData','ArrayProperty',cat(int(odo.length),odo)))).boat;
  assert.equal(boat.yaw,yaw);
  assert.equal(boat.distanceM,132.25);
}
console.log('Storage, backpack, duplicate stacks, malformed cargo and packed boat angle fixtures passed.');
const bomb = Buffer.from(compressed);
bomb.writeUInt32LE(0xffffffff, 25);
bomb.writeUInt32LE(0xffffffff, 41);
const damaged = Buffer.from(compressed);
damaged[53] ^= 0xff;
const split = 49 + compressed.readUInt32LE(17);
for (const invalid of [Buffer.alloc(0), Buffer.alloc(18), framed.subarray(0,-1),
  compressed.subarray(0,-1), compressed.subarray(0, split), damaged, bomb]) {
  assert.throws(() => parseSave(invalid));
}
console.log('Parser fixtures passed, including damaged and partial saves.');

function slots(root, depth = 0) {
  const list = [];
  for (const entry of fs.readdirSync(root, {withFileTypes:true})) {
    const file = path.join(root, entry.name);
    if (entry.isDirectory() && depth === 0) list.push(...slots(file, depth + 1));
    if (entry.isFile() && /(?:^|_)(AutoSave_)?\d+\.sav$/i.test(entry.name)) list.push(file);
  }
  return list;
}

const root = process.argv[2] || process.env.WATCH_SAVES ||
  path.join(process.env.LOCALAPPDATA || '', 'Voyage', 'Saved', 'SaveGames');
const files = !fs.existsSync(root) ? [] : fs.statSync(root).isFile() ? [root] : slots(root);
if (!files.length) {
  console.log('No Voyage saves found for integration tests.');
  if (process.argv[2] || process.env.WATCH_SAVES) process.exitCode = 1;
}
async function testSlot(index, file) {
  const before = fs.statSync(file);
  const bytes = fs.readFileSync(file);
  const s = await parseSaveAsync(bytes);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert(s.player && Number.isFinite(s.player.x) && Number.isFinite(s.player.y));
  assert(s.boat === null || (Number.isFinite(s.boat.x) && Number.isFinite(s.boat.y)));
  if (s.boat) {
    assert(s.boat.yaw === null || (Number.isFinite(s.boat.yaw) && Math.abs(s.boat.yaw) <= 180));
    assert(s.boat.distanceM === null || (Number.isFinite(s.boat.distanceM) && s.boat.distanceM >= 0));
  }
  if (s.reserves) {
    const valid = n => n === null || (Number.isFinite(n) && n >= 0);
    assert.equal(typeof s.reserves.partial,'object');
    assert.doesNotMatch(JSON.stringify(s.reserves),/BP_|ActorName|PersistentLevel|VehicleMesh/);
    for (const key of ['diesel','battery','petrol']) {
      if (key !== 'petrol') assert(valid(s.reserves.main[key]));
      assert(s.reserves[key].length <= 1024);
      const tiers = key==='battery' ? ['portable','battery','large'] : ['portable','barrel','container','large'];
      for (const {kind,amount} of s.reserves[key]) assert(tiers.includes(kind) && valid(amount));
    }
  }
  if (s.inventory) {
    const {boxes, backpack, pack} = s.inventory;
    assert.equal(new Set(boxes.map(box => box.id)).size, boxes.length);
    if (backpack) {
      assert(Number.isSafeInteger(pack.usedSlots) && pack.usedSlots >= backpack.length);
      assert.equal(pack.maxSlots,null);
      assert.equal(pack.weight,null);
      assert.equal(pack.maxWeight,null);
    } else assert.equal(pack,null);
    for (const box of boxes) {
      assert(box.name && [box.x, box.y, box.z].every(Number.isFinite));
      assert([true,false,null].includes(box.aboard));
      assert(Number.isSafeInteger(box.usedSlots) && box.usedSlots >= box.items.length);
      assert.equal(box.maxSlots,null);
    }
    for (const stack of [backpack || [], ...boxes.map(box => box.items)]) {
      assert.equal(new Set(stack.map(t => t.id)).size, stack.length);
      for (const item of stack) assert(item.name && Number.isSafeInteger(item.count) && item.count > 0);
    }
  }
  for (const prop of ['level', 'security', 'playtime', 'battery', 'diesel', 'logs', 'build']) {
    assert(s[prop] === null || (Number.isFinite(s[prop]) && s[prop] >= 0), prop);
  }
  assert.equal(new Set(s.quests.map(q => q.id)).size, s.quests.length);
  for (const q of s.quests) {
    assert(/^DA_Quest_/.test(q.id) && q.status.length > 0);
    for (const t of q.tasks) assert(t.index >= 0 && t.index <= 255 && t.value >= 0);
  }
  for (const [x, y, fog] of s.cells) {
    assert(Number.isInteger(x) && Number.isInteger(y) && fog >= 0 && fog <= 255);
  }
  assert.equal(fs.statSync(file).mtimeMs, before.mtimeMs, 'Save changed during test');
  console.log('Save ' + (index+1), {
    build:s.build, level:s.level, quests:s.quests.length,
    inProgress:s.quests.filter(q => q.status === 'InProgress').length,
    cells:s.cells.length, boat:!!s.boat, tanks:s.diesel !== null && s.battery !== null,
    backpackSlots:s.inventory?.pack?.usedSlots, boxes:s.inventory?.boxes.length,
    aboard:s.inventory?.boxes.filter(box=>box.aboard===true).length,
    ashore:s.inventory?.boxes.filter(box=>box.aboard===false).length
  });
}

async function run() {
  const kraken = pack(framed, 2);
  assert.throws(() => parseSave(kraken), /Oodle/);
  assert.deepEqual(parseSave(kraken, data => data.subarray(2)), parseSave(raw));
  try {
    assert.deepEqual(await parseSaveAsync(kraken), parseSave(raw));
    console.log('Oodle decoder fixture passed.');
  } catch (e) {
    if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    console.log('No ooz-wasm installed. Skipped optional decoder fixture.');
  }
  for (const [index, file] of files.entries()) await testSlot(index, file);
}
run().catch(e => { console.error(e); process.exitCode = 1; });
