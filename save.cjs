'use strict';
// Read-only parser for Voyage's binary UE5 save archive. No file I/O here.
const {inflateSync} = require('node:zlib');
const MiB = 1024 * 1024;
const MAX_EXPANDED = 512 * MiB;
const CLASS = '/Script/Voyage.VoyageSaveGame\0';

function check(ok, reason = 'Incomplete or unsupported Voyage save') {
  if (!ok) throw new Error(reason);
}

// FArchiveSaveCompressedProxy. Each 49-byte header describes one zlib or Oodle
// stream and repeats its 64-bit compressed and expanded lengths.
function unpack(src, decodeOodle) {
  check(Buffer.isBuffer(src) && src.length >= 12 && src.length <= MAX_EXPANDED);
  if (src.readUInt32LE(0) !== 0x9e2a83c1) return src;
  check(src.length <= 128 * MiB, 'Compressed save exceeds 128 MiB');
  const chunks = [];
  let total = 0;
  for (let p = 0; p < src.length;) {
    check(p + 49 <= src.length && src.readUInt32LE(p) === 0x9e2a83c1);
    const n = Number(src.readBigUInt64LE(p + 17));
    const size = Number(src.readBigUInt64LE(p + 25));
    check(n > 0 && p + 49 + n <= src.length && size > 0 && size <= 4 * MiB);
    check(n === Number(src.readBigUInt64LE(p + 33)) &&
          size === Number(src.readBigUInt64LE(p + 41)));
    check(chunks.length < 8192 && total + size <= MAX_EXPANDED,
          'Expanded save exceeds parser limits');
    const codec = src[p + 16];
    check(codec === 2 || codec === 3, 'Unsupported Voyage compression');
    check(codec !== 2 || (size <= 262144 && n <= 262160 && decodeOodle),
          'This save requires the Oodle decoder. Use parseSaveAsync with ooz-wasm installed.');
    chunks.push({start: p + 49, n, size, codec});
    total += size;
    p += 49 + n;
  }
  // Single allocation for the whole archive. Catch a truncated final block
  // even if a file writer stopped exactly on a valid chunk boundary.
  const out = Buffer.allocUnsafe(total);
  let pos = 0;
  for (const {start, n, size, codec} of chunks) {
    const encoded = src.subarray(start, start + n);
    const block = codec === 2 ? decodeOodle(encoded, size)
                              : inflateSync(encoded, {maxOutputLength: size});
    check(block.length === size);
    out.set(block, pos);
    pos += size;
  }
  return out;
}

function nameTag(name) {
  const bytes = Buffer.from('    ' + name + '\0', 'ascii');
  bytes.writeUInt32LE(name.length + 1, 0);
  return bytes;
}

// FString asset names and field names are ASCII.
function word(b, p) {
  check(p + 4 <= b.length);
  const len = b.readUInt32LE(p);
  const next = p + 4 + len;
  check(len > 0 && len <= 512 && next <= b.length && b[next - 1] === 0);
  return {name: b.toString('latin1', p + 4, next - 1), next};
}

// UE5 stores a flattened type tree before each property's size and flags.
// Walking that tree lets us skip unknown fields and large actor payloads.
function tag(b, p) {
  const key = word(b, p);
  if (key.name === 'None') return key;
  p = key.next;
  const types = [];
  for (let pending = 1; pending > 0;) {
    const node = word(b, p);
    check(types.length < 32 && node.next + 4 <= b.length);
    types.push(node.name);
    pending += b.readUInt32LE(node.next) - 1;
    p = node.next + 4;
  }
  check(p + 5 <= b.length);
  const size = b.readUInt32LE(p), flags = b[p + 4];
  // Only the native struct and boolean value flags require no extra data.
  check((flags & ~0x18) === 0);
  p += 5;
  check(size <= b.length - p);
  return {name: key.name, types, data: b.subarray(p, p + size), next: p + size};
}

