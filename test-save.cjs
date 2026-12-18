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
function fixture() {
  const vec = Buffer.alloc(24);
  vec.writeDoubleLE(-21250, 0);
  vec.writeDoubleLE(-10190000, 8);
  vec.writeDoubleLE(-5400, 16);
  const player = field('PlayerData', 'StructProperty',
    cat(field('LastLocation', 'StructProperty', vec), field('Level', 'IntProperty', int(7)), none));
  const quest = field('QuestState', 'MapProperty', cat(
    int(0), int(1), field('PrimaryAssetName', 'NameProperty', str('DA_Quest_Test')), none,
    field('Status', 'EnumProperty', str('FVoyageQuestStatus::InProgress')),
    field('TaskProgress', 'MapProperty', cat(int(0), int(1), Buffer.from([2]), int(5))), none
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
assert.match(mixedShip.boxes[11].name,/^Small box #/);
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
