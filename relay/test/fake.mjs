// SPDX-License-Identifier: GPL-3.0-or-later
// Test doubles for the relay: Durable Object storage on node:sqlite, a
// simulated Discord API on 127.0.0.1, and a ZIP writer laid out like .NET's.
import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { GateCore } from '../src/gate.js';

// ---- Durable Object storage (the subset the gate uses) ----
export function storage() {
  const db = new DatabaseSync(':memory:');
  const s = { db, writes: 0 };
  s.sql = {
    exec(q, ...b) {
      const st = db.prepare(q);
      if (/^\s*SELECT/i.test(q)) { const rows = st.all(...b); return { toArray: () => rows, one: () => rows[0] }; }
      const r = st.run(...b);
      s.writes += Number(r.changes);
      return { toArray: () => [], rowsWritten: Number(r.changes) };
    },
  };
  s.transactionSync = fn => {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return s;
}

// Calls go through a promise and structured cloning, as Durable Object RPC
// does, so other requests can run between two gate calls.
export function gate(opts = {}) {
  const store = storage();
  const core = new GateCore(store);
  const calls = [];
  const stub = new Proxy({}, {
    get: (_, name) => async arg => {
      await new Promise(r => setImmediate(r));
      calls.push(name);
      if (opts.fail && opts.fail(name)) throw new Error('Durable Object request failed');
      return structuredClone(core[name](structuredClone(arg)));
    },
  });
  return { stub, store, core, calls };
}

// ---- Simulated Discord ----
// Webhook tokens are random test values made here, never real ones.
export const token = () => crypto.randomBytes(51).toString('base64url').slice(0, 68);
let nextId = 1300000000000000000n;

export async function discord() {
  const hooks = new Map();     // id -> token
  const messages = new Map();  // message id -> {hook, content, payload, file, filename, pinned}
  const script = [];           // queued behaviours for the next requests
  const log = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    log.push({ method: req.method, path: url.pathname, wait: url.searchParams.get('wait') });
    const send = (status, data, headers = {}) => {
      if (status === 204) { res.writeHead(204); return res.end(); }
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(data));
    };
    const m = /^\/api\/webhooks\/(\d+)\/([^/]+)(?:\/messages\/(\d+))?$/.exec(url.pathname);
    if (!m || hooks.get(m[1]) !== m[2]) return send(404, { message: 'Unknown Webhook', code: 10015 });
    const step = script.shift() ?? {};
    if (step.hang) return;   // Never answers: the relay must time out.
    if (step.status && !step.save) {
      if (step.delay) await new Promise(r => setTimeout(r, step.delay));
      return send(step.status, step.body ?? {}, step.headers);
    }
    if (!m[3] && req.method === 'POST') {
      let content, payload, file = null, filename = null, type = null;
      if ((req.headers['content-type'] || '').startsWith('multipart/form-data')) {
        const form = await new Request('http://x', { method: 'POST', headers: { 'content-type': req.headers['content-type'] }, body }).formData();
        payload = JSON.parse(form.get('payload_json'));
        const f = form.get('files[0]');
        file = Buffer.from(await f.arrayBuffer());
        filename = f.name;
        type = f.type;
        content = payload.content;
      } else { payload = JSON.parse(body.toString()); content = payload.content; }
      const id = String(nextId++);
      messages.set(id, { hook: m[1], content, payload, file, filename, type, pinned: false });
      if (step.save) {   // Saved, but the reply is lost or an error.
        if (step.hangAfter) return;
        return send(step.status, step.body ?? {});
      }
      if (url.searchParams.get('wait') !== 'true') return send(204);
      const sz = step.wrongSize ? 1 : file?.length ?? 0;
      const reply = { id, content, embeds: payload.embeds ?? [], attachments: file ? [{ id: '1', filename, size: sz }] : [] };
      return send(200, step.transformReply ? step.transformReply(reply) : reply);
    }
    const msg = messages.get(m[3]);
    // Real Discord answers 404 for a message it can't find through this
    // webhook. Emulated as Unknown Message, the worst case for the relay.
    if (!msg || msg.hook !== m[1]) return send(404, { message: 'Unknown Message', code: 10008 });
    if (req.method === 'GET') return send(200, { id: m[3], content: msg.content, pinned: msg.pinned,
      attachments: msg.file ? [{ id: '1', filename: msg.filename, size: msg.file.length }] : [] });
    if (req.method === 'DELETE') { messages.delete(m[3]); return send(204); }
    if (req.method === 'PATCH') {
      const p = JSON.parse(body.toString());
      if (Array.isArray(p.attachments) && p.attachments.length === 0) { msg.file = null; msg.filename = null; }
      if (typeof p.content === 'string') msg.content = p.content;
      msg.patch = p;
      return send(200, { id: m[3], content: msg.content, attachments: [] });
    }
    return send(405, {});
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api/webhooks/`;
  const add = () => { const id = String(nextId++); const t = token(); hooks.set(id, t); return { id, url: base + id + '/' + t }; };
  return {
    port, hooks, messages, script, log, add,
    remove: id => hooks.delete(id),
    close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }),
  };
}

// ---- ZIP writer: same layout as System.IO.Compression.ZipArchive ----
const enc = new TextEncoder();
export function zip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const raw = typeof e.data === 'string' ? enc.encode(e.data) : e.data;
    const method = e.method ?? 8;
    const data = e.compressed ?? (method === 8 ? zlib.deflateRawSync(raw) : raw);
    const name = enc.encode(e.name);
    const crc = e.crc ?? zlib.crc32(raw);
    const usize = e.usize ?? raw.length;
    const flags = e.flags ?? 0;
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8); local.writeUInt32LE(0, 10); local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(usize, 22); local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); Buffer.from(name).copy(local, 30);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(e.needed ?? 20, 6);
    central.writeUInt16LE(flags, 8); central.writeUInt16LE(method, 10); central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc >>> 0, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(usize, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42); Buffer.from(name).copy(central, 46);
    locals.push(local, Buffer.from(data));
    centrals.push(central);
    offset += local.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function reportId(now) {
  const d = new Date(now).toISOString();
  return 'WK-' + d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10) + '-' +
    Array.from(crypto.randomBytes(6), b => ALPHA[b & 31]).join('');
}
export const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// A report shaped exactly like ReportPackage.Build's output.
export function report(now, o = {}) {
  const id = o.id ?? reportId(now);
  const texts = o.files ?? [
    { name: 'report.txt', text: `Watchkeeper report ${id}\r\nType: Bug report\r\n\r\nSummary: ${o.title ?? 'Map marker stops'}\r\n` },
    { name: 'diagnostics.txt', text: 'Watchkeeper diagnostics\r\n== UE4SS mods ==\r\n- Watchkeeper: installed\r\n'.repeat(o.repeat ?? 1) },
    { name: 'logs/startup.log', text: '+0.010 s  startup log opened\r\n' },
  ];
  const index = {
    schema: 1, id, created: new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    kind: o.kind ?? 'bug', level: o.level ?? 'standard', title: o.title ?? 'Map marker stops',
    description: o.description ?? 'It stopped turning while sailing.', crash: o.crash ?? null,
    app: { version: '0.1.0-beta.10', official: true, source: o.source ?? 'Watchkeeper window' },
    files: texts.map(f => ({ name: f.name, bytes: (f.data ?? enc.encode(f.text)).length, sha256: sha(f.data ?? enc.encode(f.text)) })),
    ...(o.shots ? { screenshots: o.shots.map((b, i) => ({ name: `screenshot-${i + 1}.jpg`, bytes: b.length, sha256: sha(b),
      width: jpegSize(b).width, height: jpegSize(b).height })) } : {}),
    ...(o.extra ?? {}),
  };
  const json = o.json ?? JSON.stringify(o.mutateIndex ? o.mutateIndex(index) ?? index : index);
  const bytes = zip([{ name: 'report.json', data: json }, ...texts.map(f => ({ name: f.name, data: f.data ?? f.text, method: f.method }))]);
  return { id, bytes, sha: sha(bytes), index };
}

export function request(r, o = {}) {
  const headers = {
    'content-type': 'application/zip', 'content-length': String(o.length ?? r.bytes.length),
    'watchkeeper-protocol': '1', 'watchkeeper-report-id': r.id, 'watchkeeper-report-sha256': r.sha,
    'watchkeeper-client': 'app/0.1.0-beta.10', 'cf-connecting-ip': o.ip ?? '203.0.113.7', ...(o.headers ?? {}),
  };
  for (const k of Object.keys(headers)) if (headers[k] === null) delete headers[k];
  return new Request(o.url ?? 'https://relay.test/v1/reports', { method: o.method ?? 'POST', headers,
    body: o.method === 'GET' ? undefined : (o.body ?? r.bytes), duplex: 'half' });
}

// ---- JPEG with a real segment layout (not decodable pixels: the relay never decodes) ----
// o: width, height, size (total bytes), segments to add (e.g. {marker:0xe1, data:'Exif\0\0'}), sof (0xc0 default), jfif (true)
export function jpeg(o = {}) {
  const w = o.width ?? 1280, h = o.height ?? 720;
  const seg = (m, data) => { const d = Buffer.from(data); const b = Buffer.alloc(4 + d.length); b[0] = 0xff; b[1] = m; b.writeUInt16BE(d.length + 2, 2); d.copy(b, 4); return b; };
  const parts = [Buffer.from([0xff, 0xd8])];
  if (o.jfif !== false) parts.push(seg(0xe0, Buffer.from([0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 96, 0, 96, 0, 0])));
  for (const x of o.segments ?? []) parts.push(seg(x.marker, typeof x.data === 'string' ? Buffer.from(x.data, 'binary') : x.data));
  parts.push(seg(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)])));
  parts.push(seg(0xdb, Buffer.concat([Buffer.from([1]), Buffer.alloc(64, 1)])));
  const sof = Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  parts.push(seg(o.sof ?? 0xc0, sof));
  parts.push(seg(0xc4, Buffer.concat([Buffer.from([0]), Buffer.alloc(16, 0), Buffer.alloc(0)])));
  parts.push(seg(0xc4, Buffer.concat([Buffer.from([0x10]), Buffer.alloc(16, 0)])));
  parts.push(seg(0xda, Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])));
  const head = Buffer.concat(parts);
  const bodyLen = Math.max(16, (o.size ?? 40000) - head.length - 2);
  const body = crypto.randomBytes(bodyLen);
  for (let i = 0; i < body.length; i++) if (body[i] === 0xff) body[i] = 0xfe;   // No markers inside the data.
  return new Uint8Array(Buffer.concat([head, body, Buffer.from([0xff, 0xd9])]));
}
export function jpegSize(b) {
  for (let p = 2; p + 9 < b.length;) {
    const m = b[p + 1], len = (b[p + 2] << 8) | b[p + 3];
    if (m >= 0xc0 && m <= 0xc3) return { height: (b[p + 5] << 8) | b[p + 6], width: (b[p + 7] << 8) | b[p + 8] };
    if (m === 0xda) break;
    p += 2 + len;
  }
  return { width: 0, height: 0 };
}
export function shotRequest(id, n, bytes, token, o = {}) {
  const headers = {
    'content-type': 'image/jpeg', 'content-length': String(o.length ?? bytes.length), 'watchkeeper-protocol': '1',
    'watchkeeper-report-id': o.id ?? id, 'watchkeeper-screenshot': String(o.n ?? n),
    'watchkeeper-upload-token': token, 'watchkeeper-screenshot-sha256': o.sha ?? sha(bytes),
    'watchkeeper-client': 'app/0.1.0-beta.10', 'cf-connecting-ip': o.ip ?? '203.0.113.7', ...(o.headers ?? {}),
  };
  for (const k of Object.keys(headers)) if (headers[k] === null) delete headers[k];
  return new Request(`https://relay.test${o.path ?? '/v1/screenshots'}`, { method: 'POST', headers, body: o.body ?? bytes, duplex: 'half' });
}