function field(b, name, kind, last = false) {
  if (!b) return null;
  const marker = nameTag(name);
  const p = last ? b.lastIndexOf(marker) : b.indexOf(marker);
  if (p < 0) return null;
  const t = tag(b, p);
  return t.types[0] === kind ? t.data : null;
}

function integer(b, name) {
  const data = field(b, name, 'IntProperty');
  return data?.length === 4 ? data.readInt32LE(0) : null;
}

function vector(b) {
  if (!b || b.length < 24) return null;
  const v = {x: b.readDoubleLE(0) / 10000, y: b.readDoubleLE(8) / 10000,
             z: b.readDoubleLE(16) / 100};
  return Object.values(v).every(n => Number.isFinite(n) && Math.abs(n) < 100000) ? v : null;
}

function countMap(data, limit, stride) {
  check(data.length >= 8 && data.readUInt32LE(0) === 0);
  const n = data.readUInt32LE(4);
  check(n <= limit && (!stride || data.length === 8 + stride * n));
  return n;
}

function readCells(data, wide) {
  if (wide) {
    // Recent builds store two signed 32-bit coordinates in one int64 key.
    const n = countMap(wide, 500000, 9);
    if (n) {
      const cells = [];
      for (let i = 0, p = 8; i < n; ++i, p += 9) {
        cells.push([wide.readInt32LE(p), wide.readInt32LE(p + 4), wide[p + 8]]);
      }
      return cells;
    }
  }
  if (!data) return [];
  const cells = [], n = countMap(data, 500000, 5);
  for (let i = 0, p = 8; i < n; ++i, p += 5) {
    const key = data.readInt32LE(p);
    // Signed 14-bit X in the low bits, signed Y in the high bits.
    cells.push([(key << 18) >> 18, key >> 14, data[p + 4]]);
  }
  return cells;
}

function readTasks(data) {
  if (!data) return [];
  const tasks = [], n = countMap(data, 256, 5);
  for (let i = 0, p = 8; i < n; ++i, p += 5) {
    tasks.push({index: data[p], value: data.readUInt32LE(p + 1)});
  }
  return tasks;
}

function readQuests(data) {
  if (!data) return [];
  const n = countMap(data, 2048), result = [];
  let p = 8;
  function record() {
    const fields = new Map();
    for (let i = 0; i < 128; i++) {
      const t = tag(data, p);
      p = t.next;
      if (t.name === 'None') return fields;
      fields.set(t.name, t.data);
    }
    throw new Error('Unsupported quest record');
  }
  for (let i = 0; i < n; ++i) {
    const key = record(), value = record();
    if (!key.has('PrimaryAssetName') || !value.has('Status')) continue;
    const id = word(key.get('PrimaryAssetName'), 0).name;
    const status = word(value.get('Status'), 0).name.split('::').pop();
    if (/^DA_Quest_\w{1,200}$/.test(id) && /^\w{1,60}$/.test(status)) {
      result.push({id, status, tasks: readTasks(value.get('TaskProgress'))});
    }
  }
  return result;
}

// Read one UE property list up to its own terminator. Nested component maps
// must be traversed by size, since multiple components can mirror the same items.
function properties(b, p) {
  const fields = Object.create(null);
  for (let n = 0; n < 256; n++) {
    const t = tag(b, p);
    if (t.name === 'None') return {fields, next:t.next};
    fields[t.name] = t.data;
    p = t.next;
  }
  throw new Error('Oversized Voyage property list');
}

// FPackedTransform stores three 64-bit positions followed by pitch, yaw and
// roll as IEEE binary16 values in degrees. A bad angle should not hide the boat.
function packedYaw(transform) {
  const bits = transform[26] | (transform[27] << 8);
  const exponent = (bits >> 10) & 31, fraction = bits & 1023;
  if (exponent === 31) return null;
  const value = (bits & 32768 ? -1 : 1) *
    (exponent ? (1024 + fraction) * 2 ** (exponent - 25) : fraction * 2 ** -24);
  return Math.abs(value) <= 360 ? (value > 180 ? value - 360 : value < -180 ? value + 360 : value) || 0 : null;
}

