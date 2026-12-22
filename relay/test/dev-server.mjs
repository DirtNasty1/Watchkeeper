// SPDX-License-Identifier: GPL-3.0-or-later
// Local relay for client tests: the real relay code over node:http, with a
// simulated Discord. Nothing leaves 127.0.0.1.
//   node relay/test/dev-server.mjs <out-folder>
// Prints one JSON line: {"relay":"http://127.0.0.1:<port>/v1/reports","control":<port>}
// Control (separate port, so it never counts as a client connection):
//   GET  /connections  connections the relay port has accepted
//   GET  /messages     posted reports (kind, content, optional embeds, file name, SHA-256, size)
//   POST /script       queue a Discord behaviour, e.g. {"status":500,"save":true}
//   POST /env          override relay variables, e.g. {"RELAY_ENABLED":"false"}
//   POST /clock        move the relay's clock, e.g. {"offset":3660000} (ms)
//   POST /stop
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { handle } from '../src/relay.js';
import { gate, discord, sha } from './fake.mjs';

const out = path.resolve(process.argv[2] || 'relay-dev-out');
fs.mkdirSync(out, { recursive: true });
const D = await discord();
const hooks = { bug: D.add(), crash: D.add(), suggestion: D.add() };
const kindOf = Object.fromEntries(Object.entries(hooks).map(([k, v]) => [v.id, k]));
const g = gate();
const env = { RELAY_ENABLED: 'true', ALLOW_TEST_DISCORD: 'true', SOURCE_HASH_KEY: crypto.randomBytes(32).toString('hex'),
  DISCORD_WEBHOOK_BUG: hooks.bug.url, DISCORD_WEBHOOK_CRASH: hooks.crash.url, DISCORD_WEBHOOK_FEATURE: hooks.suggestion.url,
  DISCORD_TIMEOUT_MS: '2000' };
let connections = 0, offset = 0;

const relay = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    headers.set('cf-connecting-ip', req.socket.remoteAddress || '127.0.0.1');
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks);
    const r = await handle(new Request('http://127.0.0.1' + req.url, { method: req.method, headers, body }), env,
      { gate: () => g.stub, now: () => Date.now() + offset, log: c => console.error('relay ' + c) });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { res.writeHead(500); res.end(); console.error(e); }
});
relay.on('connection', () => connections++);
await new Promise(r => relay.listen(0, '127.0.0.1', r));

const control = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const send = d => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
  if (req.url === '/connections') return send({ connections });
  if (req.url === '/messages') return send([...D.messages.values()].map(m => {
    if (m.file) fs.writeFileSync(path.join(out, m.filename), m.file);
    return { kind: kindOf[m.hook], content: m.content, embeds: m.payload.embeds, filename: m.filename, type: m.type ?? null, sha256: m.file ? sha(m.file) : null, size: m.file?.length ?? 0 };
  }));
  if (req.url === '/script' && req.method === 'POST') { D.script.push(JSON.parse(Buffer.concat(chunks))); return send({ ok: true }); }
  if (req.url === '/clock' && req.method === 'POST') { offset = Number(JSON.parse(Buffer.concat(chunks)).offset) || 0; return send({ ok: true }); }
  if (req.url === '/env' && req.method === 'POST') { Object.assign(env, JSON.parse(Buffer.concat(chunks))); return send({ ok: true }); }
  if (req.url === '/stop') { send({ ok: true }); relay.close(); control.close(); await D.close(); process.exit(0); }
  res.writeHead(404); res.end();
});
await new Promise(r => control.listen(0, '127.0.0.1', r));
console.log(JSON.stringify({ relay: `http://127.0.0.1:${relay.address().port}/v1/reports`, control: control.address().port }));
