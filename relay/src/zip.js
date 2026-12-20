// SPDX-License-Identifier: GPL-3.0-or-later
// Strict reader for the ZIP files Watchkeeper writes. It accepts only the
// plain layout .NET's ZipArchive produces (no ZIP64, encryption, data
// descriptors, comments, gaps or overlaps) and the known file names. Every
// entry is inflated behind a byte counter, so no archive can make the relay
// produce more than the configured totals, whatever its headers claim.

export class Rejected extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new Rejected(code); };

const TEXT_NAMES = new RegExp('^(?:report\\.json|report\\.txt|diagnostics\\.txt|logs/(?:' +
  'crash-\\d{8}-\\d{6}-\\d{3}-\\d{1,10}\\.txt|reporter-crash-\\d{8}-\\d{6}-\\d{3}-\\d{1,10}\\.txt|' +
  'startup\\.log|startup-previous\\.log|UE4SS\\.log|UE4SS-excerpt\\.log))$');
// Bits 1-2 (deflate options) and 11 (UTF-8 names) are harmless. Everything
// else, including 0 (encrypted), 3 (data descriptor) and 6 (strong
// encryption), is refused.
const ALLOWED_FLAGS = 0x0806;

// Screenshots are never inside the ZIP: they arrive as separate uploads.
export function classify(name) {
  return TEXT_NAMES.test(name) ? 'text' : null;
}

// Reads the structure only. Cheap: no decompression. Any read past the end
// of the buffer is a malformed archive, never a crash.
export function readDirectory(bytes, cfg) {
  try { return directory(bytes, cfg); }
  catch (e) { if (e instanceof RangeError) fail('zip-layout'); throw e; }
}

function directory(bytes, cfg) {
  const n = bytes.length;
  if (n < 22) fail('zip-short');
  const v = new DataView(bytes.buffer, bytes.byteOffset, n);
  const u16 = o => v.getUint16(o, true), u32 = o => v.getUint32(o, true);
  const end = n - 22;
  if (u32(end) !== 0x06054b50) fail('zip-end');   // Also rules out archive comments.
  if (u16(end + 4) !== 0 || u16(end + 6) !== 0) fail('zip-disks');
  const count = u16(end + 10), cdSize = u32(end + 12), cdOffset = u32(end + 16);
  if (u16(end + 8) !== count || u16(end + 20) !== 0) fail('zip-end');
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) fail('zip64');
  if (count < 1 || count > cfg.TEXT_MAX_ENTRIES) fail('zip-count');
  if (cdOffset + cdSize !== end) fail('zip-layout');

  const names = new Set();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const entries = [];
  let p = cdOffset, expectLocal = 0, text = 0, textTotal = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || u32(p) !== 0x02014b50) fail('zip-central');
    const needed = u16(p + 6), flags = u16(p + 8), method = u16(p + 10);
    const crc = u32(p + 16), csize = u32(p + 20), usize = u32(p + 24);
    const nameLen = u16(p + 28), extraLen = u16(p + 30), commentLen = u16(p + 32);
    const disk = u16(p + 34), local = u32(p + 42);
    if (needed > 20) fail('zip-version');           // 4.5 would mean ZIP64.
    if (flags & ~ALLOWED_FLAGS) fail('zip-flags');
    if (method !== 0 && method !== 8) fail('zip-method');
    if (csize === 0xffffffff || usize === 0xffffffff || local === 0xffffffff) fail('zip64');
    if (commentLen !== 0 || disk !== 0) fail('zip-central');
    if (nameLen < 1 || nameLen > 120 || p + 46 + nameLen + extraLen > end) fail('zip-central');
    const nameBytes = bytes.subarray(p + 46, p + 46 + nameLen);
    let name;
    try { name = decoder.decode(nameBytes); } catch { fail('zip-name'); }
    checkExtra(v, p + 46 + nameLen, extraLen);
    const type = classify(name);
    if (!type) fail('zip-name');
    if (names.has(name)) fail('zip-duplicate-name');
    names.add(name);
    if (method === 0 && csize !== usize) fail('zip-sizes');
    if (++text > cfg.TEXT_MAX_ENTRIES) fail('zip-count');
    if (usize > cfg.TEXT_MAX_ENTRY_BYTES) fail('text-too-large');
    textTotal += usize;
    if (textTotal > cfg.TEXT_MAX_TOTAL_BYTES) fail('text-too-large');
    // The local header must sit exactly where the previous entry ended.
    if (local !== expectLocal || local + 30 > cdOffset || u32(local) !== 0x04034b50) fail('zip-layout');
    if (u16(local + 6) !== flags || u16(local + 8) !== method || u32(local + 14) !== crc ||
        u32(local + 18) !== csize || u32(local + 22) !== usize || u16(local + 26) !== nameLen) fail('zip-local-mismatch');
    const localExtra = u16(local + 28);
    if (local + 30 + nameLen + localExtra > cdOffset) fail('zip-layout');
    for (let k = 0; k < nameLen; k++) if (bytes[local + 30 + k] !== nameBytes[k]) fail('zip-local-mismatch');
    checkExtra(v, local + 30 + nameLen, localExtra);
    const start = local + 30 + nameLen + localExtra;
    if (start + csize > cdOffset) fail('zip-layout');
    expectLocal = start + csize;
    entries.push({ name, type, method, crc, csize, usize, start });
    p += 46 + nameLen + extraLen;
  }
  if (p !== end || expectLocal !== cdOffset) fail('zip-layout');
  return entries;
}

function checkExtra(v, at, len) {
  let q = at;
  const stop = at + len;
  while (q < stop) {
    if (q + 4 > stop) fail('zip-extra');
    const id = v.getUint16(q, true), size = v.getUint16(q + 2, true);
    if (id === 0x0001 || id === 0x9901 || id === 0x0017) fail('zip64');   // ZIP64, AES, strong encryption.
    q += 4 + size;
  }
  if (q !== stop) fail('zip-extra');
}

// Inflates one entry. Stops the moment output passes the declared size.
export async function inflate(bytes, e) {
  const data = bytes.subarray(e.start, e.start + e.csize);
  if (e.method === 0) return data;
  if (e.csize === 0) fail('zip-data');
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const written = writer.write(data).then(() => writer.close()).catch(() => {});
  const reader = ds.readable.getReader();
  const out = new Uint8Array(e.usize);
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.length > e.usize) { reader.cancel().catch(() => {}); fail('zip-size-lie'); }
      out.set(value, total);
      total += value.length;
    }
  } catch (err) {
    if (err instanceof Rejected) throw err;
    fail('zip-data');
  } finally { await written; }
  if (total !== e.usize) fail('zip-size-lie');
  return out;
}