const boatClass = '.BP_Boat_Barge_C\0';
function readBoat(b, i) {
  if (i < 0) return null;
  const actor = b.subarray(i, i + 4096);
  const transform = field(actor, 'Transform', 'StructProperty');
  const boat = transform?.length === 36 ? vector(transform) : null;
  if (!boat) return null;
  boat.yaw = packedYaw(transform);
  boat.distanceM = null;
  try {
    const bytes = properties(b, i + boatClass.length).fields.ByteData;
    if (bytes && bytes.readUInt32LE(0) === bytes.length - 4) {
      const value = field(bytes, 'DistanceTravelledInMeters', 'FloatProperty');
      if (value?.length === 4) {
        const distance = new DataView(value.buffer, value.byteOffset, 4).getFloat32(0, true);
        if (Number.isFinite(distance) && distance >= 0) boat.distanceM = distance;
      }
    }
  } catch { /* Older saves may omit the odometer. */ }
  return boat;
}

function itemName(id) {
  return id.replace(/^DA_(?:(?:Material|Part|ItemLoot|Item|Consumable)_)?/, '')
    .replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').trim() || id;
}

function inventoryItems(data) {
  const n = countMap(data, 16384), totals = new Map(), slots = new Set();
  let p = 8, usedSlots = 0;
  for (let i = 0; i < n; ++i) {
    const slot = data.readInt32LE(p);
    check(slot >= 0 && !slots.has(slot));
    slots.add(slot);
    const row = properties(data, p + 4);
    p = row.next;
    const id = word(row.fields.AssetName, 0).name;
    const quantity = properties(row.fields.Data, 0).fields.ItemCount;
    check(/^DA_[\w-]{1,200}$/.test(id) && quantity?.length === 4);
    const count = quantity.readInt32LE(0);
    check(count >= 0);
    if (count) {
      usedSlots++;
      totals.set(id, (totals.get(id) || 0) + count);
    }
  }
  check(p === data.length);
  // Keys can be sparse and an item type may occupy several stacks. The
  // highest key and list length reveal neither maximum slots nor weight.
  return {usedSlots, items:Array.from(totals, ([id, count]) => ({id, name:itemName(id), count}))};
}

// Only decode the short, literal local label of an explicitly identified box.
// FText history -1, has-string flag, then an ANSI or UTF-16LE FString.
function boxLabel(text) {
  if (!text || text.length < 14 || text[4] !== 255 || text.readUInt32LE(5) !== 1) return '';
  const n = text.readInt32LE(9);
  if (!n || Math.abs(n) > 128 || 13 + (n < 0 ? -2 * n : n) !== text.length) return '';
  let label = '';
  if (n > 0) label = text.toString('latin1', 13, 12 + n);
  else for (let p = 13; p < text.length - 2; p += 2) {
    label += String.fromCharCode(text[p] | (text[p + 1] << 8));
  }
  return label.replace(/[\x00-\x1f\x7f-\x9f<>\u202a-\u202e\u2066-\u2069]/g, '').trim();
}

function inventoryComponent(data, player) {
  const n = countMap(data, 4096);
  let p = 8;
  for (let i = 0; i < n; ++i) {
    const row = properties(data, p + 4);
    p = row.next;
    const bytes = row.fields.ByteData;
    if (!bytes || bytes.length < 10 || bytes.readUInt32LE(0) !== bytes.length - 4) continue;
    // An inventory starts with Items. A module may have a second, identical
    // Items map after its power settings. Ignore that map and nested cargo.
    if (bytes.readUInt32LE(5) !== 6 || bytes.toString('latin1', 9, 15) !== 'Items\0') continue;
    const inv = properties(bytes, 5).fields;
    if (!inv.Items || !inv.Name) continue;
    if (player && !(inv.Name.includes('ST_Inventory') && inv.Name.includes(nameTag('Backpack')))) continue;
    return {label:player ? '' : boxLabel(inv.Name), ...inventoryItems(inv.Items)};
  }
  return null;
}

