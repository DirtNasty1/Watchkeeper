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
  return {name: key.name, types, flags, data: b.subarray(p, p + size), next: p + size};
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
  // TaskProgress is a map. Keep each counter with its index, as in live quests.
  return tasks.sort((a,b) => a.index - b.index);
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
    // Build 581999 used lowercase status. Skip conflicting spellings rather
    // than marking an ambiguous quest active or complete.
    const current = value.get('Status'), legacy = value.get('status');
    if (!key.has('PrimaryAssetName') || (!current && !legacy)) continue;
    if (current && legacy && (current.length !== legacy.length ||
        !current.every((byte, index) => byte === legacy[index]))) continue;
    const id = word(key.get('PrimaryAssetName'), 0).name;
    const status = word(current ?? legacy, 0).name.split('::').pop();
    if (/^DA_Quest_\w{1,200}$/.test(id) && /^\w{1,60}$/.test(status)) {
      result.push({id, status, tasks: readTasks(value.get('TaskProgress'))});
    }
  }
  return result;
}

// Read one UE property list up to its own terminator. Nested component maps
// must be traversed by size, since multiple components can mirror the same items.
function properties(b, p, typed = false, duplicates) {
  const fields = Object.create(null);
  for (let n = 0; n < 256; n++) {
    const t = tag(b, p);
    if (t.name === 'None') return {fields, next:t.next};
    if (duplicates && Object.hasOwn(fields, t.name)) duplicates.add(t.name);
    fields[t.name] = typed ? t : t.data;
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
    let resources;
    try { resources = field(actor, 'Resources', 'MapProperty'); }
    catch { continue; }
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

// A tank's recorded amount is not its rated capacity. The save records
// module types, but no verified maxima or connection to the active grid.
const reserveTypes = new Map([
  ['BP_SUModule_Diesel_C', ['diesel', 'portable']],
  ['BP_Module_Diesel_Barrel_C', ['diesel', 'barrel']],
  ['BP_Module_Diesel_Container_C', ['diesel', 'container']],
  ['BP_Module_Diesel_ExtraLarge_Container_C', ['diesel', 'large']],
  ['BP_SUModule_Petrol_C', ['petrol', 'portable']],
  ['BP_Module_Petrol_Barrel_C', ['petrol', 'barrel']],
  ['BP_Module_Petrol_Container_C', ['petrol', 'container']],
  ['BP_Module_Petrol_ExtraLarge_Container_C', ['petrol', 'large']],
  ['BP_SUModule_Battery_C', ['battery', 'portable']],
  ['BP_Module_Battery_C', ['battery', 'battery']],
  ['BP_Module_BatteryLarge_C', ['battery', 'large']]
]);

// Include the header so conflicting attachment or identity tags cannot
// silently move a module from another boat or a dock into these totals.
function reserveActor(b, at) {
  const offset = Math.max(0, at - 16384);
  const start = b.subarray(offset, at).lastIndexOf(nameTag('persistentId'));
  check(start >= 0);
  const duplicates = new Set();
  const {fields:f} = properties(b, offset + start, true, duplicates);
  check(!duplicates.size && f.ActorName?.types[0] === 'NameProperty' &&
    f.ActorClass?.types[0] === 'ObjectProperty');
  const id = word(f.ActorName.data, 0);
  check(id.next === f.ActorName.data.length);
  return {id:id.name, fields:f};
}

// Empty standard diesel storage was confirmed in-game. Limit the same
// encoding to resource and size pairs observed in the save audit.
const emptyReserveKinds = {
  diesel: new Set(['main','barrel','container','large']),
  petrol: new Set(['barrel']),
  battery: new Set(['main','battery'])
};

// Only a single top-level Resources map in this actor's own components
// can establish its reading. Missing or malformed maps stay unknown.
function reserveAmount(component, resource, kind) {
  try {
    check(component.types.join('|') ===
      'MapProperty|UInt32Property|StructProperty|PersistentWorldComponentData|/Script/Voyage');
    const data = component.data, count = countMap(data, 256), slots = new Set();
    let p = 8, map = null;
    for (let i = 0; i < count; ++i) {
      const slot = data.readUInt32LE(p);
      check(!slots.has(slot));
      slots.add(slot);
      const duplicates = new Set();
      const row = properties(data, p + 4, true, duplicates);
      p = row.next;
      const bytes = row.fields.ByteData;
      check(!duplicates.size && bytes?.types.join('/') === 'ArrayProperty/ByteProperty' &&
        bytes.data.readUInt32LE(0) === bytes.data.length - 4);
      const module = properties(bytes.data, 5, true, duplicates);
      check(!duplicates.has('Resources'));
      if (!module.fields.Resources) continue;
      check(!map && module.fields.Resources.types.join('|') ===
        'MapProperty|EnumProperty|EModuleResourceType|/Script/Voyage|ByteProperty|DoubleProperty');
      map = module.fields.Resources.data;
    }
    check(p === data.length && map);
    // A valid empty map contains only the two zero counts.
    if (countMap(map, 1) === 0) {
      return map.length === 8 && emptyReserveKinds[resource]?.has(kind) ? 0 : null;
    }
    const key = word(map, 8);
    const expected = {diesel:'Diesel',petrol:'Petrol',battery:'Electricity'}[resource];
    check(key.name === 'EModuleResourceType::' + expected && key.next + 8 === map.length);
    const amount = map.readDoubleLE(key.next);
    return amount >= 0 && amount < 1e9 ? amount || 0 : null;
  } catch { return null; }
}

// The barge's built-ins are level instances, not attached extras. The
// diesel tank uses the Petrol_Container class, so require its tags AND
// resource enum. Never add a loose reading from the legacy gauge scan.
function reserveMain(b, boatName) {
  const main = {diesel:null, battery:null}, seen = new Set();
  const marker = nameTag('BoatMainContainer');
  for (let i = 0, p = 0; ; ++i) {
    const at = b.indexOf(marker, p);
    if (at < 0) break;
    if (i >= 32) return {diesel:null, battery:null};
    p = at + marker.length;
    let resource;
    try {
      const {id, fields:f} = reserveActor(b, at);
      const prefix = boatName + 'LevelInstanceBP_Module_';
      resource = id === prefix + 'Petrol_Container_C_0' ? 'diesel' :
        id === prefix + 'Battery_C_1' ? 'battery' : null;
      if (!resource) continue;
      check(f.ActorClass.data.length === 4 && f.ActorClass.data.readUInt32LE(0) === 0);
      check(f.Tags?.types.join('/') === 'ArrayProperty/NameProperty');
      const tags = f.Tags.data, n = tags.readUInt32LE(0), names = new Set();
      check(n <= 128 && tags.byteOffset <= b.byteOffset + at && f.Tags.next >= p);
      let q = 4;
      for (let j = 0; j < n; ++j) {
        const tag = word(tags, q);
        names.add(tag.name);
        q = tag.next;
      }
      check(q === tags.length && names.size === n && names.has('BoatMainContainer') &&
        names.has('Boat_Diesel') === (resource === 'diesel') &&
        names.has('Boat_Electric') === (resource === 'battery'));
      const value = reserveAmount(f.ComponentData, resource, 'main');
      main[resource] = seen.has(resource) && main[resource] !== value ? null : value;
      seen.add(resource);
    } catch {
      if (resource) { main[resource] = null; seen.add(resource); }
    }
  }
  return main;
}

// A portable module may be mounted on a platform or pallet. Resolve only
// referenced supports. A typical world has over 16,000 unrelated meshes.
function reserveMounts(b, boatName) {
  const cache = new Map(), target = 'PersistentLevel.' + boatName + '.VehicleMesh';
  function path(t) {
    check(t?.types.join('/') === 'OptionalProperty/SoftObjectProperty');
    const d = t.data, present = d.readUInt32LE(0);
    if (present === 0 && d.length === 4) return '';
    check(present === 1);
    const asset = word(d, word(d, 4).next);
    const n = d.readUInt32LE(asset.next), start = asset.next + 4;
    check(n <= 512 && start + n === d.length);
    return d.toString('latin1', start);
  }
  // Index candidate names once per support class. Only parse the records
  // actually referenced by modules, even in worlds with many shore meshes.
  const indexes = new Map();
  function support(id, cls) {
    if (cache.has(id)) return cache.get(id);
    cache.set(id, null);
    if (!indexes.has(cls)) {
      const index = new Map();
      indexes.set(cls, null); // Never repeat a failed full scan.
      for (let p = 0; ; ) {
        const pos = b.indexOf(cls, p);
        if (pos < 0) break;
        p = pos + cls.length;
        if (pos < 4) continue;
        const size = b.readUInt32LE(pos - 4);
        if (size < cls.length + 2 || size > cls.length + 24 || b[pos + size - 1] !== 0) continue;
        const name = b.toString('latin1', pos, pos + size - 1);
        if (!/^_?-?[0-9]{1,20}$/.test(name.slice(cls.length))) continue;
        if (!index.has(name)) {
          check(index.size < 131072);
          index.set(name, []);
        }
        const hits = index.get(name);
        if (hits.length <= 32) hits.push(pos - 4);
      }
      indexes.set(cls, index);
    }
    const hits = indexes.get(cls)?.get(id);
    if (!hits || hits.length > 32) return null;
    let parent = null;
    for (const at of hits) {
      const p = at + 4 + id.length + 1;
      const {id:name, fields:f} = reserveActor(b, at);
      if (name !== id || f.ActorName.next !== p) continue;
      const asset = word(f.ActorClass.data, 0);
      check(asset.next === f.ActorClass.data.length && asset.name.endsWith('.' + cls));
      const next = path(f.AttachParent);
      check(parent === null || next === parent);
      parent = next;
    }
    cache.set(id, parent);
    return parent;
  }
  return t => {
    let parent = path(t);
    const seen = new Set();
    while (parent !== target) {
      const m = /^PersistentLevel\.((BP_(?:DynamicMeshActor|Donk_Pallet_New)_C)_?-?\d{1,20})\.MeshComponent$/.exec(parent);
      if (!m) return false;
      check(!seen.has(m[1]) && seen.size < 8);
      seen.add(m[1]);
      parent = support(m[1], m[2]);
      check(parent !== null);
    }
    return true;
  };
}

// A class name may also occur in a recipe. Only a typed ActorClass ending
// at this exact byte identifies a record, even when its other tags are bad.
function reserveClassAt(b, end) {
  const header = b.subarray(Math.max(0, end - 640), end);
  const start = header.lastIndexOf(nameTag('ActorClass'));
  if (start < 0) return false;
  try {
    const cls = tag(header, start);
    return cls.types[0] === 'ObjectProperty' && cls.next === header.length &&
      word(cls.data, 0).next === cls.data.length;
  } catch { return false; }
}

function readReserves(b, boatAt, boatName) {
  if (!boatName || b.indexOf(boatClass) !== boatAt) return null;
  const end = boatAt + boatClass.length;
  if (!reserveClassAt(b, end)) return null;
  const duplicates = new Set();
  const {fields:f} = properties(b, end, true, duplicates);
  check(!duplicates.has('ActorName') && word(f.ActorName.data, 0).next === f.ActorName.data.length);
  const result = {main:reserveMain(b, boatName), diesel:[], petrol:[], battery:[], partial:{}};
  const mounted = reserveMounts(b, boatName);
  function incomplete(resource, kind) {
    const sizes = result.partial[resource] ||= [];
    if (!sizes.includes(kind)) sizes.push(kind);
  }
  const seen = new Map();
  // A single scan covers both BP_Module and BP_SUModule. Actor names,
  // inventory references and fabrication recipes also contain "Module_".
  const marker = 'Module_';
  for (let i = 0, p = 0; ; ++i) {
    const at = b.indexOf(marker, p);
    if (at < 0) break;
    if (i >= 65536 || seen.size >= 4096) return null;
    p = at + marker.length;
    const prefix = b.toString('latin1', Math.max(0, at - 6), at);
    const start = prefix.endsWith('.BP_') ? at - 4 : prefix === '.BP_SU' ? at - 6 : -1;
    if (start < 0) continue;
    const cls = /^(\w{1,60}_C)\0/.exec(b.toString('latin1', start + 1, start + 64))?.[1];
    const type = reserveTypes.get(cls);
    if (!type && !/^BP_(?:SU)?Module_(?:Battery|(?:Diesel|Petrol)_\w*(?:Barrel|Tank|Container))/.test(cls)) continue;
    const classEnd = start + cls.length + 2;
    const [resource, kind] = type || [cls.includes('Battery') ? 'battery' :
      cls.includes('Petrol') ? 'petrol' : 'diesel','unknown'];
    if (!reserveClassAt(b, classEnd)) continue;
    try {
      const {id, fields:f} = reserveActor(b, start);
      check(f.ActorClass.next === classEnd);
      const asset = word(f.ActorClass.data, 0);
      check(asset.next === f.ActorClass.data.length && asset.name.endsWith('.' + cls));
      const aboard = mounted(f.AttachParent);
      if (!type) {
        if (aboard) incomplete(resource, kind);
        continue;
      }
      const suffix = id.slice(cls.length);
      check(id.startsWith(cls) && /^_?-?\d{1,20}$/.test(suffix));
      const key = cls + suffix.replace('_', '');
      const item = aboard ? {kind, amount:reserveAmount(f.ComponentData, resource, kind)} : null;
      if (!seen.has(key)) seen.set(key, {resource, item});
      else {
        const previous = seen.get(key);
        if (!!previous.item !== aboard) {
          previous.item = null;
          incomplete(resource, kind);
        } else if (aboard && previous.item.amount !== item.amount) {
          previous.item.amount = null;
          incomplete(resource, kind);
        }
      }
    } catch { incomplete(resource, kind); }
  }
  for (const {resource, item} of seen.values()) {
    if (item && result[resource].push(item) > 1024) return null;
  }
  return result;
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

// These are raw game scores. No physical units or assumed scale. Unknown
// assets and actor IDs must never pass through to the dashboard.
const humanScores = new Map([
  ['DA_Physical_Human_Property_Life_Expectancy','lifeExpectancy'],
  ['DA_Physical_Human_Property_Height','height'],
  ['DA_Physical_Human_Property_Weight','weight'],
  ['DA_Physical_Human_Property_Intellect','intellect'],
  ['DA_Physical_Human_Property_Strength','strength'],
  ['DA_Human_Property_Empathy','empathy'],
  ['DA_Human_Property_Patience','patience'],
  ['DA_Human_Property_Discipline','discipline'],
  // Only read recorded scores or current pod values. Projected attributes
  // and pod multipliers are never measurements.
  ['DA_Human_Property_Adaptability','adaptability'],
  ['DA_Human_Property_Communication','communication'],
  ['DA_Human_Property_Creativity','creativity'],
  ['DA_Human_Property_Focus','focus'],
  ['DA_Human_Property_Leadership','leadership'],
  ['DA_Human_Property_Logic','logic'],
  ['DA_Human_Property_StarChild','starChild'],
  ['DA_Human_Property_Wisdom','wisdom']
]);

function humanTime(t) {
  if (t?.types[0] !== 'Int64Property' || t.data.length !== 8) return null;
  const seconds = Number(t.data.readBigUInt64LE(0));
  return seconds > 0 && seconds <= 253402300799 ? seconds : null;
}

function humanString(t, kind = 'StrProperty') {
  if (t?.types[0] !== kind || t.data.length <= 4) return null;
  const s = word(t.data, 0);
  return s.next === t.data.length && /^[\w:-]{1,100}$/.test(s.name) ? s.name : null;
}

function readHumanScores(t, result) {
  const stats = Object.fromEntries(Array.from(humanScores.values(), key => [key,null]));
  if (!t) return stats;
  try {
    check(t.types[0] === 'MapProperty' && (t.types.length === 1 ||
      (t.types[1] === 'ObjectProperty' && t.types[2] === 'DoubleProperty')));
    const data = t.data, n = countMap(data, 256);
    const seen = new Set();
    let p = 8;
    for (let i = 0; i < n; i++) {
      const asset = word(data, p);
      const score = data.readDoubleLE(asset.next);
      p = asset.next + 8;
      const key = humanScores.get(asset.name.split('.').pop());
      if (!key) continue;
      // A repeated attribute is ambiguous, even if an earlier value was invalid.
      if (seen.has(key) || !Number.isFinite(score)) {
        result.partial = true;
        stats[key] = null;
      } else stats[key] = score;
      seen.add(key);
    }
    check(p === data.length);
  } catch { result.partial = true; }
  return stats;
}

function humanFlag(t) {
  return t?.types[0] === 'BoolProperty' && !t.data.length ? !!(t.flags & 16) : null;
}

// Only expose recognised, saved professions. Traits can also contain mutations,
// and the target profession or simulated traits in a pod are not outcomes.
const professions = new Map([
  ['DA_Profession_GuardianofHumanity', 'Guardian of Humanity'],
  ['DA_Profession_Settlement_Governor', 'Settlement Governor'],
  ['DA_Profession_Biosphere_Director', 'Biosphere Director'],
  ['DA_Profession_Logistics_High_Command', 'Logistics High Command'],
  ['DA_Profession_Room_Supervisor', 'Room Supervisor'],
  ['DA_Profession_Health_Assistant', 'Health Assistant'],
  ['DA_Profession_Lab_Technician', 'Lab Technician'],
  ['DA_Profession_Teacher', 'Teacher'],
  ['DA_Profession_Systems_Engineer', 'Systems Engineer'],
  ['DA_Profession_Nutrient_Handler', 'Nutrient Handler'],
  ['DA_Profession_Station_Roamer', 'Station Roamer']
]);
function professionKey(name) {
  return /^\/Game\/Data\/Assets\/HumanGrow\/Traits\/Professions\/\w+\/(DA_Profession_\w+)\.\1$/.exec(name)?.[1];
}
function humanProfession(t) {
  if (!t) return null;
  check(t.types.join('/') === 'SetProperty/ObjectProperty');
  const n = countMap(t.data, 256);
  let p = 8, job = null;
  for (let i = 0; i < n; ++i) {
    const asset = word(t.data, p);
    p = asset.next;
    const key = professionKey(asset.name);
    if (!key) continue;
    check(!job);
    job = key;
  }
  check(p === t.data.length);
  return professions.get(job) ?? null;
}

// A committee can be active with zero members. Link only unambiguous occupied
// seats to delivered people, cross-checking their actual profession. Do not
// use AssignedTimestamp as a launch date.
function linkCommittees(tail, people, result) {
  const t = uniqueHumanTag(tail, 'CommitteeData', 'MapProperty');
  if (!t) return;
  check(t.types.join(' ') === 'MapProperty NameProperty StructProperty VoyageCommitteeData /Script/Voyage');
  const n = countMap(t.data, 128), linked = new Map(), keys = new Set();
  let p = 8;
  for (let i = 0; i < n; ++i) {
    const key = word(t.data, p), row = humanFields(t.data, key.next, true, result);
    p = row.next;
    check(!keys.has(key.name));
    keys.add(key.name);
    const {State, Seats} = row.fields;
    if (!Seats) continue;
    check(Seats.types.join(' ') === 'MapProperty IntProperty StructProperty VoyageCommitteeSeat /Script/Voyage');
    const state = humanString(State, 'EnumProperty');
    const active = state === 'EVoyageCommitteeState::Active' ? true :
      state === 'EVoyageCommitteeState::Inactive' ? false : null;
    const data = Seats.data, size = countMap(data, 256), seats = new Map();
    let q = 8;
    for (let j = 0; j < size; ++j) {
      const index = data.readUInt32LE(q), seat = humanFields(data, q + 4, true, result);
      q = seat.next;
      const {HumanId, Profession} = seat.fields;
      const person = people.get(humanString(HumanId));
      // Reject both sides of a duplicate seat or occupant. Defer publishing
      // until the complete map passes its structural checks.
      const collision = seats.has(index);
      if (collision && seats.get(index)) linked.set(seats.get(index), null);
      seats.set(index, person);
      const invalid = collision || index >= 256 || linked.has(person);
      if (invalid) result.partial = true;
      if (!person || person.status !== 'delivered') continue;
      linked.set(person, null);
      if (invalid || !person.profession || !['GOV_AND_LOG','HAB_CARE','DECK_OPS'].includes(key.name)) continue;
      // A profession mismatch affects just this seat. Its property size
      // already bounds the bad data, so the next seat is still readable.
      try {
        check(Profession?.types.join(' ') === 'StructProperty PrimaryAssetId /Script/CoreUObject');
        const asset = humanFields(Profession.data, 0, true, result);
        check(asset.next === Profession.data.length);
        const job = humanString(asset.fields.PrimaryAssetName, 'NameProperty');
        check(professions.get(job) === person.profession);
        linked.set(person, {name:key.name, seat:index + 1, active});
      } catch { result.partial = true; }
    }
    check(q === data.length);
  }
  check(p === t.data.length);
  for (const [person, seat] of linked) person.committee = seat;
}

// A repeated tag makes that reading ambiguous. Keep independent readings
// instead of trusting whichever value was serialized last.
function humanFields(data, at, typed, result) {
  const duplicates = new Set();
  const row = properties(data, at, typed, duplicates);
  if (duplicates.size) {
    result.partial = true;
    for (const key of duplicates) delete row.fields[key];
  }
  return {...row, duplicates};
}
function moduleFields(bytes, result) {
  check(bytes && bytes.length >= 5 && bytes.readUInt32LE(0) === bytes.length - 4);
  return humanFields(bytes, 5, true, result);
}

function podPower(data, result) {
  if (!data) return null;
  const n = countMap(data, 128);
  let p = 8, powered = null;
  for (let i = 0; i < n; ++i) {
    const row = humanFields(data, p + 4, false, result);
    check(!row.duplicates.has('ByteData'));
    p = row.next;
    const bytes = row.fields.ByteData;
    if (!bytes || !bytes.includes(nameTag('bHasPower'))) continue;
    const {fields:module, duplicates} = moduleFields(bytes, result);
    check(!duplicates.has('ModuleState') && !duplicates.has('bHasPower'));
    // Ignore nested state and unrelated components.
    // ModuleState can be On without power. Don't infer power from that enum.
    if (module.ModuleState?.types[0] !== 'EnumProperty') continue;
    const reading = humanFlag(module.bHasPower);
    if (reading === null) continue;
    check(powered === null || powered === reading);
    powered = reading;
  }
  check(p === data.length);
  return powered;
}

// Only this actor's preceding optional AttachParent may identify its rack
// or pod. References elsewhere in the save can outlive the attachment.
function humanParent(b, classEnd) {
  const header = b.subarray(Math.max(0, classEnd - 16384), classEnd);
  const start = header.lastIndexOf(nameTag('AttachParent'));
  if (start < 0) return null;
  const parent = tag(header, start);
  let p = parent.next;
  for (let i = 0; i < 32 && p < header.length; ++i) {
    const t = tag(header, p);
    if (t.name === 'None' || t.name === 'persistentId') return null;
    p = t.next;
    if (t.name !== 'ActorClass') continue;
    if (p !== header.length || t.types[0] !== 'ObjectProperty') return null;
    check(parent.types.join('/') === 'OptionalProperty/SoftObjectProperty');
    const data = parent.data, present = data.readUInt32LE(0);
    if (!present && data.length === 4) return null;
    check(present === 1);
    const asset = word(data, word(data, 4).next);
    const size = data.readUInt32LE(asset.next), offset = asset.next + 4;
    check(size <= 512 && offset + size === data.length);
    return data.toString('latin1', offset);
  }
  return null;
}

function humanFloat(t) {
  if (t?.types[0] !== 'FloatProperty' || t.data.length !== 4) return null;
  const value = new DataView(t.data.buffer, t.data.byteOffset, 4).getFloat32(0, true);
  return Number.isFinite(value) ? value : null;
}

// Current processing slots are different from the pod's accumulated inputs.
// Expose only recognized names and never use an arbitrary save string as a label.
const growthItems = new Map([
  ['DA_Memory_Books_SunTzu', 'The Art of War'],
  ['DA_Memory_Crayon', 'Crayon'],
  ['DA_Memory_MysteryBox', 'Mystery Box'],
  ['DA_Food_Genesis_Prime', 'Ultimate Genesis'],
  ['DA_Food_Nutri-Core', 'Nutri-Core'],
  ['DA_Food_Mind_Surge', 'Mind Surge'],
  ['DA_Food_PhysiqueFuel', 'Physique Fuel'],
  ['DA_Food_High-FatEnergy', 'High-Fat Energy'],
  ['DA_Food_Endura-Growth', 'Endura-Growth'],
  ['DA_Food_NaniteInfusion', 'Nanite Infusion']
]);
// Other known inventory assets retain their existing formatted labels.
// Do not derive a display name from an arbitrary string in the save.
for (const id of [
  'Food_ImmuneBoost','Food_MuscleFortification','Food_Neuro-Boost','ItemLoot_Teddy_01','ItemLoot_Teddy_02',
  'Memory_BasketBall_Blue','Memory_Books_Encyclopedia','Memory_Books_FirstAid','Memory_Books_Meditation',
  'Memory_Books_Programming','Memory_Books_Sudoku','Memory_Books_Tommy','Memory_BowlingBall','Memory_BowlingPin',
  'Memory_Camera','Memory_Compass','Memory_Drawings_Biology','Memory_Drawings_Blueprints','Memory_Drawings_Cards',
  'Memory_Drawings_Diagrams','Memory_Drawings_Kids','Memory_Drawings_Letters','Memory_Drawings_Logs',
  'Memory_Drawings_MCogni','Memory_Drawings_MSurvival','Memory_Drawings_Maps','Memory_Drawings_Music',
  'Memory_Drawings_Notes','Memory_Drawings_Plans','Memory_Guitar','Memory_Mirror','Memory_SmallTree2','Memory_Stopwatch'
]) growthItems.set('DA_' + id, itemName('DA_' + id.replace(/^(Food|Memory)_/, '')));
function growthItem(asset, slot) {
  const match = /^\/Game\/Data\/Assets\/HumanGrow\/(Food|Memories)(?:\/\w+)*\/(DA_[\w-]{1,80})\.\2$/.exec(asset);
  if (!match) return null;
  const food = match[1] === 'Food';
  if (slot !== undefined && slot !== (food ? 'Food' : 'Item')) return null;
  if (food !== match[2].startsWith('DA_Food_')) return null;
  return growthItems.get(match[2]) ?? null;
}
// A slot may retain an old item after its timer expires. Match by slot key,
// as each map is serialized independently and can have a different order.
function processingTimers(t) {
  check(t.types.join('/') === 'MapProperty/StrProperty/DoubleProperty');
  const count = countMap(t.data, 16), timers = new Map();
  let p = 8;
  for (let i = 0; i < count; i++) {
    const key = word(t.data, p);
    const timer = t.data.readDoubleLE(key.next);
    p = key.next + 8;
    check(!timers.has(key.name) && Number.isFinite(timer));
    timers.set(key.name, timer);
  }
  check(p === t.data.length);
  return timers;
}
function processingItems(t) {
  check(t.types.join('/') === 'MapProperty/StrProperty/ObjectProperty');
  const count = countMap(t.data, 16), slots = new Map();
  let p = 8;
  for (let i = 0; i < count; i++) {
    const key = word(t.data, p), value = word(t.data, key.next);
    p = value.next;
    check(!slots.has(key.name));
    slots.set(key.name, growthItem(value.name, key.name));
  }
  check(p === t.data.length);
  return slots;
}

// The rack's target and predicted duration describe the saved growth process.
// They are not final traits. GrowTimer is a separate short timer.
function readGrowth(f, result) {
  function read(key, parse) {
    if (!f[key]) return null;
    try {
      return parse(f[key]);
    } catch {
      result.partial = true;
      return null;
    }
  }
  function number(t) {
    const n = humanFloat(t);
    check(t.types.length === 1 && n !== null && n >= 0 && n <= Number.MAX_SAFE_INTEGER / 1000);
    return n;
  }
  const duration = read('GrowTimeSimulated', number) || null;
  let elapsed = read('TotalGrowTimer', number);
  if (elapsed !== null && duration !== null && elapsed > duration) {
    elapsed = null;
    result.partial = true;
  }
  const profession = read('TargetProfession', t => {
    check(t.types.join('/') === 'ObjectProperty');
    if (t.data.length === 4 && t.data.readUInt32LE(0) === 0) return null;
    const asset = word(t.data, 0);
    check(asset.next === t.data.length);
    return professions.get(professionKey(asset.name)) ?? null;
  });
  const stats = read('HumanPropertiesCurrent', t => {
    check(t.types.join('/') === 'MapProperty/ObjectProperty/DoubleProperty');
    const record = {partial:false};
    const values = readHumanScores(t, record);
    check(!record.partial);
    return Object.values(values).some(Number.isFinite) ? values : null;
  });
  const timers = read('HumanProgressTimerCurrent', processingTimers);
  const processing = [];
  if (timers) {
    const slots = read('ProcessingItemsCurrent', processingItems);
    // Only a positive timer requires a name. Expired slots can be stale.
    for (const [key, seconds] of timers) {
      if (seconds > 0 && !slots?.get(key)) result.partial = true;
    }
    for (const key of ['Item','Food']) {
      if (timers.get(key) > 0 && slots?.get(key)) processing.push(slots.get(key));
    }
  }
  return {elapsed, duration, speed:read('GrowSpeed', number), profession, stats, processing};
}

// Only a finished pod's ConsumedItems is a record of past inputs.
// ProcessingItemsCurrent can outlive growth and cannot supply this list.
function consumedInputs(t, result) {
  if (!t) return null;
  check(t.types.join('/') === 'MapProperty/ObjectProperty/IntProperty');
  const n = countMap(t.data, 256), items = [], seen = new Set();
  let p = 8;
  for (let i = 0; i < n; ++i) {
    const key = word(t.data, p);
    const count = t.data.readInt32LE(key.next);
    p = key.next + 4;
    check(count >= 0 && !seen.has(key.name));
    seen.add(key.name);
    if (!count) continue;
    const name = growthItem(key.name);
    if (!name) { result.partial = true; continue; }
    items.push({name, count});
  }
  check(p === t.data.length);
  return items.length ? items : null;
}

// Compare the whole tagged actor payload including ActorName, after checking
// its attachment. Hold views, not copies. Once conflicting, stay untrusted.
function attachmentFields(b, start, pod, seen, result, conflict) {
  if (seen.has(pod)) {
    const previous = seen.get(pod);
    // A match inside a previous actor is not another complete record.
    if (previous && previous.byteOffset + previous.length <= b.byteOffset + start &&
        previous.length <= b.length - start && previous.every((byte, i) => byte === b[start + i])) {
      seen.set(pod, b.subarray(start, start + previous.length));
      return null;
    }
    seen.set(pod, null);
    Object.assign(pod, conflict);
    result.partial = true;
    return null;
  }
  seen.set(pod, null);
  const row = humanFields(b, start, false, result);
  seen.set(pod, b.subarray(start, row.next));
  return row.fields;
}

function readRackLinks(b, seenPods, result) {
  const wanted = new Map();
  for (const {rackName, pod} of seenPods.values()) {
    if (!rackName || pod.status === 'unknown') continue;
    if (wanted.has(rackName)) { wanted.set(rackName, null); result.partial = true; }
    else wanted.set(rackName, pod);
  }
  if (!wanted.size) return;
  // Static racks can have an empty ActorClass. The same name prefix is
  // also used by their switches, so verify the complete ActorName tag.
  const prefix = 'BP_Module_Lazarus_Rack_C_', key = nameTag('ActorName');
  const found = new Map();
  let p = 0;
  for (let i = 0; ; ++i) {
    const at = b.indexOf(prefix, p);
    if (at < 0) break;
    if (i >= 8192) { result.partial = true; break; }
    p = at + prefix.length;
    const offset = Math.max(0, at - 128);
    const start = b.subarray(offset, at).lastIndexOf(key);
    if (start < 0) continue;
    try {
      const actorName = tag(b, offset + start);
      if (actorName.types[0] !== 'NameProperty' ||
          actorName.data.byteOffset !== b.byteOffset + at - 4) continue;
      const name = word(actorName.data, 0);
      if (name.next !== actorName.data.length) continue;
      const pod = wanted.get(name.name);
      if (!pod) continue;
      const fields = attachmentFields(b, offset + start, pod, found, result,
        {rack:null, rackPowered:null, paused:null});
      if (!fields?.ActorName) continue;
      const {ByteData, ComponentData} = fields;
      const rack = moduleFields(ByteData, result);
      pod.paused = humanFlag(rack.fields.bPaused);
      pod.rack = true;
      pod.rackPowered = podPower(ComponentData, result);
    } catch { result.partial = true; }
  }
}

function readSeedLinks(b, seenPods, result) {
  if (![...seenPods.values()].some(r => r.seed)) return;
  const marker = '.BP_Item_HumanSeed_C\0', linked = new Map();
  let p = 0;
  for (let i = 0; ; ++i) {
    const at = b.indexOf(marker, p);
    if (at < 0) break;
    if (i >= 2048) { result.partial = true; break; }
    p = at + marker.length;
    try {
      const match = /^PersistentLevel\.(BP_Module_Human_Pod_C_?-?\d{1,20})\.StaticMesh$/.exec(humanParent(b, p));
      const item = match && seenPods.get(match[1]);
      if (!item?.seed || item.pod.status === 'unknown') continue;
      const pod = item.pod;
      const fields = attachmentFields(b, p, pod, linked, result, {seedTimeLeft:null, chilled:null});
      if (!fields) continue;
      const {ActorName, ByteData} = fields;
      check(/^BP_Item_HumanSeed_C_?-?\d{1,20}$/.test(word(ActorName, 0).name));
      const {fields:seed, duplicates} = moduleFields(ByteData, result);
      if (humanFlag(seed.bInitialized) !== true) continue;
      const chilled = humanFlag(seed.bRefrigerated);
      if (duplicates.has('bRefrigerated') || chilled !== null && pod.chilled !== null && chilled !== pod.chilled) {
        pod.chilled = null;
        result.partial = true;
        continue;
      }
      // Raw snapshot value only. Units and ticking have not been verified.
      const remaining = humanFloat(seed.TimeLeft);
      if (remaining !== null && remaining >= 0) pod.seedTimeLeft = remaining;
    } catch { result.partial = true; }
  }
}

// A damaged save can contain competing copies of the history. Never
// infer delivery from whichever copy happened to be serialized last.
function uniqueHumanTag(tail, name, type) {
  const marker = nameTag(name), kind = nameTag(type);
  let found = null;
  for (let p = 0; ; ) {
    const start = tail.indexOf(marker, p);
    if (start < 0) return found;
    p = start + marker.length;
    if (!kind.every((byte, i) => tail[p + i] === byte)) continue;
    const entry = tag(tail, start);
    if (found) check(entry.types.join(' ') === found.types.join(' ') && entry.data.length === found.data.length &&
      found.data.every((byte, i) => entry.data[i] === byte));
    found = entry;
    p = entry.next;
  }
}

function readHumans(b, tail) {
  const result = {people:[], pods:[], partial:false, historyAvailable:false};
  const people = new Map(), seenPods = new Map(), occupied = new Map(), consumed = new Map();
  try {
    const data = uniqueHumanTag(tail, 'HumanGrow', 'ArrayProperty')?.data;
    check(data && data.length >= 4);
    const count = data.readUInt32LE(0);
    check(count <= 4096);
    let p = 4;
    for (let i = 0; i < count; i++) {
      const row = humanFields(data, p, true, result), f = row.fields;
      p = row.next;
      try {
        const id = humanString(f.UniqueID);
        check(id);
        if (people.has(id)) {
          // A repeated ID cannot reliably identify an occupant or a delivery.
          const prior = people.get(id);
          if (prior) {
            prior.status = 'unknown';
            prior.grownAt = prior.deliveredAt = null;
            prior.profession = null;
            prior.stats = readHumanScores(null, result);
            prior.statsUnverified = true;
          }
          people.set(id, null);
          result.partial = true;
          continue;
        }
        const type = humanString(f.Type, 'EnumProperty');
        const status = type === 'EVoyageResultType::Delivered' ? 'delivered' :
          type === 'EVoyageResultType::Success' ? 'grown' :
          type === 'EVoyageResultType::Failed' || type === 'EVoyageResultType::Failure' ? 'failed' : 'unknown';
        if (status === 'unknown') result.partial = true;
        const grownAt = status === 'grown' || status === 'delivered' ? humanTime(f.Timestamp) : null;
        let deliveredAt = status === 'delivered' ? humanTime(f.DeliveryTimestamp) : null;
        if (deliveredAt && grownAt && deliveredAt < grownAt) {
          deliveredAt = null;
          result.partial = true;
        }
        // Build 610707 used lowercase properties. If both spellings occur,
        // keep the history record but don't choose between two score maps.
        const ambiguousScores = (f.Properties && f.properties) ||
          row.duplicates.has('Properties') || row.duplicates.has('properties');
        if (ambiguousScores) result.partial = true;
        const scores = ambiguousScores ? null : f.Properties ?? f.properties;
        const scoreState = {};
        const person = {status, pod:null, stats:readHumanScores(scores, scoreState), grownAt, deliveredAt,
          profession:null, committee:null, consumed:null};
        if (ambiguousScores || scoreState.partial) {
          result.partial = true;
          person.statsUnverified = true;
        }
        if (status === 'grown' || status === 'delivered') {
          try { person.profession = humanProfession(f.Traits); } catch { result.partial = true; }
        }
        people.set(id, person);
        result.people.push(person);
      } catch { result.partial = true; }
    }
    check(p === data.length);
    result.historyAvailable = count === 0 || result.people.length > 0;
    if (people.size) linkCommittees(tail, people, result);
  } catch { result.partial = true; }

  // Pod numbers are one-based positions in this snapshot, not game IDs.
  // The same human can occur in the growth history and an occupied pod.
  const marker = '.BP_Module_Human_Pod_C\0';
  let p = 0;
  for (let i = 0; ; ++i) {
    const start = b.indexOf(marker, p);
    if (start < 0) break;
    if (i >= 1024) { result.podsIncomplete = result.partial = true; break; }
    p = start + marker.length;
    try {
      const classEnd = p;
      const actor = humanFields(b, p, false, result), {ActorName, ByteData, ComponentData, Transform} = actor.fields;
      const name = word(ActorName, 0).name;
      check(/^BP_Module_Human_Pod_C_?-?\d{1,20}$/.test(name));
      p = actor.next;
      const {fields:f, duplicates} = moduleFields(ByteData, result);
      const seed = humanFlag(f.bHasSeedCurrent), human = humanFlag(f.bHasHumanCurrent);
      const started = humanFlag(f.bHasGrowingStarted);
      check(seed !== null || human !== null || started !== null);
      const hasCountdown = humanFloat(f.GrowTimer) > 0;
      // Completed pods can still report started=true. A timer alone doesn't
      // establish activity, a percent complete, or a wall-clock deadline.
      const ambiguous = ['bHasSeedCurrent','bHasHumanCurrent','bHasGrowingStarted'].some(key => duplicates.has(key));
      const status = ambiguous || human && seed ? 'unknown' : human ? 'grown' :
        started && (seed || hasCountdown) ? 'growing' :
        seed ? 'seed' : seed === false && human === false && started === false &&
          !hasCountdown && !duplicates.has('GrowTimer') ? 'empty' : 'unknown';
      if (status === 'unknown') result.partial = true;
      let rackName = null;
      try {
        const parent = humanParent(b, classEnd);
        rackName = /^PersistentLevel\.(BP_Module_Lazarus_Rack_C_(?:UAID_[a-fA-F0-9]+_[a-fA-F0-9]+_)?-?\d{1,20})\.Root$/.exec(parent)?.[1] ?? null;
      } catch { result.partial = true; }
      // A completed, detached pod may retain bHasRackCurrent=true.
      const pod = {status, rack:!rackName && humanFlag(f.bHasRackCurrent) === false ? false : null,
        rackPowered:null, paused:null, seedTimeLeft:null,
        position:Transform?.length === 36 ? vector(Transform) : null,
        chilled:seed && status !== 'unknown' ? humanFlag(f.bIsSeedRefrigeratedCurrent) : null, powered:null};
      try { pod.powered = podPower(ComponentData, result); } catch { result.partial = true; }
      if (status === 'growing' && seed && human === false) pod.growth = readGrowth(f, result);
      const id = status === 'grown' ? humanString(f.HumanId) : null;
      let inputs = null;
      if (id) {
        try { inputs = consumedInputs(f.ConsumedItems, result); } catch { result.partial = true; }
      }
      const prior = seenPods.get(name);
      if (prior) {
        // Mirrored copies are harmless. Conflicting copies cannot support
        // an occupancy link, cooling warning or power reading.
        if (id !== prior.id || rackName !== prior.rackName || seed !== prior.seed ||
            JSON.stringify(pod) !== JSON.stringify(prior.pod)) {
          result.partial = true;
          if (prior.id) occupied.set(prior.id, null);
          if (id) occupied.set(id, null);
          Object.assign(prior.pod, {status:'unknown', chilled:null, powered:null, rack:null, position:null});
          delete prior.pod.growth;
        } else if (id && JSON.stringify(inputs) !== JSON.stringify(consumed.get(id))) {
          result.partial = true;
          consumed.set(id, null);
        }
        continue;
      }
      seenPods.set(name, {pod, id, seed, rackName});
      result.pods.push(pod);
      if (status === 'grown') {
        if (!id || occupied.has(id)) result.partial = true;
        if (id) {
          occupied.set(id, occupied.has(id) ? null : result.pods.length);
          consumed.set(id, inputs);
        }
      }
    } catch { result.podsIncomplete = result.partial = true; }
  }
  readRackLinks(b, seenPods, result);
  readSeedLinks(b, seenPods, result);
  for (const [id, index] of occupied) {
    const person = people.get(id);
    if (index && person?.status === 'grown') {
      person.pod = index;
      person.consumed = consumed.get(id);
    }
    else result.partial = true;
  }
  return result.historyAvailable || result.people.length || result.pods.length ? result : null;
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

// Windows may timestamp a restored save on the day it was copied. Use the
// game's own snapshot time for display, never for file selection or caching.
function saveTimes(b) {
  const times = {savedAt:null, createdAt:null};
  try {
    const start = b.subarray(0, MiB).indexOf(nameTag('SlotName'));
    if (start < 0) return times;
    const duplicates = new Set();
    const progress = properties(b, start, true, duplicates).fields.GameProgress;
    if (progress?.types[0] !== 'MapProperty' || progress.types[1] !== 'StrProperty' ||
        progress.types[2] !== 'StructProperty' || progress.types[3] !== 'GameProgress' ||
        duplicates.has('GameProgress')) return times;
    const worlds = progress.data;
    if (countMap(worlds, 1) !== 1) return times;
    duplicates.clear();
    const row = properties(worlds, word(worlds, 8).next, true, duplicates);
    if (row.next !== worlds.length || duplicates.has('LastUpdateTime')) return times;
    const t = humanTime(row.fields.LastUpdateTime);
    if (t >= 1577836800 && t < 4102444800) {
      times.savedAt = t * 1000;
      // A creation timestamp can rule out carrying a course to another
      // save. It cannot identify a world or tie a save to a live session.
      const created = humanTime(row.fields.CreationTime);
      if (!duplicates.has('CreationTime') && created >= 1577836800 && created <= t)
        times.createdAt = created * 1000;
    }
  } catch { /* Leave unverified times unavailable. */ }
  return times;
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
  const boatName = bargeName(b, boatAt);
  let reserves = null;
  try { reserves = readReserves(b, boatAt, boatName); }
  catch { /* A malformed storage record must never hide the rest of the save. */ }
  return {
    player, boat: readBoat(b, boatAt), inventory: readInventory(b, boatName),
    reserves,
    level: integer(pd, 'Level'), security: integer(pd, 'SecurityLevel'),
    playtime: integer(tail, 'PlaytimeTime'), ...readTanks(b), logs,
    quests: readQuests(state), cells: readCells(field(b, 'VisitedCells', 'MapProperty', true),
      field(b, 'VisitedCellMap', 'MapProperty', true)),
    build: integer(tail, 'GameBuildLastUpdate'), ...saveTimes(b),
    stats: readStats(field(tail, 'Stats', 'MapProperty', true)),
    humans: readHumans(b, tail),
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