function bargeName(b, boatAt) {
  if (boatAt < 0) return null;
  try {
    const actor = tag(b, boatAt + boatClass.length);
    if (actor.name !== 'ActorName' || actor.types[0] !== 'NameProperty') return null;
    const id = word(actor.data, 0).name;
    return /^BP_Boat_Barge_C_?-?\d{1,20}$/.test(id) ? id : null;
  } catch { return null; }
}

// The optional packed transform is relative to the attachment mesh. Its
// translation stays fixed as the boat turns, pitches and rolls. All three
// coordinates here use metres, unlike the grid positions used on the chart.
function attachmentOffset(t) {
  if (!t || t.types.length !== 4 || t.types[0] !== 'OptionalProperty' ||
      t.types[1] !== 'StructProperty' || t.types[2] !== 'VoyagePackedTransform' ||
      t.types[3] !== '/Script/Voyage' || t.data.length !== 40 ||
      t.data.readUInt32LE(0) !== 1) return null;
  const forward = t.data.readDoubleLE(4) / 100;
  const starboard = t.data.readDoubleLE(12) / 100;
  const up = t.data.readDoubleLE(20) / 100;
  if (![forward, starboard, up].every(n => Number.isFinite(n) && Math.abs(n) < 100)) return null;
  return {forward, starboard, up};
}

// AttachParent is an optional soft object path preceding ActorClass. Walk
// the tags up to that exact class boundary so another actor cannot supply
// the attachment. Only an explicit empty optional identifies a loose box.
function boxAttachment(b, classEnd, boatName) {
  const header = b.subarray(Math.max(0, classEnd - 16384), classEnd);
  const start = header.lastIndexOf(nameTag('AttachParent'));
  if (start < 0) return null;
  try {
    const parent = tag(header, start), data = parent.data;
    if (parent.types.length !== 2 || parent.types[0] !== 'OptionalProperty' ||
        parent.types[1] !== 'SoftObjectProperty' || data.length < 4) return null;
    const present = data.readUInt32LE(0);
    if (present !== 1 && !(present === 0 && data.length === 4)) return null;
    let p = parent.next, transform = null;
    for (let i = 0; i < 32 && p < header.length; i++) {
      const t = tag(header, p);
      if (t.name === 'None' || t.name === 'persistentId') return null;
      if (t.name === 'AttachTransform') transform = t;
      if (t.name === 'ActorClass') {
        if (t.next !== header.length || t.types[0] !== 'ObjectProperty') return null;
        if (present === 0) return {aboard:null, loose:true};
        const asset = word(data, word(data, 4).next);
        const size = data.readUInt32LE(asset.next), offset = asset.next + 4;
        if (size > 512 || offset + size !== data.length) return null;
        const path = data.toString('latin1', offset);
        if (boatName && path === 'PersistentLevel.' + boatName + '.VehicleMesh') {
          const shipLocal = attachmentOffset(transform);
          return shipLocal ? {aboard:true, shipLocal} : {aboard:true};
        }
        // A stacked box's transform is relative to its parent box, not the barge.
        const stack = /^PersistentLevel\.(BP_Inventory_PlayerBox(?:_Large|_Small)?_C)_?(-?\d{1,20})\.[A-Za-z_]\w{0,127}$/.exec(path);
        if (stack) return {aboard:null, parentBox:stack[1] + stack[2]};
        return path === 'PersistentLevel.WorldStaticActor.Box' ? {aboard:false} : null;
      }
      p = t.next;
    }
  } catch { /* Unreadable attachments must not hide valid inventory. */ }
  return null;
}

function readInventory(b, boatName) {
  const boxes = new Map();
  let backpack = null, pack = null;
  // Match the final part of the class path, then verify the actor's own
  // identity. References to boxes in fabrication queues are not inventories.
  for (const player of [true, false]) {
    const marker = player ? '.BP_FirstPersonCharacter_New_C' : '.BP_Inventory_PlayerBox';
    let p = 0;
    for (let i = 0; i < 8192; ++i) {
      const at = b.indexOf(marker, p);
      if (at < 0) break;
      p = at + marker.length;
      if (!player) {
        const suffix = b.toString('latin1', p, p + 8);
        if (suffix === '_Large_C' || suffix === '_Small_C') p += 8;
        else if (b.toString('latin1', p, p + 2) === '_C') p += 2;
        else continue;
      }
      if (b[p] !== 0) continue;
      try {
        const classEnd = p + 1;
        const actor = properties(b, classEnd);
        const id = word(actor.fields.ActorName, 0).name;
        const cls = b.toString('latin1', at + 1, p);
        // The separator is optional. A minus sign belongs to the actor ID.
        if (!id.startsWith(cls) || !/^_?-?\d{1,20}$/.test(id.slice(cls.length))) continue;
        p = actor.next;
        const inv = inventoryComponent(actor.fields.ComponentData, player);
        if (!inv) continue;
        if (player) {
          backpack = inv.items;
          pack = {usedSlots:inv.usedSlots, maxSlots:null, weight:null, maxWeight:null};
          break;
        }
        const position = vector(actor.fields.Transform);
        if (!position) continue;
        const fallback = cls.includes('_Large') ? 'Large box' : cls.includes('_Small') ? 'Small box' : 'Storage box';
        const attachment = boxAttachment(b, classEnd, boatName) || {aboard:null};
        boxes.set(id, {id, name:inv.label || fallback, ...position, items:inv.items,
          ...attachment, usedSlots:inv.usedSlots, maxSlots:null});
      } catch { /* A new component format must not block the rest of the save. */ }
    }
  }
  if (backpack === null && !boxes.size) return null;
  const labels = new Map();
  for (const box of boxes.values()) labels.set(box.name, (labels.get(box.name) || 0) + 1);
  for (const box of boxes.values()) {
    if (labels.get(box.name) > 1) {
      const [,sign,digits] = /_C_?(-?)(\d{1,20})$/.exec(box.id);
      box.name += ' #' + sign + digits.slice(-5);
    }
  }
  return {boxes:[...boxes.values()], backpack, pack};
}

function readTanks(b) {
  const tanks = {battery: null, diesel: null};
  const key = nameTag('BoatMainContainer');
  let p = 0;
  for (let i = 0; i < 32; i++) {
    const index = b.indexOf(key, p);
    if (index < 0) break;
    p = index + key.length;
    const actor = b.subarray(p, p + 16384);
    const kind = actor.subarray(0, 256);
    const resources = field(actor, 'Resources', 'MapProperty');
    if (!resources) continue;
    for (const [label, id, unit] of [
      ['battery', 'Boat_Electric', 'Electricity'], ['diesel', 'Boat_Diesel', 'Diesel']
    ]) {
      if (!kind.includes(nameTag(id))) continue;
      const k = nameTag('EModuleResourceType::' + unit);
      const addr = resources.indexOf(k);
      if (addr < 0 || addr + k.length + 8 > resources.length) continue;
      const amount = resources.readDoubleLE(addr + k.length);
      if (Number.isFinite(amount) && amount >= 0) tanks[label] = amount;
    }
    if (tanks.battery !== null && tanks.diesel !== null) break;
  }
  return tanks;
}

function readStats(data) {
  const names = {
    launches:'ROCKET_LAUNCHES', delivered:'HUMANS_DELIVERED', grown:'HUMANS_GROWN',
    locations:'PLAYER_DISCOVERY_LOCATION', items:'PLAYER_DISCOVERY_ITEM',
    crafted:'PLAYER_ITEMS_CRAFTED', recycled:'PLAYER_ITEMS_RECYCLED',
    dismantled:'PLAYER_ITEMS_DISMANTLED', repaired:'PLAYER_ITEMS_REPAIRED',
    deaths:'PLAYER_DEATHS', memories:'MEMORY_ITEMS', artifacts:'ARTIFACT_ITEMS'
  };
  const stats = {};
  for (const [label, id] of Object.entries(names)) {
    const marker = nameTag('STAT_NUM_' + id);
    const i = data?.indexOf(marker) ?? -1;
    stats[label] = i >= 0 && i + marker.length + 4 <= data.length ?
      data.readInt32LE(i + marker.length) : null;
  }
  return stats;
}

function readDiscoveries(data) {
  const list = {locations: [], memories: [], paints: []};
  if (!data) return list;
  check(data.length <= 16 * MiB);
  const names = {Location: 'locations', Memory: 'memories', Paint: 'paints'};
  const seen = new Set();
  const ids = data.toString('latin1').matchAll(/(DA_(Location|Memory|Paint)_\w{1,150})\0/g);
  for (const [, id, type] of ids) {
    if (!seen.has(id)) list[names[type]].push(id);
    seen.add(id);
    check(seen.size <= 10000);
  }
  return list;
}

function parseSave(buffer, decodeOodle) {
  const b = unpack(buffer, decodeOodle);
  const offset = b.toString('ascii', 0, 4) === 'GVAS' ? 0 : 4;
  check(b.length > 16 && b.toString('ascii', offset, offset + 4) === 'GVAS' &&
    (!offset || b.readUInt32LE(0) === b.length - 4));
  check(b.subarray(0, MiB).includes(CLASS) && b.subarray(-32).includes(nameTag('None')));
  const header = b.subarray(0, 32 * MiB);
  const pd = field(header, 'PlayerData', 'StructProperty');
  const player = vector(field(pd, 'LastLocation', 'StructProperty'));
  check(player, 'No saved player position in this Voyage file');
  const rot = field(pd, 'ControllerRotation', 'StructProperty');
  const yaw = rot?.length === 24 ? rot.readDoubleLE(8) : null;
  player.yaw = Number.isFinite(yaw) ? yaw : null;
  const state = field(header, 'QuestState', 'MapProperty');
  const tail = b.subarray(Math.max(0, b.length - 16 * MiB));
  const hud = field(tail, 'PersistentHUDData', 'MapProperty', true);
  // Numbered entries in the persistent HUD log, excluding test assets.
  const logs = hud ? new Set(hud.toString('latin1').match(/DA_Log_\d+(?=\0)/g)).size : null;
  const boatAt = b.lastIndexOf(boatClass);
  return {
    player, boat: readBoat(b, boatAt), inventory: readInventory(b, bargeName(b, boatAt)),
    level: integer(pd, 'Level'), security: integer(pd, 'SecurityLevel'),
    playtime: integer(tail, 'PlaytimeTime'), ...readTanks(b), logs,
    quests: readQuests(state), cells: readCells(field(b, 'VisitedCells', 'MapProperty', true),
      field(b, 'VisitedCellMap', 'MapProperty', true)),
    build: integer(tail, 'GameBuildLastUpdate'),
    stats: readStats(field(tail, 'Stats', 'MapProperty', true)),
    discovered: readDiscoveries(field(tail, 'Discovered', 'MapProperty', true))
  };
}

// Oodle saves use a local WebAssembly decoder. The module initializes
// asynchronously, then decompresses each independent 128 KiB chunk.
async function parseSaveAsync(buffer) {
  if (buffer?.[16] !== 2 || buffer.readUInt32LE(0) !== 0x9e2a83c1) return parseSave(buffer);
  const decoder = await import('ooz-wasm');
  return parseSave(buffer, decoder.decompressUnsafe || decoder.decompress);
}

module.exports = {parseSave, parseSaveAsync};
