// SPDX-License-Identifier: GPL-3.0-or-later
// Relay tests: run with `node relay/test/test-relay.mjs`. Everything is
// local: storage is node:sqlite and Discord is a simulated server on
// 127.0.0.1. No real webhook or Cloudflare account is used.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { handle, scheduled, sourceKey } from '../src/relay.js';
import { config, retentionTest, retentionMs } from '../src/config.js';
import { checkReport, plain, message } from '../src/report.js';
import { readDirectory, Rejected } from '../src/zip.js';
import { hookUrl } from '../src/discord.js';
import { gate, discord, report, request, zip, sha, reportId, jpeg, shotRequest, storage } from './fake.mjs';
import { checkJpeg } from '../src/image.js';
import { GateCore } from '../src/gate.js';

let checks = 0, failures = 0;
const ok = (cond, label) => { checks++; if (!cond) { failures++; console.error('FAIL ' + label); } };
const eq = (a, b, label) => ok(a === b, `${label}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const D = await discord();
const T0 = Date.parse('2026-12-18T12:00:00Z');
const DAY = 86400000;

function setup(over = {}, gopt = {}) {
  const hooks = { bug: D.add(), crash: D.add(), suggestion: D.add() };
  const g = gate(gopt);
  const s = { t: T0, logs: [], hooks, g };
  s.env = { RELAY_ENABLED: 'true', ALLOW_TEST_DISCORD: 'true', SOURCE_HASH_KEY: crypto.randomBytes(32).toString('hex'),
    DISCORD_WEBHOOK_BUG: hooks.bug.url, DISCORD_WEBHOOK_CRASH: hooks.crash.url, DISCORD_WEBHOOK_FEATURE: hooks.suggestion.url,
    DISCORD_TIMEOUT_MS: '1000', ...over };
  s.deps = { gate: () => g.stub, now: () => s.t, log: c => s.logs.push(c) };
  s.send = async (r, o) => { const res = await handle(request(r, o), s.env, s.deps); return { status: res.status, headers: res.headers, ...(await res.json()) }; };
  s.posted = hook => [...D.messages.values()].filter(m => m.hook === hooks[hook].id);
  s.run = () => scheduled(s.env, s.deps);
  return s;
}

// ---------------- Delivery ----------------
test('delivers the exact bytes to the right channel', async () => {
  const s = setup();
  for (const kind of ['bug', 'crash', 'suggestion']) {
    const r = report(s.t, { kind, title: kind === 'crash' ? '' : 'T', description: kind === 'crash' ? '' : 'D' });
    const res = await s.send(r, { ip: '198.51.100.' + kind.length });
    eq(res.status, 200, kind + ' status'); eq(res.result, 'delivered', kind + ' result'); eq(res.reportId, r.id, kind + ' id');
    const m = s.posted(kind);
    eq(m.length, 1, kind + ' one message');
    ok(Buffer.compare(m[0].file, Buffer.from(r.bytes)) === 0, kind + ' attachment byte-identical');
    eq(sha(m[0].file), r.sha, kind + ' attachment hash');
    eq(m[0].filename, `Watchkeeper-Report-${r.id}.zip`, kind + ' file name has the ID');
    ok(m[0].content.includes(r.id), kind + ' message has the ID');
    eq(JSON.stringify(m[0].payload.allowed_mentions), '{"parse":[]}', kind + ' mentions off');
    eq(m[0].payload.flags, 4 | 4096, kind + ' embeds and notifications suppressed');
  }
  for (const other of ['crash', 'suggestion']) eq(s.posted(other).length, 1, 'no cross-posting ' + other);
});

test('player text cannot ping, link or format', async () => {
  const s = setup();
  const r = report(s.t, { title: '@everyone <@&123> **bold**', description: 'see https://evil.example and @here\n# Heading\n> quote' });
  eq((await s.send(r)).result, 'delivered', 'delivered');
  const c = s.posted('bug')[0].content;
  ok(!/@everyone|@here/.test(c), 'no live @everyone/@here');
  ok(c.includes('@\u200beveryone'), '@everyone broken');
  ok(!c.includes('https://evil'), 'link broken');
  ok(c.includes('\\*\\*bold\\*\\*'), 'markdown escaped');
  ok(c.includes('\\# Heading') && c.includes('\\> quote'), 'line markers escaped');
  ok(!/<@&123>/.test(c), 'role mention escaped');
  ok(c.length <= 2000, 'within Discord limit');
  ok(plain('x'.repeat(5000), 1200).length <= 1200, 'description cut');
});

test('duplicates: same report, same ID, and independent reports', async () => {
  const s = setup();
  const r = report(s.t);
  eq((await s.send(r)).result, 'delivered', 'first');
  const again = await s.send(r);
  eq(again.result, 'duplicate', 'same bytes again'); eq(again.status, 200, 'duplicate is not an error');
  // Same ID with other bytes (e.g. tampered): still one report.
  const sameId = report(s.t, { id: r.id, description: 'changed' });
  eq((await s.send(sameId, { ip: '198.51.100.9' })).result, 'duplicate', 'same ID other bytes');
  eq(s.posted('bug').length, 1, 'posted once');
  // Two players, same bug, same words: different IDs and bytes, both posted.
  const p1 = report(s.t, { title: 'Map marker stops', description: 'Same words' });
  const p2 = report(s.t, { title: 'Map marker stops', description: 'Same words' });
  eq((await s.send(p1, { ip: '192.0.2.1' })).result, 'delivered', 'player 1');
  eq((await s.send(p2, { ip: '192.0.2.2' })).result, 'delivered', 'player 2');
  eq(s.posted('bug').length, 3, 'independent reports kept');
  // After the duplicate window the record is gone.
  s.t += 8 * DAY;
  await s.run();
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM reports WHERE id=?', r.id).n, 0, 'duplicate record expires after 7 days');
});

// ---------------- Text-only feature requests ----------------
function idea(body = { title: 'Route planner', details: 'Remember my waypoints.' }) {
  const bytes = Buffer.from(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  return { id: reportId(T0), bytes, sha: sha(bytes) };
}
function sendIdea(s, r, headers = {}, options = {}) {
  return s.send(r, { ...options, headers: { 'content-type': 'application/json', ...headers } });
}

test('JSON suggestions: only the two requested strings reach the private feature channel', async () => {
  const s = setup(), r = idea({ title: 'Route planner', details: 'Distance: 8 km\r\n\tNext: "Lazarus" 🧭' });
  const res = await sendIdea(s, r, { 'content-type': 'application/json; charset=utf-8' });
  eq(res.result, 'delivered', 'text delivered'); eq(res.reportId, r.id, 'ID in reply');
  eq(res.protocol, 1, 'same protocol');
  const m = s.posted('suggestion')[0];
  eq(s.posted('bug').length + s.posted('crash').length, 0, 'only the feature webhook');
  eq(m.file, null, 'no file'); eq(m.filename, null, 'no attachment name');
  assert.deepEqual(m.payload, {
    content: '**Feature request ' + r.id + '**', flags: 4096, allowed_mentions: { parse: [] },
    embeds: [{ description: '```\nRoute planner\n\nDistance: 8 km\n\tNext: "Lazarus" 🧭\n```' }],
  });
  const repeat = await sendIdea(s, r);
  eq(repeat.result, 'duplicate', 'retry deduplicated');
  const changed = { ...idea(), id: r.id };
  eq((await sendIdea(s, changed)).result, 'rejected', 'a reused ID must not claim delivery of different text');
  eq(s.posted('suggestion').length, 1, 'sent once');
  for (const response of [res, repeat]) ok(!('screenshotTokens' in response || 'tokenExpiresInSeconds' in response), 'no tokens');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM shots').n, 0, 'no screenshot records');
  ok(!s.g.calls.includes('tokens'), 'no token requests');
  const image = await handle(shotRequest(r.id, 1, jpeg(), 'x'.repeat(43)), s.env, s.deps);
  eq((await image.json()).code, 'token', 'cannot attach an image later');
  const stored = ['counters','sources','reports','deliveries','shots','meta'].map(t => s.g.core.rows('SELECT * FROM ' + t));
  ok(!/Route planner|Lazarus|203\.0\.113\.7/.test(JSON.stringify([s.logs, stored, res, repeat])), 'no user text or address stored or echoed');
  s.t += 90 * DAY - 1;
  eq((await s.run()).deleted, 0, 'retained before deadline');
  s.t++;
  eq((await s.run()).deleted, 1, 'text follows normal retention');
  eq(s.posted('suggestion').length, 0, 'text deleted');
});

test('JSON suggestions: identical ideas from two players keep separate IDs', async () => {
  const s = setup(), first = idea(), second = idea();
  eq((await sendIdea(s, first)).result, 'delivered', 'first suggestion');
  eq((await sendIdea(s, second, {}, { ip: '192.0.2.2' })).result, 'delivered', 'independent suggestion');
  eq((await sendIdea(s, second)).result, 'duplicate', 'retry of the second suggestion');
  eq(s.posted('suggestion').length, 2, 'two distinct receipts');
});

test('JSON suggestions: full text fits even when every UTF-16 unit needs escaping', async () => {
  const s = setup();
  const title = 'A'.repeat(100), details = '🧭'.repeat(1500);
  const raw = '{"details":"' + '\\ud83e\\udded'.repeat(1500) + '","title":"' + '\\u0041'.repeat(100) + '"}';
  eq((await sendIdea(s, idea(raw))).result, 'delivered', 'max lengths, escaped bytes');
  const m = s.posted('suggestion')[0];
  eq(m.payload.embeds[0].description, '```\n' + title + '\n\n' + details + '\n```', 'no clipping');
  const attack = idea({ title: '``` @everyone', details: '\n```\n# Heading\n@here <@&123> [masked](https://example.invalid)\n' + '`'.repeat(2900) });
  eq((await sendIdea(s, attack)).result, 'delivered', 'punctuation handled safely');
  const p = s.posted('suggestion')[1].payload;
  const d = p.embeds[0].description;
  ok(d.startsWith('```\n') && d.endsWith('\n```') && !/[`@]/.test(d.slice(4,-4)), 'no player-controlled fence or mentions');
  ok(d.length <= 4096 && p.content.length <= 2000, 'within Discord limits');
  assert.deepEqual(p.allowed_mentions, { parse: [] });
});

test('JSON suggestions: reject malformed bytes, duplicate or extra keys and invalid text', async () => {
  const s = setup({ SOURCE_ATTEMPTS_HOUR: '100' });
  const good = { title: 'A', details: 'B' };
  const bad = [null, [], [good], true, 2, '{}', '{', JSON.stringify(good) + ' {}', '\ufeff' + JSON.stringify(good),
    Buffer.concat([Buffer.from('{"title":"A","details":"'), Buffer.from([0xc0,0xaf]), Buffer.from('"}')]),
    '{"title":"A","details":"B","title":"C"}', '{"title":"A","deta\\u0069ls":"B","details":"C"}',
    { title: 'A' }, { details: 'B' }, { title: 'A', description: 'B' }, { ...good, kind: 'bug' },
    { ...good, screenshots: [] }, { ...good, files: [] }, { ...good, client: {} }, { ...good, ['__proto__']: null },
    ...[null, 5, ['a'], {}, '', ' ', '\n', 'x\nY', 'x\r', 'x\t', 'x\u2028y', 'x\u2029y', 'x'.repeat(101)]
      .map(title => ({ ...good, title })),
    ...[null, false, ['b'], {}, '', '\r\n \t', '\u200b', 'y\0', 'y\x1f', 'y\x7f', 'y\x85', 'y\u202e', 'y\ud800', 'y'.repeat(3001)]
      .map(details => ({ ...good, details }))];
  for (const [i, input] of bad.entries()) eq((await sendIdea(s, idea(input))).status, 400, 'reject invalid body ' + i);
  eq(s.g.calls.filter(c => c === 'admit').length, bad.length, 'malformed requests still count');
  ok(!s.g.calls.includes('reserve'), 'no claim for malformed suggestions');
  eq(s.posted('suggestion').length, 0, 'no malformed deliveries');
});

test('JSON suggestions: protocol, MIME, headers, hash, stream and feature gate checks', async () => {
  const s = setup({ PROTOCOLS: '1,2' }), r = idea();
  for (const [headers, status] of [
    [{ 'watchkeeper-protocol': '2' }, 426], [{ 'watchkeeper-protocol': '01' }, 426],
    [{ 'watchkeeper-client': null }, 400], [{ 'watchkeeper-report-id': 'invalid' }, 400],
    [{ 'watchkeeper-report-sha256': null }, 400], [{ 'watchkeeper-report-sha256': 'f'.repeat(64) }, 400],
    [{ 'content-type': 'application/json; charset=utf-16' }, 415], [{ 'content-type': 'text/plain' }, 415],
    [{ 'content-encoding': 'gzip' }, 415], [{ 'watchkeeper-screenshot': '1' }, 415],
    [{ 'watchkeeper-upload-token': 'x'.repeat(43) }, 415], [{ 'content-length': null }, 411],
    [{ 'transfer-encoding': 'chunked' }, 411], [{ 'content-length': '20481' }, 413],
    [{ 'content-length': String(r.bytes.length - 1) }, 400],
  ]) eq((await sendIdea(s, r, headers)).status, status, 'reject ' + JSON.stringify(headers));
  eq((await sendIdea(s, r, {}, { url: 'https://relay.test/v1/screenshots' })).status, 415, 'wrong route');
  eq((await sendIdea(s, report(T0, { kind: 'suggestion' }))).status, 400, 'no ZIP as JSON');
  eq((await s.send(r)).status, 400, 'no JSON as ZIP');
  eq((await sendIdea(setup({ MAX_UPLOAD_BYTES: 1024 }), idea({ title: 'A', details: 'B'.repeat(1024) }))).status, 413, 'configured byte cap');
  eq((await sendIdea(setup({ RELAY_ENABLED: 'false' }), r)).result, 'disabled', 'emergency off');
  eq((await sendIdea(setup({ DISCORD_WEBHOOK_FEATURE: undefined }), r)).result, 'unavailable', 'no fallback to bugs');
  eq((await sendIdea(setup({}, { fail: name => name === 'reserve' }), r)).code, 'gate', 'storage fails closed');
  eq(s.posted('suggestion').length, 0, 'no delivery');
});

test('JSON suggestions: normalized Discord replies still deduplicate and expire', async () => {
  for (const transformReply of [
    m => ({ ...m, embeds: [{ description: m.embeds[0].description.replace('planner', 'Planner') }] }),
    m => ({ ...m, content: m.content.replaceAll('*', '') }),
    m => ({ id: m.id }),
  ]) {
    const s = setup(), r = idea();
    const results = [];
    for (let i = 0; i < 3; i++) {
      const step = { transformReply };
      D.script.push(step);
      results.push((await sendIdea(s, r)).result);
      if (D.script[0] === step) D.script.shift(); // duplicate never reached Discord
    }
    eq(results.join(), 'delivered,duplicate,duplicate', 'acknowledge and deduplicate by ID');
    eq(s.posted('suggestion').length, 1, 'only one delivery after three tries');
    s.t += 90 * DAY - 1;
    eq((await s.run()).deleted, 0, 'keep message until retention deadline');
    s.t++;
    eq((await s.run()).deleted, 1, 'delete the acknowledged message at 90 days');
    s.t += DAY;
    eq(s.posted('suggestion').length, 0, 'no abandoned messages after 91 days');
  }
});

test('JSON suggestions: invalid or missing Discord message IDs never confirm delivery', async () => {
  for (const id of [undefined, 'bad', '000000000000000000', 123456789012345678, ['123456789012345678'], '18446744073709551616']) {
    const s = setup();
    D.script.push({ status: 200, body: { id } });
    eq((await sendIdea(s, idea())).result, 'uncertain', 'cannot track malformed ID');
  }
});

test('JSON suggestions: shared limits with ZIPs and uncertain webhook responses', async () => {
  const s = setup({ DAILY_LIMIT_FEATURE: '1' });
  eq((await sendIdea(s, idea())).result, 'delivered', 'text first');
  eq((await s.send(report(T0, { kind: 'suggestion' }))).result, 'limited', 'legacy feature ZIP shares cap');
  eq((await sendIdea(s, idea({ title: 'More', details: 'B' }))).status, 429, 'feature cap');
  const a = setup({ SOURCE_ATTEMPTS_HOUR: '1' });
  eq((await sendIdea(a, idea('{}'))).result, 'rejected', 'invalid text attempt');
  eq((await sendIdea(a, idea())).code, 'source', 'attempt counted');
  const b = setup({ SOURCE_HOUR: '1' });
  eq((await b.send(report(T0))).result, 'delivered', 'legacy bug delivered');
  eq((await sendIdea(b, idea())).code, 'source', 'shared source limit');
  const c = setup(), r = idea();
  D.script.push({ status: 200, body: { attachments: [] } });
  eq((await sendIdea(c, r)).result, 'uncertain', 'malformed reply cannot prove delivery');
  eq((await sendIdea(c, r)).result, 'delivered', 'retry');
  ok(c.posted('suggestion')[0].content.includes('(resent)'), 'retry marked');
});

// ---------------- Concurrency ----------------
test('concurrent copies of one report post once', async () => {
  const s = setup();
  const r = report(s.t);
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => s.send(r, { ip: '203.0.113.' + (i + 1) })));
  eq(results.filter(x => x.result === 'delivered').length, 1, 'one delivered');
  ok(results.every(x => ['delivered', 'pending', 'duplicate'].includes(x.result)), 'others pending or duplicate');
  eq(s.posted('bug').length, 1, 'one Discord message');
  const p = results.find(x => x.result === 'pending');
  if (p) { eq(p.status, 409, 'pending status'); ok(p.retryAfterSeconds > 0, 'pending retry time'); }
});

test('concurrent different reports never exceed the daily cap', async () => {
  const s = setup({ DAILY_LIMIT: '5', DAILY_LIMIT_BUG: '5' });
  const rs = Array.from({ length: 20 }, () => report(s.t));
  const results = await Promise.all(rs.map((r, i) => s.send(r, { ip: '10.0.' + Math.floor(i / 200) + '.' + i })));
  eq(results.filter(x => x.result === 'delivered').length, 5, 'exactly 5 delivered');
  eq(s.posted('bug').length, 5, 'exactly 5 posted');
  const limited = results.filter(x => x.result === 'limited');
  eq(limited.length, 15, 'rest limited');
  ok(limited.every(x => x.status === 429 && x.code === 'daily' && x.retryAfterSeconds > 0), 'daily limit answer');
  eq(limited[0].headers.get('retry-after'), String(limited[0].retryAfterSeconds), 'Retry-After header');
});

test('per-kind caps and global cap', async () => {
  const s = setup({ DAILY_LIMIT: '4', DAILY_LIMIT_FEATURE: '1' });
  const f = () => report(s.t, { kind: 'suggestion' });
  eq((await s.send(f(), { ip: '1.1.1.1' })).result, 'delivered', 'feature 1');
  eq((await s.send(f(), { ip: '1.1.1.2' })).result, 'limited', 'feature cap');
  for (let i = 0; i < 3; i++) eq((await s.send(report(s.t), { ip: '2.2.2.' + i })).result, 'delivered', 'bug ' + i);
  eq((await s.send(report(s.t, { kind: 'crash', title: '', description: '' }), { ip: '3.3.3.3' })).result, 'limited', 'global cap');
  s.t += DAY;
  eq((await s.send(report(s.t), { ip: '4.4.4.4' })).result, 'delivered', 'resets next UTC day');
});

// ---------------- Per-source limits ----------------
test('per-source delivered and attempt limits', async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) eq((await s.send(report(s.t))).result, 'delivered', 'source report ' + i);
  const fourth = await s.send(report(s.t));
  eq(fourth.result, 'limited', '4th in an hour'); eq(fourth.code, 'source', 'source scope'); eq(fourth.status, 429, '429');
  ok(fourth.retryAfterSeconds > 0 && fourth.retryAfterSeconds <= 3600, 'retry within the hour');
  eq((await s.send(report(s.t), { ip: '203.0.113.8' })).result, 'delivered', 'other source unaffected');
  s.t += 3601000;
  eq((await s.send(report(s.t))).result, 'delivered', 'next hour');
  // Attempts: 16 per hour, rejected ones included.
  const s2 = setup();
  const bad = report(s2.t);
  for (let i = 0; i < 16; i++) eq((await s2.send(bad, { headers: { 'watchkeeper-report-sha256': 'a'.repeat(64) } })).result, 'rejected', 'bad ' + i);
  const blocked = await s2.send(report(s2.t));
  eq(blocked.result, 'limited', 'attempt limit'); eq(blocked.code, 'source', 'attempt scope');
  const rows = s2.g.core.one("SELECT COUNT(*) AS n FROM sources WHERE type='attempt'").n;
  for (let i = 0; i < 20; i++) await s2.send(report(s2.t));
  eq(s2.g.core.one("SELECT COUNT(*) AS n FROM sources WHERE type='attempt'").n, rows, 'blocked attempts add no rows');
});

test('source key: hashed, grouped by /64, rotated daily', async () => {
  const k = 'k'.repeat(40);
  const a = await sourceKey('2001:db8:1:2:aaaa::1', k, T0), b = await sourceKey('2001:0db8:0001:0002:bbbb:0:0:9', k, T0);
  eq(a, b, 'same /64 same key');
  ok(a !== await sourceKey('2001:db8:1:3::1', k, T0), 'other /64 differs');
  ok(a !== await sourceKey('2001:db8:1:2::1', k, T0 + DAY), 'changes next day');
  ok(/^[0-9a-f]{32}$/.test(a), '16-byte hex');
  const s = setup();
  await s.send(report(s.t), { ip: '203.0.113.77' });
  const dump = JSON.stringify(['counters', 'sources', 'reports', 'deliveries', 'meta'].map(t => s.g.core.rows('SELECT * FROM ' + t)));
  ok(!dump.includes('203.0.113.77'), 'no IP stored');
  ok(!dump.includes('Map marker'), 'no report text stored');
});

// ---------------- Headers ----------------
test('header checks', async () => {
  const s = setup();
  const r = report(s.t);
  const cases = [
    [{ url: 'https://relay.test/v1/other' }, 404, 'rejected'],
    [{ method: 'GET' }, 405, 'rejected'],
    [{ headers: { 'watchkeeper-protocol': '2' } }, 426, 'unsupported'],
    [{ headers: { 'watchkeeper-protocol': null } }, 426, 'unsupported'],
    [{ headers: { 'watchkeeper-report-id': 'WK-123' } }, 400, 'rejected'],
    [{ headers: { 'content-type': 'application/octet-stream' } }, 415, 'rejected'],
    [{ headers: { 'content-length': null } }, 411, 'rejected'],
    [{ length: 0, body: new Uint8Array(0) }, 411, 'rejected'],
    [{ length: 2097153, body: new Uint8Array(10) }, 413, 'too-large'],
    [{ headers: { 'watchkeeper-report-sha256': 'XYZ' } }, 400, 'rejected'],
    [{ headers: { 'watchkeeper-client': 'curl/8' } }, 400, 'rejected'],
    [{ length: r.bytes.length + 5 }, 400, 'rejected'],
    [{ headers: { 'watchkeeper-report-sha256': 'b'.repeat(64) } }, 400, 'rejected'],
  ];
  for (const [o, status, result] of cases) {
    const res = await s.send(r, { ip: '100.64.0.' + cases.indexOf(o), ...o });
    eq(res.status, status, JSON.stringify(o).slice(0, 80)); eq(res.result, result, 'result ' + status);
    eq(res.protocol, 1, 'protocol field');
  }
  eq(s.posted('bug').length, 0, 'nothing posted');
  const s2 = setup({ PROTOCOLS: '1,2' });
  eq((await s2.send(r, { headers: { 'watchkeeper-protocol': '2' } })).status, 200, 'protocol list configurable');
});

test('fails closed without configuration', async () => {
  for (const [over, code] of [[{ RELAY_ENABLED: undefined }, null], [{ RELAY_ENABLED: 'false' }, null],
    [{ SOURCE_HASH_KEY: undefined }, 'config'], [{ DISCORD_WEBHOOK_BUG: undefined }, 'config'],
    [{ DISCORD_WEBHOOK_BUG: 'https://example.com/api/webhooks/1/2' }, 'config'],
    [{ ALLOW_TEST_DISCORD: undefined }, 'config']]) {
    const s = setup(over);
    const res = await s.send(report(s.t));
    eq(res.status, 503, 'closed ' + JSON.stringify(over)); eq(res.code, code, 'code ' + JSON.stringify(over));
    ok(res.result === 'disabled' || res.result === 'unavailable', 'unavailable result');
  }
  const cfg = config({});
  eq(hookUrl('http://127.0.0.1:9/api/webhooks/123456789012345678/' + 'a'.repeat(68), cfg), null, 'test Discord refused by default');
  ok(hookUrl('https://discord.com/api/webhooks/123456789012345678/' + 'a'.repeat(68), cfg), 'real webhook form accepted');
  eq(hookUrl('https://discord.com.evil.example/api/webhooks/123456789012345678/' + 'a'.repeat(68), cfg), null, 'lookalike host refused');
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  ok(!/ALLOW_TEST_DISCORD|DISCORD_API/.test(toml), 'wrangler.toml never allows a test Discord');
  ok(!/discord(app)?\.com\/api\/webhooks/.test(toml), 'no webhook in wrangler.toml');
  ok(/invocation_logs\s*=\s*false/.test(toml), 'invocation logs off');
  ok(/RELAY_ENABLED = "false"/.test(toml), 'ships switched off');
});

test('config ceilings', () => {
  const c = config({ MAX_UPLOAD_BYTES: '999999999', DAILY_LIMIT: '-5', TEXT_MAX_ENTRIES: '1.5', IMAGE_MAX_COUNT: '50', PROTOCOLS: 'x, 99' });
  eq(c.MAX_UPLOAD_BYTES, 9 * 1048576, 'upload clamped');
  eq(config({}).MAX_UPLOAD_BYTES, 524288, 'default upload limit is 512 KiB');
  eq(c.DAILY_LIMIT, 150, 'negative ignored');
  eq(c.TEXT_MAX_ENTRIES, 24, 'fraction ignored');
  eq(c.IMAGE_MAX_COUNT, 5, 'images clamped');
  eq(JSON.stringify(c.PROTOCOLS), '[1]', 'bad protocols fall back');
  eq(c.ENABLED, false, 'off unless "true"');
});

// ---------------- ZIP and report.json ----------------
const cfg = config({});
async function rejects(bytes, id, code, label, c = cfg, now = T0) {
  try { await checkReport(bytes, id, c, now); ok(false, label + ' accepted'); }
  catch (e) { ok(e instanceof Rejected, label + ' threw ' + e); if (code) eq(e.code, code, label); }
}
const patch = (bytes, at, fn) => { const b = Buffer.from(bytes); fn(b, at); return new Uint8Array(b); };
const central = b => Buffer.from(b).readUInt32LE(b.length - 6);

test('ZIP structure', async () => {
  const r = report(T0);
  const info = await checkReport(r.bytes, r.id, cfg, T0);
  eq(info.kind, 'bug', 'valid report'); eq(info.files, 4, 'entries');
  await rejects(r.bytes.subarray(0, r.bytes.length - 1), r.id, 'zip-end', 'truncated');
  await rejects(new Uint8Array([...r.bytes, 0, 0]), r.id, 'zip-end', 'trailing bytes');
  await rejects(patch(r.bytes, r.bytes.length - 2, (b, a) => b.writeUInt16LE(3, a)), r.id, 'zip-end', 'comment length');
  await rejects(patch(r.bytes, r.bytes.length - 12, (b, a) => b.writeUInt16LE(0xffff, a)), r.id, null, 'zip64 count');
  const cd = central(r.bytes);
  await rejects(patch(r.bytes, cd + 8, (b, a) => b.writeUInt16LE(1, a)), r.id, 'zip-flags', 'encrypted');
  await rejects(patch(r.bytes, cd + 8, (b, a) => b.writeUInt16LE(8, a)), r.id, 'zip-flags', 'data descriptor');
  await rejects(patch(r.bytes, cd + 10, (b, a) => b.writeUInt16LE(14, a)), r.id, 'zip-method', 'LZMA');
  await rejects(patch(r.bytes, cd + 6, (b, a) => b.writeUInt16LE(45, a)), r.id, 'zip-version', 'needs ZIP64');
  await rejects(patch(r.bytes, cd + 16, (b, a) => b.writeUInt32LE(1, a)), r.id, 'zip-local-mismatch', 'CRC differs from local');
  await rejects(patch(r.bytes, cd + 42, (b, a) => b.writeUInt32LE(1, a)), r.id, 'zip-layout', 'offset gap');
  await rejects(patch(r.bytes, 0, (b) => b.writeUInt32LE(0x04034b51, 0)), r.id, 'zip-layout', 'bad local signature');
  await rejects(new Uint8Array(30), r.id, 'zip-end', 'zeros');
  await rejects(new Uint8Array(0), r.id, 'zip-short', 'empty');
  // Overlap: two central entries pointing at the same local header.
  const two = zip([{ name: 'report.json', data: '{}' }, { name: 'report.txt', data: 'x' }]);
  const c2 = central(two);
  const second = c2 + 46 + 'report.json'.length;
  await rejects(patch(two, second + 42, (b, a) => b.writeUInt32LE(0, a)), 'WK-261218-AAAAAA', null, 'overlap');
});

test('ZIP names', async () => {
  const bad = ['../report.txt', '/etc/passwd', 'logs\\startup.log', 'logs/', 'Report.json', 'logs/startup.log ', 'logs/evil.exe',
    'logs/crash-notes.txt', 'screenshots/screenshot-1.png', 'r\u0435port.txt', 'report.txt\u0000'];
  for (const name of bad) {
    const b = zip([{ name: 'report.json', data: '{}' }, { name, data: 'x' }]);
    await rejects(b, 'WK-261218-AAAAAA', 'zip-name', 'name ' + JSON.stringify(name));
  }
  const dup = zip([{ name: 'report.json', data: '{}' }, { name: 'report.txt', data: 'x' }, { name: 'report.txt', data: 'y' }]);
  await rejects(dup, 'WK-261218-AAAAAA', 'zip-duplicate-name', 'duplicate name');
  const first = zip([{ name: 'report.txt', data: 'x' }, { name: 'report.json', data: '{}' }]);
  await rejects(first, 'WK-261218-AAAAAA', 'json-first', 'report.json not first');
  const many = zip([{ name: 'report.json', data: '{}' }, ...Array.from({ length: 24 }, (_, i) =>
    ({ name: `logs/crash-20261218-120000-000-${i}.txt`, data: 'x' }))]);
  await rejects(many, 'WK-261218-AAAAAA', 'zip-count', '25 entries');
  const bin = zip([{ name: 'report.json', data: '{}' }, { name: 'report.txt', data: new Uint8Array([0xff, 0xfe, 0x00]) }]);
  await rejects(bin, 'WK-261218-AAAAAA', 'text-utf8', 'invalid UTF-8');
});

test('ZIP bombs and size lies', async () => {
  const big = new Uint8Array(200 * 1048576);   // 200 MiB of zeros, ~200 KB deflated.
  const bombData = zlib.deflateRawSync(big, { level: 9 });
  const t = performance.now();
  // Declares 1 MiB but holds 200 MiB.
  await rejects(zip([{ name: 'report.json', data: '{}' }, { name: 'diagnostics.txt', data: new Uint8Array(1), compressed: bombData, usize: 1048576, crc: 0 }]),
    'WK-261218-AAAAAA', 'zip-size-lie', 'lying bomb stopped');
  ok(performance.now() - t < 5000, 'stopped quickly');
  // Declares its real size: refused before inflating.
  await rejects(zip([{ name: 'report.json', data: '{}' }, { name: 'diagnostics.txt', data: new Uint8Array(1), compressed: bombData, usize: big.length, crc: 0 }]),
    'WK-261218-AAAAAA', 'text-too-large', 'honest bomb refused');
  // Many entries just under the per-file cap: total cap.
  const mb = 'a'.repeat(1048576);
  await rejects(zip([{ name: 'report.json', data: '{}' }, { name: 'report.txt', data: mb }, { name: 'diagnostics.txt', data: mb },
    { name: 'logs/startup.log', data: mb }, { name: 'logs/UE4SS.log', data: mb }]), 'WK-261218-AAAAAA', 'text-too-large', 'total cap');
  // Declares more than it holds.
  await rejects(zip([{ name: 'report.json', data: '{}' }, { name: 'report.txt', data: 'abc', usize: 10 }]), 'WK-261218-AAAAAA', 'zip-size-lie', 'short data');
  // Junk after the deflate stream.
  const junk = Buffer.concat([zlib.deflateRawSync(Buffer.from('abc')), Buffer.from('JUNK')]);
  await rejects(zip([{ name: 'report.json', data: '{}' }, { name: 'report.txt', data: 'abc', compressed: junk }]), 'WK-261218-AAAAAA', 'zip-data', 'junk after stream');
  // Stored entry with mismatched sizes.
  await rejects(zip([{ name: 'report.json', data: '{}' }, { name: 'report.txt', data: 'abc', method: 0, usize: 4 }]), 'WK-261218-AAAAAA', 'zip-sizes', 'stored sizes');
  // Text limits are configurable separately from images.
  const small = config({ TEXT_MAX_ENTRY_BYTES: '1024' });
  const r = report(T0, { repeat: 40 });
  await rejects(r.bytes, r.id, 'text-too-large', 'configurable text cap', small);
});

// ---------------- Screenshots ----------------
test('text limit: 1.5 MiB unpacked, 512 KiB upload', async () => {
  eq(cfg.TEXT_MAX_TOTAL_BYTES, 1.5 * 1048576, 'default unpacked text limit');
  eq(cfg.MAX_UPLOAD_BYTES, 524288, 'upload limit unchanged');
  const big = 'x'.repeat(800 * 1024);
  const r = report(T0, { files: [{ name: 'report.txt', text: 'x' }, { name: 'diagnostics.txt', text: big }, { name: 'logs/UE4SS.log', text: big }] });
  ok(r.bytes.length < 524288, 'small ZIP');
  await rejects(r.bytes, r.id, 'text-too-large', '1.6 MB of text in a small ZIP');
  const fits = report(T0, { files: [{ name: 'report.txt', text: 'x' }, { name: 'diagnostics.txt', text: big }, { name: 'logs/UE4SS.log', text: 'y'.repeat(700 * 1024) }] });
  eq((await checkReport(fits.bytes, fits.id, cfg, T0)).files, 4, '1.5 MB of text accepted');
  const s = setup();
  const res = await s.send(report(s.t), { length: 524289, body: new Uint8Array(524289) });
  eq(res.status, 413, 'upload over 512 KiB refused before reading');
});

test('JPEG check: format, dimensions, metadata', () => {
  const good = jpeg({ width: 1920, height: 1080 });
  eq(JSON.stringify(checkJpeg(good, cfg)), '{"width":1920,"height":1080}', 'baseline JFIF JPEG accepted');
  const bad = [
    [jpeg({ segments: [{ marker: 0xe1, data: 'Exif\0\0' + 'x'.repeat(40) }] }), 'image-metadata', 'Exif'],
    [jpeg({ segments: [{ marker: 0xe1, data: 'http://ns.adobe.com/xap/1.0/\0<x/>' }] }), 'image-metadata', 'XMP'],
    [jpeg({ segments: [{ marker: 0xe2, data: 'ICC_PROFILE\0' }] }), 'image-metadata', 'ICC profile'],
    [jpeg({ segments: [{ marker: 0xed, data: 'Photoshop 3.0\0' }] }), 'image-metadata', 'IPTC'],
    [jpeg({ segments: [{ marker: 0xfe, data: 'GPS 51.5,-0.1' }] }), 'image-metadata', 'comment'],
    [jpeg({ sof: 0xc2 }), 'image-format', 'progressive'],
    [jpeg({ jfif: false }), 'image-format', 'no JFIF header'],
    [jpeg({ width: 1921, height: 1080 }), 'image-dimensions', 'wider than 1920'],
    [jpeg({ width: 800, height: 2000 }), 'image-dimensions', 'taller than 1920'],
    [jpeg({ width: 8, height: 600 }), 'image-dimensions', 'too narrow'],
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...crypto.randomBytes(500)]), 'image-format', 'PNG'],
    [new Uint8Array(crypto.randomBytes(500)), 'image-format', 'random bytes'],
    [good.slice(0, good.length - 2), 'image-format', 'no end marker'],
    [new Uint8Array([...good.slice(0, 30)]), 'image-format', 'truncated'],
  ];
  for (const [b, code, label] of bad) {
    try { checkJpeg(b, cfg); ok(false, label + ' accepted'); } catch (e) { ok(e instanceof Rejected, label + ' threw ' + e); eq(e.code, code, label); }
  }
  // Random corruption of the header never crashes.
  for (let i = 0; i < 2000; i++) {
    const b = Buffer.from(good); b[2 + Math.floor(Math.random() * 300)] = Math.floor(Math.random() * 256);
    try { checkJpeg(new Uint8Array(b), cfg); } catch (e) { if (!(e instanceof Rejected)) { ok(false, 'JPEG fuzz crashed: ' + e); break; } }
  }
  ok(true, 'JPEG header fuzz');
});

test('report.json screenshot manifest', async () => {
  const shots = [jpeg(), jpeg({ width: 800, height: 600 })];
  const r = report(T0, { shots });
  const c = await checkReport(r.bytes, r.id, cfg, T0);
  eq(c.screenshots.length, 2, 'two declared'); eq(c.screenshots[1].width, 800, 'dimensions read');
  const bad = [
    i => { i.screenshots = [1, 2, 3, 4].map(() => i.screenshots[0]); },
    i => { i.screenshots[0].name = 'screenshot-2.jpg'; },
    i => { i.screenshots[0].name = '../x.jpg'; },
    i => { i.screenshots[0].bytes = 524289; },
    i => { i.screenshots[0].sha256 = 'XYZ'; },
    i => { i.screenshots[1].sha256 = i.screenshots[0].sha256; },
    i => { i.screenshots[0].width = 4000; },
    i => { i.screenshots[0].height = 0; },
    i => { i.screenshots = 'all'; },
  ];
  for (const [k, m] of bad.entries()) {
    const b = report(T0, { shots, mutateIndex: m });
    await rejects(b.bytes, b.id, 'json-screenshots', 'bad manifest ' + k);
  }
  const inZip = report(T0, { files: [{ name: 'report.txt', text: 'x' }, { name: 'screenshots/screenshot-1.jpg', data: shots[0], method: 0 }] });
  await rejects(inZip.bytes, inZip.id, 'zip-name', 'screenshots are never inside the ZIP');
});

function shotSetup(over = {}) {
  const s = setup(over);
  s.shot = async (id, n, bytes, token, o) => { const res = await handle(shotRequest(id, n, bytes, token, o), s.env, s.deps); return { status: res.status, ...(await res.json()) }; };
  return s;
}

// Losing a gate request and losing its reply look the same to the Worker.
// In the second case the SQLite transaction has already completed.
function loseGateCall(s, method, phase) {
  let fired = false;
  s.deps.gate = () => new Proxy(s.g.stub, {
    get(target, name) {
      if (name !== method) return target[name];
      return async args => {
        if (fired) return target[name](args);
        fired = true;
        if (phase === 'after') await target[name](args);
        throw new Error('simulated gate disconnect');
      };
    },
  });
  return () => fired;
}

for (const phase of ['before', 'after']) {
  for (const kind of ['bug', 'crash', 'suggestion', 'image']) {
    test(`delivery: connection lost ${phase} ${kind} commit`, async () => {
      const s = shotSetup(), db = s.g.core, image = kind === 'image';
      const channel = image ? 'bug' : kind;
      const jpg = image ? jpeg() : null;
      const r = kind === 'suggestion' ? idea() : report(T0, { kind: channel, shots: image ? [jpg] : [] });
      const token = image ? (await s.send(r)).screenshotTokens[0].token : null;
      const send = () => image ? s.shot(r.id, 1, jpg, token) : kind === 'suggestion' ? sendIdea(s, r) : s.send(r);
      const failed = loseGateCall(s, image ? 'commitShot' : 'commit', phase);
      const expected = image ? 2 : 1; // A screenshot has its own post in addition to the ZIP.
      eq((await send()).result, 'delivered', 'one temporary failure recovers');
      ok(failed(), 'injected the gate failure');
      eq(db.one('SELECT COUNT(*) AS n FROM deliveries').n, expected, 'all messages tracked before acknowledgement');
      s.t += 121000; // Past the stale reservation window.
      eq((await send()).result, 'duplicate', 'late retry is recognized');
      eq(s.posted(channel).length, expected, 'no Discord repost');
      const day = new Date(T0).toISOString().slice(0, 10);
      eq(db.count(day, 'attempts'), expected + 1, 'only client requests count as attempts');
      eq(db.count(day, 'delivered'), 1, 'one report counted');
      eq(db.count(day, 'delivered:' + channel), 1, 'one delivery for this channel');
      eq(db.count(day, 'images'), image ? 1 : 0, 'image quota counted once');
      eq(db.one("SELECT COUNT(*) AS n FROM sources WHERE type='delivered'").n, 1, 'one source delivery');
      eq(db.one('SELECT tries FROM reports WHERE id=?', r.id).tries, 1, 'one report attempt');
      if (image) {
        const row = db.one('SELECT tries, token FROM shots WHERE report=? AND n=1', r.id);
        eq(row.tries, 1, 'one image attempt');
        eq(row.token, null, 'single-use token spent');
      }
      s.t = T0 + 90 * DAY - 1;
      eq((await s.run()).deleted, 0, 'retention period kept');
      s.t++;
      eq((await s.run()).deleted, expected, 'original deletion deadline kept');
      eq(s.posted(channel).length, 0, 'no untracked copies');
    });
  }
}

for (const phase of ['before', 'after']) {
  for (const outcome of ['failed', 'uncertain']) {
    test(`receipt: disconnect ${phase} saving the ${outcome} result`, async () => {
      for (const kind of ['bug', 'crash', 'suggestion', 'image']) {
        const s = shotSetup(), image = kind === 'image', channel = image ? 'bug' : kind;
        const jpg = jpeg(), r = kind === 'suggestion' ? idea() : report(T0, { kind: channel, shots: image ? [jpg] : [] });
        const token = image ? (await s.send(r)).screenshotTokens[0].token : null;
        const send = () => image ? s.shot(r.id, 1, jpg, token) : kind === 'suggestion' ? sendIdea(s, r) : s.send(r);
        const fired = loseGateCall(s, image ? 'commitShot' : 'commit', phase);
        const uncertain = outcome === 'uncertain', calls = D.log.length;
        D.script.push({ status: uncertain ? 502 : 400 });
        const first = await send();
        ok(fired(), kind + ' simulated a lost write or reply');
        eq(first.result, uncertain ? 'uncertain' : 'unavailable', kind + ' original Discord result');
        eq(D.log.length - calls, 1, kind + ' recovery never posts to Discord');
        eq(s.g.core.one('SELECT state FROM ' + (image ? 'shots' : 'reports')).state, outcome, kind + ' outcome recorded');
        eq(s.g.calls.filter(n => n === 'recoverDelivery').length, 1, kind + ' one recovery RPC');
        s.t += 121000;
        eq((await s.run()).alerted, false, kind + ' no false retention alert');
        eq((await send()).result, 'delivered', kind + ' user can retry');
        eq(s.posted(channel).at(-1)?.content.includes('(resent)'), uncertain, kind + ' correct resend label');
        eq((await send()).result, 'duplicate', kind + ' successful retry deduplicated');
        eq(s.g.core.status({ now: s.t }).pending, image ? 2 : 1, kind + ' only successful posts tracked');
      }
    });
  }
}

test('receipt: missing screenshot configuration with a failed save remains retryable', async () => {
  const s = shotSetup(), img = jpeg(), r = report(T0, { shots: [img] });
  const token = (await s.send(r)).screenshotTokens[0].token;
  delete s.env.DISCORD_WEBHOOK_BUG;
  const failed = loseGateCall(s, 'commitShot', 'before');
  eq((await s.shot(r.id, 1, img, token)).code, 'config', 'missing configuration');
  ok(failed(), 'interrupted failed result');
  s.env.DISCORD_WEBHOOK_BUG = s.hooks.bug.url;
  s.t += 121000;
  eq((await s.run()).alerted, false, 'nothing sent, no manual cleanup');
  eq((await s.shot(r.id, 1, img, token)).result, 'delivered', 'same token still works');
});

test('receipt: a missing webhook is disabled on the recovered connection', async () => {
  for (const image of [false, true]) {
    const s = shotSetup(), img = jpeg(), r = report(T0, { shots: image ? [img] : [] });
    const token = image ? (await s.send(r)).screenshotTokens[0].token : null;
    const send = () => image ? s.shot(r.id, 1, img, token) : s.send(r);
    let broken = false;
    s.deps.gate = () => broken ? s.g.stub : new Proxy(s.g.stub, {
      get(target, name) {
        return async a => {
          if (broken) throw Error('broken connection');
          const result = await target[name](a);
          if (name === (image ? 'commitShot' : 'commit')) { broken = true; throw Error('lost reply'); }
          return result;
        };
      },
    });
    D.script.push({ status: 404 });
    eq((await send()).code, 'discord-404', 'original 404 preserved');
    const calls = D.log.length;
    eq((await send()).code, 'webhook-gone', 'later submissions stop');
    eq(D.log.length, calls, 'no second request to a missing webhook');
  }
});

test('delivery: failed screenshot token grant leaves a committed ZIP available for a retry', async () => {
  const s = shotSetup(), jpg = jpeg(), r = report(T0, { shots: [jpg] });
  const failed = loseGateCall(s, 'tokens', 'before');
  eq((await s.send(r)).result, 'delivered', 'report was recorded');
  ok(failed(), 'interrupted token creation');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 1, 'ZIP remains tracked');
  s.t += 121000;
  const retry = await s.send(r);
  eq(retry.result, 'duplicate', 'report was not resent');
  eq(retry.screenshotTokens?.length, 1, 'a new token is available');
  const token = retry.screenshotTokens[0].token;
  eq((await s.shot(r.id, 1, jpg, token)).result, 'delivered', 'missing image arrives');
  eq((await s.shot(r.id, 1, jpg, token)).result, 'duplicate', 'token spent once');
  eq(s.posted('bug').length, 2, 'one ZIP and one screenshot');
  s.t += 90 * DAY;
  eq((await s.run()).deleted, 2, 'both posts expire');
});

test('screenshots: tokens, delivery and byte identity', async () => {
  const s = shotSetup();
  const shots = [jpeg({ size: 300000 }), jpeg({ width: 1024, height: 768, size: 120000 })];
  const r = report(s.t, { kind: 'crash', crash: 'crash-20261218-120000-000-42.txt', title: '', description: '', shots });
  const res = await s.send(r);
  eq(res.result, 'delivered', 'report delivered');
  eq(res.screenshotTokens?.length, 2, 'two tokens'); eq(res.tokenExpiresInSeconds, 3600, 'tokens expire in an hour');
  ok(res.screenshotTokens.every(t => /^[A-Za-z0-9_-]{43}$/.test(t.token)), 'token format');
  ok(s.posted('crash')[0].content.includes('Screenshots: 2'), 'report says screenshots follow');
  const stored = s.g.core.rows('SELECT token FROM shots').map(x => x.token);
  ok(stored.every(t => /^[0-9a-f]{64}$/.test(t)) && !stored.includes(res.screenshotTokens[0].token), 'only token hashes stored');
  const [t1, t2] = res.screenshotTokens.map(t => t.token);
  const a = await s.shot(r.id, 1, shots[0], t1);
  eq(a.result, 'delivered', 'screenshot 1 delivered'); eq(a.screenshot, 1, 'reply names the screenshot');
  const m = s.posted('crash').at(-1);
  ok(Buffer.compare(m.file, Buffer.from(shots[0])) === 0, 'screenshot byte-identical');
  eq(m.filename, `${r.id}-screenshot-1.jpg`, 'file name has the report ID');
  eq(m.type, 'image/jpeg', 'sent to Discord as image/jpeg');
  eq(s.posted('crash')[0].type, 'application/zip', 'report still sent as a ZIP');
  ok(m.content.includes('Screenshot 1 of 2') && m.content.includes(r.id), 'caption links the report');
  eq(JSON.stringify(m.payload.allowed_mentions), '{"parse":[]}', 'mentions off');
  eq(s.posted('bug').length + s.posted('suggestion').length, 0, 'same channel as its report only');
  // Single use: the same token again is a duplicate, never a second post.
  const before = D.messages.size;
  eq((await s.shot(r.id, 1, shots[0], t1)).result, 'duplicate', 'used token: duplicate');
  eq(D.messages.size, before, 'not posted twice');
  // Bound to the report, the position and the image.
  eq((await s.shot(r.id, 2, shots[1], t1)).code, 'token', "screenshot 1's token can't send screenshot 2");
  eq((await s.shot(r.id, 2, jpeg({ width: 1024, height: 768 }), t2)).code, 'image-mismatch', 'other image with the right token');
  eq((await s.shot(r.id, 2, shots[1], t2, { sha: 'a'.repeat(64) })).code, 'sha-mismatch', 'hash header must match the body');
  const other = report(s.t, { shots: [shots[1]] });
  const otherRes = await s.send(other, { ip: '203.0.113.50' });
  eq((await s.shot(other.id, 1, shots[1], t2)).code, 'token', "another report's token");
  eq((await s.shot(r.id, 2, shots[1], 'A'.repeat(43))).code, 'token', 'made-up token');
  eq((await s.shot('WK-261218-ZZZZZZ', 1, shots[1], t2)).code, 'token', 'unknown report');
  eq((await s.shot(r.id, 2, shots[1], t2)).result, 'delivered', 'screenshot 2 delivered');
  eq(D.messages.size, before + 2, 'the other report and screenshot 2 posted, nothing else');
  eq(otherRes.screenshotTokens.length, 1, 'other report got its own token');
});

test('screenshots: expiry, refresh by resending the report, report not posted again', async () => {
  const s = shotSetup();
  const shots = [jpeg(), jpeg({ width: 640, height: 480 })];
  const r = report(s.t, { shots });
  const res = await s.send(r);
  eq((await s.shot(r.id, 1, shots[0], res.screenshotTokens[0].token)).result, 'delivered', 'first screenshot');
  s.t += 61 * 60000;
  eq((await s.shot(r.id, 2, shots[1], res.screenshotTokens[1].token)).code, 'token-expired', 'expired after an hour');
  const posts = s.posted('bug').length;
  const again = await s.send(r);
  eq(again.result, 'duplicate', 'report not delivered twice'); eq(s.posted('bug').length, posts, 'nothing posted');
  eq(JSON.stringify(again.screenshotTokens.map(t => t.n)), '[2]', 'fresh token only for the missing screenshot');
  eq((await s.shot(r.id, 2, shots[1], again.screenshotTokens[0].token)).result, 'delivered', 'missing screenshot sent');
  eq((await s.shot(r.id, 2, shots[1], res.screenshotTokens[1].token)).result, 'duplicate', 'old token: already delivered');
  // A different ZIP claiming the same report ID gets no tokens.
  const fake = report(s.t, { id: r.id, shots });
  const f = await s.send(fake, { ip: '203.0.113.60' });
  eq(f.result, 'duplicate', 'same ID, other bytes: duplicate'); eq(f.screenshotTokens, undefined, 'and no tokens');
});

test('screenshots: partial failure and retry of one attachment', async () => {
  const s = shotSetup();
  const shots = [jpeg(), jpeg(), jpeg()];
  const r = report(s.t, { shots });
  const res = await s.send(r);
  const tok = res.screenshotTokens.map(t => t.token);
  eq((await s.shot(r.id, 1, shots[0], tok[0])).result, 'delivered', '1 ok');
  D.script.push({ status: 500 });
  eq((await s.shot(r.id, 2, shots[1], tok[1])).result, 'uncertain', '2: Discord 500 is uncertain');
  D.script.push({ status: 400 });
  eq((await s.shot(r.id, 3, shots[2], tok[2])).result, 'unavailable', '3: Discord 400');
  const posts = s.posted('bug').length;
  eq((await s.shot(r.id, 2, shots[1], tok[1])).result, 'delivered', '2 retried with its token');
  ok(s.posted('bug').at(-1).content.startsWith('(resent)'), 'uncertain retry marked (resent)');
  eq((await s.shot(r.id, 3, shots[2], tok[2])).result, 'delivered', '3 retried');
  eq(s.posted('bug').length, posts + 2, 'report itself not resent');
  eq(s.g.core.one("SELECT COUNT(*) AS n FROM shots WHERE state='delivered' AND token IS NULL").n, 3, 'all tokens spent');
  // Tries are limited per screenshot.
  const img2 = jpeg();
  const r2 = report(s.t, { shots: [img2] });
  const t = (await s.send(r2, { ip: '203.0.113.70' })).screenshotTokens[0].token;
  for (let i = 0; i < 3; i++) { D.script.push({ status: 400 }); eq((await s.shot(r2.id, 1, img2, t, { ip: '203.0.113.70' })).result, 'unavailable', 'failed try ' + i); }
  eq((await s.shot(r2.id, 1, img2, t, { ip: '203.0.113.70' })).code, 'too-many-tries', 'tries limited per screenshot');
  eq(D.script.length, 0, 'every scripted Discord reply was used');
});

test('screenshots: request checks before any work', async () => {
  const s = shotSetup();
  const img = jpeg();
  const r = report(s.t, { shots: [img] });
  const tok = (await s.send(r)).screenshotTokens[0].token;
  const calls = s.g.calls.length;
  eq((await s.shot(r.id, 1, img, tok, { headers: { 'content-type': 'image/png' } })).status, 415, 'type');
  eq((await s.shot(r.id, 1, img, tok, { length: 524289, body: new Uint8Array(524289) })).status, 413, 'over 512 KiB');
  eq((await s.shot(r.id, 4, img, tok)).code, 'screenshot-n', 'beyond 3');
  eq((await s.shot(r.id, 1, img, 'short')).code, 'token', 'token format');
  eq((await s.shot(r.id, 1, img, tok, { headers: { 'watchkeeper-protocol': '2' } })).status, 426, 'protocol');
  eq((await s.shot(r.id, 1, img, tok, { path: `/v1/reports/${r.id}/screenshots/1` })).status, 404, 'IDs are never accepted in the URL');
  eq((await s.shot(r.id, 1, img, tok, { headers: { 'watchkeeper-screenshot': '01' } })).code, 'screenshot-n', 'screenshot number format');
  eq((await s.shot(r.id, 1, img, tok, { headers: { 'watchkeeper-screenshot': null } })).code, 'screenshot-n', 'screenshot number required');
  eq((await s.shot(r.id, 1, img, tok, { id: 'WK-1' })).code, 'id', 'bad report ID');
  eq(s.g.calls.length, calls, 'none of these reached the gate');
  eq((await s.shot(r.id, 1, img, tok, { headers: { 'content-type': 'image/png' } })).screenshot, 1, 'early refusals name the screenshot');
  const exif = jpeg({ segments: [{ marker: 0xe1, data: 'Exif\0\0GPS' }] });
  eq((await s.shot(r.id, 1, exif, tok)).code, 'image-metadata', 'metadata refused before claiming');
  eq(s.g.core.one('SELECT state FROM shots').state, 'new', 'refused image did not use the token');
  eq((await s.shot(r.id, 1, img, tok)).result, 'delivered', 'then the real one');
});

test('screenshots: abuse limits and global caps', async () => {
  // Image requests count as attempts per source and in total.
  const s = shotSetup({ SOURCE_ATTEMPTS_HOUR: '4' });
  const img = jpeg();
  const r = report(s.t, { shots: [img] });
  const tok = (await s.send(r)).screenshotTokens[0].token;
  for (let i = 0; i < 3; i++) await s.shot(r.id, 1, img, 'B'.repeat(43));
  const l = await s.shot(r.id, 1, img, tok);
  eq(l.result, 'limited', 'bad tokens use up the per-source attempts'); eq(l.code, 'source', 'per source'); eq(l.screenshot, 1, 'limit reply names the screenshot');
  // Their own daily cap; independent of the report cap.
  const s2 = shotSetup({ IMAGE_DAILY_LIMIT: '2', DAILY_LIMIT: '2', SOURCE_HOUR: '50', SOURCE_DAY: '50', SOURCE_ATTEMPTS_HOUR: '100', SOURCE_ATTEMPTS_DAY: '100' });
  const imgs = [jpeg(), jpeg(), jpeg()];
  const a = report(s2.t, { shots: imgs }), b = report(s2.t, { shots: [jpeg()] });
  const ta = (await s2.send(a)).screenshotTokens, tb = (await s2.send(b)).screenshotTokens;
  eq((await s2.send(report(s2.t))).code, 'daily', 'report cap reached');
  eq((await s2.shot(a.id, 1, imgs[0], ta[0].token)).result, 'delivered', 'screenshots still allowed after the report cap');
  eq((await s2.shot(a.id, 2, imgs[1], ta[1].token)).result, 'delivered', 'second');
  const c = await s2.shot(a.id, 3, imgs[2], ta[2].token);
  eq(c.result, 'limited', 'image daily cap'); eq(c.code, 'daily', 'daily scope'); ok(c.retryAfterSeconds > 0, 'retry after midnight');
  eq(tb.length, 1, 'tokens are per report');
  // Concurrent copies of one screenshot post once.
  const s3 = shotSetup();
  const one = jpeg();
  const r3 = report(s3.t, { shots: [one] });
  const t3 = (await s3.send(r3)).screenshotTokens[0].token;
  const before = D.messages.size;
  const results = await Promise.all(Array.from({ length: 6 }, () => s3.shot(r3.id, 1, one, t3)));
  eq(results.filter(x => x.result === 'delivered').length, 1, 'one delivered');
  ok(results.every(x => ['delivered', 'pending', 'duplicate'].includes(x.result)), 'others pending or duplicate');
  eq(D.messages.size, before + 1, 'posted once');
  // Webhook gone: that kind stops, screenshots included.
  const s4 = shotSetup();
  const i4 = jpeg();
  const r4 = report(s4.t, { shots: [i4] });
  const t4 = (await s4.send(r4)).screenshotTokens[0].token;
  D.remove(s4.hooks.bug.id);
  eq((await s4.shot(r4.id, 1, i4, t4)).result, 'unavailable', 'deleted webhook');
  eq((await s4.shot(r4.id, 1, i4, t4)).code, 'webhook-gone', 'then refused without calling Discord');
});

test('attempt limits: 16 an hour, 48 a day; failures and retries count; global caps hold', async () => {
  const c = config({});
  eq(c.SOURCE_ATTEMPTS_HOUR, 16, 'default per hour'); eq(c.SOURCE_ATTEMPTS_DAY, 48, 'default per day');
  eq(c.SOURCE_HOUR, 3, 'delivered per hour unchanged'); eq(c.SOURCE_DAY, 8, 'delivered per day unchanged');
  eq(c.IMAGE_DAILY_LIMIT, 300, 'image cap unchanged'); eq(c.DAILY_ATTEMPTS, 1500, 'global attempts unchanged');
  const s = shotSetup();
  const attempts = () => s.g.core.one("SELECT COUNT(*) AS n FROM sources WHERE type='attempt'").n;
  // Three full reports in one hour: 3 x (report + 3 screenshots), with one
  // Discord failure and its retry in the third.
  let last;
  for (let i = 0; i < 3; i++) {
    const imgs = [jpeg(), jpeg(), jpeg()];
    last = report(s.t, { shots: imgs });
    const tok = (await s.send(last)).screenshotTokens.map(t => t.token);
    for (let n = 1; n <= 3; n++) {
      if (i === 2 && n === 3) { D.script.push({ status: 500 }); eq((await s.shot(last.id, 3, imgs[2], tok[2])).result, 'uncertain', 'failed upload'); }
      eq((await s.shot(last.id, n, imgs[n - 1], tok[n - 1])).result, 'delivered', `report ${i + 1} screenshot ${n}`);
    }
  }
  eq(attempts(), 13, 'every request counted, the failed upload and its retry included');
  eq((await s.shot(last.id, 1, jpeg(), 'C'.repeat(43))).code, 'token', 'bad token refused');
  eq((await s.shot(last.id, 1, jpeg({ segments: [{ marker: 0xe1, data: 'Exif\0\0' }] }), 'C'.repeat(43))).code, 'image-metadata', 'metadata refused');
  eq((await s.shot(last.id, 1, jpeg(), 'C'.repeat(43), { sha: 'd'.repeat(64) })).code, 'sha-mismatch', 'wrong hash refused');
  eq(attempts(), 16, 'refused uploads counted');
  const over = await s.send(last);
  eq(over.result, 'limited', '17th request in the hour'); eq(over.code, 'source', 'per source');
  eq((await s.shot(last.id, 1, jpeg(), 'C'.repeat(43))).code, 'source', 'screenshots blocked too');
  eq(attempts(), 16, 'blocked requests add nothing');
  // 48 a day: two more hours of 16 refused uploads, then blocked until the day rolls.
  for (let h = 0; h < 2; h++) {
    s.t += 3601000;
    for (let i = 0; i < 16; i++) eq((await s.shot(last.id, 1, jpeg(), 'C'.repeat(43))).code, 'token', `hour ${h + 2} try ${i}`);
  }
  s.t += 3601000;
  const day = await s.shot(last.id, 1, jpeg(), 'C'.repeat(43));
  eq(day.code, 'source', 'daily per-source limit'); ok(day.retryAfterSeconds > 3600, 'waits for the rolling day');
  eq(attempts(), 48, '48 counted');
  // Rotating sources can't pass the global caps.
  const g = shotSetup({ DAILY_ATTEMPTS: '6', SOURCE_HOUR: '50', SOURCE_DAY: '50' });
  const imgs = [jpeg(), jpeg(), jpeg()];
  const r = report(g.t, { shots: imgs });
  const tok = (await g.send(r, { ip: '198.51.100.1' })).screenshotTokens.map(t => t.token);
  for (let i = 2; i <= 5; i++) eq((await g.shot(r.id, 1, jpeg(), 'C'.repeat(43), { ip: '198.51.100.' + i })).code, 'token', 'source ' + i);
  eq((await g.shot(r.id, 1, imgs[0], tok[0], { ip: '198.51.100.6' })).result, 'delivered', '6th attempt of the day');
  const full = await g.shot(r.id, 2, imgs[1], tok[1], { ip: '198.51.100.7' });
  eq(full.result, 'limited', 'global attempt cap, new source'); eq(full.code, 'daily', 'daily scope');
  eq((await g.send(report(g.t), { ip: '198.51.100.8' })).code, 'daily', 'reports blocked by the same cap');
  // The image cap holds against retries and other sources.
  const m = shotSetup({ IMAGE_DAILY_LIMIT: '2', SOURCE_HOUR: '50', SOURCE_DAY: '50', SOURCE_ATTEMPTS_HOUR: '500', SOURCE_ATTEMPTS_DAY: '2000' });
  const mi = [jpeg(), jpeg(), jpeg()];
  const mr = report(m.t, { shots: mi });
  const mt = (await m.send(mr)).screenshotTokens.map(t => t.token);
  const posts = D.messages.size;
  eq((await m.shot(mr.id, 1, mi[0], mt[0])).result, 'delivered', 'image 1');
  D.script.push({ status: 400 });
  eq((await m.shot(mr.id, 2, mi[1], mt[1])).result, 'unavailable', 'image 2 failed: not counted');
  eq((await m.shot(mr.id, 2, mi[1], mt[1], { ip: '198.51.100.9' })).result, 'delivered', 'image 2 retried from another address');
  eq((await m.shot(mr.id, 3, mi[2], mt[2], { ip: '198.51.100.10' })).code, 'daily', 'image cap reached');
  eq((await m.send(mr, { ip: '198.51.100.11' })).screenshotTokens?.length, 1, 'fresh token for the missing image');
  eq((await m.shot(mr.id, 3, mi[2], mt[2], { ip: '198.51.100.12' })).code, 'daily', 'still capped');
  eq(D.messages.size, posts + 2, 'exactly the cap was posted');
  eq(D.script.length, 0, 'every scripted Discord reply was used');
});

test('screenshots: deleting without a read keeps every retry guarantee', async () => {
  const s = shotSetup();
  const img = jpeg();
  const r = report(s.t, { shots: [img] });
  await s.shot(r.id, 1, img, (await s.send(r)).screenshotTokens[0].token);
  const [rep, pic] = s.posted('bug');
  const picId = [...D.messages].find(([, m]) => m === pic)[0];
  const pending = () => s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n;
  s.t += 90 * DAY + 1000;
  // Report deleted (GET, DELETE); the screenshot's DELETE is rate limited.
  D.script.push({}, {}, { status: 429, body: { retry_after: 120, global: false }, headers: { 'retry-after': '120' } });
  let run = await s.run();
  eq(run.deleted, 1, 'report deleted'); ok(D.messages.has(picId), 'rate-limited screenshot still there');
  eq(pending(), 1, 'its row stays pending');
  ok(s.logs.some(l => /wait:delete:120:/.test(l)), 'wait recorded for the delete step');
  s.t += 60000; run = await s.run();
  ok(D.messages.has(picId), 'held: not tried again before the wait ends'); eq(pending(), 1, 'still pending');
  // A server error is retried later, not dropped.
  s.t += 15 * 60000; D.script.push({ status: 500 });
  run = await s.run();
  eq(run.errors, 1, 'server error counted'); eq(pending(), 1, 'kept for retry');
  // Already removed by hand: Unknown Message counts as deleted, row cleared.
  D.messages.delete(picId);
  s.t += 24 * 3600000; run = await s.run();
  eq(run.deleted, 1, 'unknown message counts as deleted'); eq(pending(), 0, 'nothing left');
  eq(D.script.length, 0, 'every scripted reply used');
});

test('screenshots: retention deletes images even when pinned; report keeps its text', async () => {
  const s = shotSetup();
  const img = jpeg();
  const r = report(s.t, { shots: [img] });
  const tok = (await s.send(r)).screenshotTokens[0].token;
  await s.shot(r.id, 1, img, tok);
  const [rep, pic] = s.posted('bug');
  rep.pinned = true; pic.pinned = true;
  s.t += 90 * DAY + 1000;
  const picId = [...D.messages].find(([, m]) => m === pic)[0], repId = [...D.messages].find(([, m]) => m === rep)[0];
  const from = D.log.length;
  const run = await s.run();
  eq(run.deleted, 1, 'screenshot deleted although pinned'); eq(run.kept, 1, 'pinned report kept');
  const calls = D.log.slice(from).map(l => l.method + ' ' + l.path.split('/').pop());
  eq(calls.filter(c => c.endsWith(picId)).join(','), 'DELETE ' + picId, 'screenshot: one DELETE, no read first');
  eq(calls.filter(c => c.endsWith(repId)).join(','), `GET ${repId},PATCH ${repId}`, 'report: still read for its pin, then trimmed');
  ok(![...D.messages.values()].includes(pic), 'screenshot message gone');
  eq(rep.file, null, 'report attachment removed'); ok(rep.content.includes(r.id), 'report text kept');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 0, 'nothing left to track');
  // Rows for screenshots expire with the duplicate window.
  s.t += 8 * DAY; await s.run();
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM shots').n, 0, 'screenshot rows cleaned up');
});

test('gate upgrade: existing deliveries table gains the type column', async () => {
  const st = storage();
  st.sql.exec('CREATE TABLE deliveries(message TEXT PRIMARY KEY, report TEXT NOT NULL, kind TEXT NOT NULL, posted INTEGER NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL, attempts INTEGER NOT NULL, next INTEGER NOT NULL, error TEXT, hook TEXT NOT NULL)');
  st.sql.exec("INSERT INTO deliveries VALUES('1300000000000000001','WK-261218-AAAAAA','bug',1,2,'pending',0,2,NULL,'abc')");
  const core = new GateCore(st);
  eq(core.one('SELECT type FROM deliveries').type, 'report', 'old rows are reports');
  new GateCore(st);
  ok(true, 'constructor is idempotent');
});

test('screenshot logs carry only codes', async () => {
  const s = shotSetup();
  const img = jpeg();
  const r = report(s.t, { shots: [img] });
  const tok = (await s.send(r, { ip: '203.0.113.91' })).screenshotTokens[0].token;
  await s.shot(r.id, 1, img, 'C'.repeat(43), { ip: '203.0.113.91' });
  await s.shot(r.id, 1, img, tok, { ip: '203.0.113.91' });
  const all = s.logs.join('\n');
  for (const secret of [r.id, tok, '203.0.113', sha(img)]) ok(!all.includes(secret), 'log omits ' + secret.slice(0, 10));
  ok(s.logs.every(l => /^[a-z0-9 =-]+$/.test(l)), 'codes only');
});

test('report.json checks', async () => {
  const bad = [
    [{ json: 'not json' }, 'json-parse'], [{ json: '[]' }, 'json-shape'],
    [{ mutateIndex: i => { i.schema = 2; } }, 'json-schema'],
    [{ mutateIndex: i => { i.id = 'WK-261218-ZZZZZZ'; } }, 'json-id'],
    [{ mutateIndex: i => { i.created = '2026-12-01T00:00:00Z'; } }, 'json-created'],
    [{ mutateIndex: i => { i.created = '2026-12-20T00:00:00Z'; } }, 'json-created'],
    [{ mutateIndex: i => { i.kind = 'admin'; } }, 'json-kind'],
    [{ mutateIndex: i => { i.kind = '__proto__'; } }, 'json-kind'],
    [{ mutateIndex: i => { i.level = 'all'; } }, 'json-level'],
    [{ mutateIndex: i => { i.title = 'x'.repeat(101); } }, 'json-title'],
    [{ mutateIndex: i => { i.title = 'a\nb'; } }, 'json-title'],
    [{ mutateIndex: i => { i.description = 'x'.repeat(3001); } }, 'json-description'],
    [{ mutateIndex: i => { i.description = 'bell\u0007'; } }, 'json-description'],
    [{ mutateIndex: i => { i.title = ''; } }, 'json-text'],
    [{ mutateIndex: i => { i.crash = '../crash.txt'; } }, 'json-crash'],
    [{ mutateIndex: i => { i.app.version = 'x'.repeat(41); } }, 'json-app'],
    [{ mutateIndex: i => { i.app = null; } }, 'json-app'],
    [{ mutateIndex: i => { i.files.pop(); } }, 'json-files'],
    [{ mutateIndex: i => { i.files[0].bytes++; } }, 'json-files'],
    [{ mutateIndex: i => { i.files[1].sha256 = 'f'.repeat(64); } }, 'json-files'],
    [{ mutateIndex: i => { [i.files[0], i.files[1]] = [i.files[1], i.files[0]]; } }, 'json-files'],
  ];
  for (const [o, code] of bad) { const r = report(T0, o); await rejects(r.bytes, r.id, code, code + ' ' + (o.json ?? '')); }
  const crash = report(T0, { kind: 'crash', title: '', description: '', crash: 'crash-20261218-120000-000-42.txt' });
  eq((await checkReport(crash.bytes, crash.id, cfg, T0)).crash, 'crash-20261218-120000-000-42.txt', 'crash without text');
  const extra = report(T0, { extra: { future: 'field' } });
  eq((await checkReport(extra.bytes, extra.id, cfg, T0)).id, extra.id, 'unknown fields ignored');
  const r = report(T0);
  await rejects(r.bytes, 'WK-261218-AAAAAA', 'json-id', 'header ID must match');
});

test('random corruption never crashes', async () => {
  const r = report(T0, { repeat: 20 });
  let accepted = 0, rejected = 0;
  for (let i = 0; i < 3000; i++) {
    const b = Buffer.from(r.bytes);
    const flips = 1 + (i % 4);
    for (let k = 0; k < flips; k++) b[crypto.randomInt(b.length)] ^= 1 << crypto.randomInt(8);
    try { await checkReport(new Uint8Array(b), r.id, cfg, T0); accepted++; }
    catch (e) { if (e instanceof Rejected) rejected++; else { ok(false, 'unexpected error ' + e); break; } }
  }
  ok(accepted + rejected === 3000, `3000 mutations handled (${rejected} rejected, ${accepted} still valid)`);
  // Mutated bodies through the full handler: every reply is JSON.
  const s = setup({ SOURCE_ATTEMPTS_HOUR: '500', SOURCE_ATTEMPTS_DAY: '2000', DAILY_ATTEMPTS: '20000' });
  for (let i = 0; i < 200; i++) {
    const b = Buffer.from(r.bytes); b[crypto.randomInt(b.length)] ^= 0xff;
    const res = await s.send({ id: r.id, bytes: new Uint8Array(b), sha: sha(b) }, { ip: '10.9.' + (i >> 8) + '.' + (i & 255) });
    ok(['rejected', 'delivered', 'duplicate', 'limited'].includes(res.result), 'mutated ' + i + ' ' + res.result);
  }
});

// ---------------- Discord failures ----------------
test('short 429 is retried once; long 429 is not', async () => {
  const s = setup();
  D.script.push({ status: 429, body: { retry_after: 0.2, global: false } });
  const a = report(s.t);
  eq((await s.send(a)).result, 'delivered', 'after short 429');
  eq(s.posted('bug').length, 1, 'posted once');
  D.script.push({ status: 429, body: { retry_after: 30, global: false } });
  const b = report(s.t);
  const res = await s.send(b, { ip: '9.9.9.9' });
  eq(res.result, 'unavailable', 'long 429'); eq(res.status, 503, '503'); eq(res.retryAfterSeconds, 30, 'retry after');
  D.script.push({ status: 429, body: { retry_after: 0.1, global: true } });
  eq((await s.send(report(s.t), { ip: '9.9.9.10' })).result, 'unavailable', 'global 429 not retried');
  // Definitely not posted, so a retry is a normal first post.
  eq((await s.send(b, { ip: '9.9.9.9' })).result, 'delivered', 'retry after failure');
  ok(!s.posted('bug').at(-1).content.includes('(resent)'), 'not marked resent');
  D.script.push({ status: 429, body: { retry_after: 0.1, global: false } }, { status: 429, body: { retry_after: 0.1, global: false } });
  eq((await s.send(report(s.t), { ip: '9.9.9.11' })).result, 'unavailable', 'second 429 not retried again');
});

test('ambiguous delivery: saved then 500, saved then no reply, no reply at all', async () => {
  for (const [step, code] of [[{ save: true, status: 500 }, 'discord-5xx'], [{ save: true, hangAfter: true }, 'discord-timeout'],
    [{ hang: true }, 'discord-timeout'], [{ status: 502 }, 'discord-5xx'], [{ wrongSize: true }, 'discord-reply']]) {
    const s = setup();
    D.script.push(step);
    const r = report(s.t);
    const first = await s.send(r);
    eq(first.result, 'uncertain', 'uncertain ' + code); eq(first.status, 502, '502 ' + code); eq(first.code, code, 'code ' + code);
    const before = s.posted('bug').length;
    const second = await s.send(r);
    eq(second.result, 'delivered', 'retry allowed ' + code);
    const last = s.posted('bug').at(-1);
    ok(last.content.includes('(resent)'), 'marked resent ' + code);
    eq(s.posted('bug').length, before + 1, 'one more message ' + code);
    eq((await s.send(r)).result, 'duplicate', 'then duplicate ' + code);
  }
});

test('Discord down or webhook deleted', async () => {
  const s = setup({ DISCORD_WEBHOOK_BUG: 'http://127.0.0.1:1024/api/webhooks/123456789012345678/' + 'a'.repeat(68) });
  const r = report(s.t);
  const res = await s.send(r);
  eq(res.result, 'uncertain', 'connection refused is uncertain'); eq(res.code, 'discord-network', 'network code');
  const s2 = setup();
  D.remove(s2.hooks.bug.id);
  const gone = await s2.send(report(s2.t));
  eq(gone.result, 'unavailable', 'deleted webhook'); eq(gone.code, 'discord-404', '404 code');
  const next = await s2.send(report(s2.t), { ip: '8.8.8.8' });
  eq(next.code, 'webhook-gone', 'later reports stop before Discord');
  ok(s2.posted('crash').length === 0, 'other channels unaffected');
  eq((await s2.send(report(s2.t, { kind: 'crash', title: '', description: '' }), { ip: '8.8.8.9' })).result, 'delivered', 'crash still works');
  s2.env.DISCORD_WEBHOOK_BUG = D.add().url;   // Secret replaced: sending resumes.
  eq((await s2.send(report(s2.t), { ip: '8.8.8.10' })).result, 'delivered', 'new webhook re-enables');
  for (const status of [400, 403, 413]) {
    const s3 = setup();
    D.script.push({ status, body: { message: 'x' } });
    const x = await s3.send(report(s3.t));
    eq(x.result, 'unavailable', status + ' unavailable'); eq(x.code, 'discord-' + status, status + ' code');
  }
});

test('Cloudflare limits: Durable Object failures fail closed', async () => {
  for (const at of ['admit', 'reserve']) {
    const s = setup({}, { fail: n => n === at });
    const res = await s.send(report(s.t));
    eq(res.result, 'unavailable', at + ' failure'); eq(res.code, 'gate', at + ' code'); eq(res.status, 503, at + ' 503');
    eq(s.posted('bug').length, 0, at + ' nothing posted');
  }
  const flag = { on: true };
  const s = setup({}, { fail: n => n === 'commit' && flag.on });
  const r = report(s.t);
  eq((await s.send(r)).result, 'delivered', 'recovery saved the receipt before reporting success');
  eq(s.g.core.status({ now: s.t }).pending, 1, 'deletion is scheduled');
  eq((await s.send(r, { ip: '5.5.5.5' })).result, 'duplicate', 'recovered receipt prevents immediate repost');
  s.t += 121000;
  flag.on = false;
  const again = await s.send(r, { ip: '5.5.5.6' });
  eq(again.result, 'duplicate', 'recovered receipt prevents later repost');
  eq(s.posted('bug').length, 1, 'one post for this request');
});

test('receipt: cleanup cannot detach a late screenshot from its report', async () => {
  const s = shotSetup(), jpg = jpeg(), r = report(T0, { shots: [jpg] });
  await s.send(r);
  s.t += 7 * DAY - 60000;
  const token = (await s.send(r)).screenshotTokens[0].token;
  // A scheduled cleanup runs between Discord accepting the JPEG and the
  // acknowledgement being written, with the original ZIP now over a week old.
  s.deps.gate = () => new Proxy(s.g.stub, {
    get(target, name) {
      if (name !== 'commitShot') return target[name];
      return async a => {
        s.t += 181000;
        s.g.core.cleanup({ now: s.t, cfg: config(s.env) });
        return target[name](a);
      };
    },
  });
  eq((await s.shot(r.id, 1, jpg, token)).result, 'delivered', 'late screenshot tracked across cleanup');
  eq(s.g.core.status({ now: s.t }).pending, 2, 'both deletion records persisted');
  s.t = T0 + 98 * DAY;
  eq((await s.run()).deleted, 2, 'no abandoned image after parent expires');
});

test('receipt: transaction rollback, fresh connection and lost recovery reply', async () => {
  const s = setup(), r = idea(), db = s.g.store.db;
  db.exec("CREATE TRIGGER deny AFTER INSERT ON deliveries BEGIN SELECT RAISE(ABORT,'receipt storage offline'); END");
  let stubs = 0;
  s.deps.gate = () => {
    const connection = ++stubs;
    return new Proxy(s.g.stub, {
      get(target, name) {
        if (name !== 'recoverDelivery') return target[name];
        return async a => {
          if (connection === 1) throw Error('broken connection');
          if (connection === 2) {
            eq(s.g.core.one('SELECT state FROM reports WHERE id=?', r.id).state, 'sending', 'failed transaction rolled back');
            db.exec('DROP TRIGGER deny');
            await target[name](a);
            throw Error('lost recovery reply');
          }
          return target[name](a);
        };
      },
    });
  };
  eq((await sendIdea(s, r)).result, 'delivered', 'recovered without re-posting');
  eq(stubs, 3, 'each recovery uses a new connection');
  eq(s.g.core.count('2026-12-18', 'delivered'), 1, 'delivery counted once');
  eq(s.posted('suggestion').length, 1, 'one post');
  eq(s.g.core.status({ now: s.t }).pending, 1, 'one receipt');
  s.t += 90 * DAY;
  eq((await s.run()).deleted, 1, 'recovered message deleted');
});

test('receipt: do not undo a successful write when all its replies are lost', async () => {
  const s = setup(), r = idea(), db = s.g.core;
  let saved;
  s.deps.gate = () => new Proxy(s.g.stub, {
    get(target, name) {
      if (name !== 'commit' && name !== 'recoverDelivery') return target[name];
      return async a => {
        saved = a;
        await target[name](a);
        throw Error('all acknowledgements lost');
      };
    },
  });
  eq((await sendIdea(s, r)).result, 'uncertain', 'no receipt confirmed to the Worker');
  eq(s.posted('suggestion').length, 1, 'no premature deletion');
  s.t += 121000;
  eq((await sendIdea(s, r)).result, 'duplicate', 'retry confirms the existing receipt');
  eq((await s.run()).alerted, false, 'no alert for a saved receipt');
  for (const changes of [{ message: '999999999999999999' }, { hook: 'new' }, { id: reportId(T0) },
    { n: 1 }, { sha: 'wrong' }, { attempt: 2 }, { kind: 'bug' }, { state: 'failed' }]) {
    ok(!db.recoverDelivery({ ...saved, ...changes }).ok, 'conflicting receipt refused');
  }
  eq(db.count('2026-12-18', 'delivered'), 1, 'no extra counts');
  eq(db.status({ now: s.t }).pending, 1, 'no extra tracking rows');
  s.t = T0 + 90 * DAY;
  eq((await s.run()).deleted, 1, 'exactly one scheduled deletion');
});

test('receipt: outage longer than the duplicate window retains every unresolved ID and its screenshot family', async () => {
  const s = shotSetup({ DUPLICATE_DAYS: '1' }), a = jpeg(), b = jpeg({ width: 640 });
  const r = idea(), zip = report(T0, { kind: 'crash', shots: [a, b] });
  const tokens = (await s.send(zip)).screenshotTokens;
  eq((await s.shot(zip.id, 2, b, tokens[1].token)).result, 'delivered', 'sibling tracked');
  s.t += DAY - 1000;
  const token = (await s.send(zip)).screenshotTokens[0].token;
  s.g.store.db.exec("CREATE TRIGGER deny BEFORE INSERT ON deliveries BEGIN SELECT RAISE(ABORT,'offline'); END");
  eq((await sendIdea(s, r)).code, 'receipt', 'missing suggestion receipt');
  eq((await s.shot(zip.id, 1, a, token)).code, 'receipt', 'missing screenshot receipt');
  s.g.store.db.exec('DROP TRIGGER deny');
  s.t += 2000;
  await s.run();
  const duplicate = await s.send(zip);
  eq(duplicate.result, 'duplicate', 'parent retained');
  ok(!duplicate.screenshotTokens.some(k => k.n === 2), 'delivered sibling cannot get a new token');
  // No successful scheduled run during the outage.
  s.t += 30 * DAY;
  eq((await s.run()).alerted, true, 'both records survive thirty days without cleanup access');
  const text = s.posted('bug').at(-1)?.content ?? '';
  ok(text.includes(r.id) && text.includes(zip.id + ' screenshot 1'), 'alert names the suggestion and the exact image');
  eq((await sendIdea(s, r)).result, 'uncertain', 'no immediate repost after a delayed alert');
  eq(s.posted('suggestion').length, 1, 'one suggestion after outage');
  eq(s.g.core.status({ now: s.t }).unresolved.length, 0, 'alert acknowledged');
  s.t += 3 * DAY;
  eq((await s.run()).alerted, false, 'confirmed entries leave the queue');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM reports').n, 0, 'temporary duplicate records now expire');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM shots').n, 0, 'the family expires together');
  eq(s.g.core.status({ now: s.t }).pending, 2, 'successful deliveries stay tracked');
  s.t = T0 + 90 * DAY;
  eq((await s.run()).deleted, 2, 'tracked posts still expire on their original deadline');
});

test('receipt: alert channel down, missing confirmation and missing label never release an ID', async () => {
  const s = setup(), r = idea();
  s.g.store.db.exec("CREATE TRIGGER deny BEFORE INSERT ON deliveries BEGIN SELECT RAISE(ABORT,'offline'); END");
  await sendIdea(s, r);
  s.g.store.db.exec('DROP TRIGGER deny');
  s.t += 121000;
  try {
    for (const step of [{ status: 503 }, { status: 204 }, { status: 200, body: { content: r.id } },
      { transformReply: m => ({ ...m, content: 'missing ID' }) }]) {
      D.script.push(step);
      eq((await s.run()).alerted, false, 'unconfirmed alert');
      eq(s.g.core.status({ now: s.t }).unresolved.length, 1, 'reservation still visible');
      eq(s.g.core.status({ now: s.t }).lastAlert, 0, 'a failed alert does not start the cooldown');
      s.t += 3 * DAY;
    }
  } finally { D.script.length = 0; }
  eq((await sendIdea(s, r)).result, 'uncertain', 'cannot repost while the alert channel is unavailable');
  eq((await s.run()).alerted, true, 'recovered channel confirms the alert');
  eq(D.log.at(-1).wait, 'true', 'request Discord confirmation');
  ok(s.posted('bug').at(-1)?.content.includes(r.id), 'the ID reaches the private alert');
  eq(s.g.core.status({ now: s.t }).unresolved.length, 0, 'only a confirmed alert releases the claim');
});

test('receipt: alert batches cover oldest claims first, persist atomically and skip changed claims', async () => {
  const s = setup(), db = s.g.core, cfg = config(s.env), ids = [];
  for (let i = 0; i < 12; i++) {
    const r = idea();
    ids.push(r.id);
    ok(db.reserve({ id: r.id, sha: r.sha, kind: 'suggestion', src: 'src', hook: 'hook',
      now: T0 + i, cfg, limitKey: 'DAILY_LIMIT_FEATURE' }).ok, 'reserve stale claim');
  }
  s.t += 10 * DAY;
  const queue = () => db.status({ now: s.t }).unresolved;
  const snapshot = queue();
  eq(snapshot[0].id, ids[0], 'oldest first');
  s.g.store.db.exec("CREATE TRIGGER deny BEFORE INSERT ON meta WHEN NEW.name='alerted' BEGIN SELECT RAISE(ABORT,'offline'); END");
  await assert.rejects(s.run(), /offline/);
  s.g.store.db.exec('DROP TRIGGER deny');
  eq(queue().length, 11, 'failed acknowledgement preserves the full batch and overflow indicator');
  eq((await s.run()).alerted, true, 'next run can deliver a new alert');
  const text = s.posted('bug').at(-1).content;
  ok(ids.slice(0, 10).every(id => text.includes(id)) && !text.includes(ids[10]), 'only the first ten named');
  assert.deepEqual(queue().map(x => x.id), ids.slice(10));
  eq((await s.run()).alerted, false, 'alert rate still limited');
  const stale = queue()[0];
  db.sql.exec('UPDATE reports SET updated=updated+1 WHERE id=?', stale.id);
  db.alerted({ now: s.t, named: [stale] });
  eq(queue().length, 2, 'late acknowledgement cannot clear a changed claim');
  s.t += DAY;
  eq((await s.run()).alerted, true, 'next batch gets its turn');
  ok(ids.slice(10).every(id => s.posted('bug').at(-1).content.includes(id)), 'remaining IDs named');
  eq(queue().length, 0, 'all claims acknowledged');
});

test('receipt: old orphan image and a webhook cooldown cannot silently drop an alert', async () => {
  const s = shotSetup(), jpg = jpeg(), r = report(T0, { kind: 'crash', shots: [jpg] }), db = s.g.core;
  await s.send(r);
  // An earlier version could lose the parent while an image was in flight.
  db.sql.exec("UPDATE shots SET state='sending', tries=1 WHERE report=?", r.id);
  db.sql.exec('DELETE FROM reports WHERE id=?', r.id);
  s.t += 12 * DAY;
  for (const hook of ['*', sha(Buffer.from(s.hooks.bug.url)).slice(0, 16)]) {
    db.finish({ now: s.t, results: [], holds: [{ hook, until: s.t + 15000 }] });
    const calls = D.log.length;
    eq((await s.run()).alerted, false, 'no alert while held');
    eq(D.log.length, calls, 'no Discord calls while held');
    eq(db.status({ now: s.t }).unresolved.length, 1, 'orphan waits for the alert');
    s.t += 16000;
  }
  eq((await s.run()).alerted, true, 'alert sent after cooldown');
  ok(s.posted('bug').at(-1)?.content.includes('unknown ' + r.id + ' screenshot 1'), 'names orphan without guessing the channel');
  s.t += 9 * DAY;
  await s.run();
  eq(db.one('SELECT COUNT(*) AS n FROM shots').n, 0, 'orphan expires after acknowledgement');
});

test('receipt: replay of an old refusal cannot change a later upload', async () => {
  const s = setup(), db = s.g.core, r = idea(), cfg = config(s.env);
  const base = { id: r.id, sha: r.sha, kind: 'suggestion', src: 'src', hook: 'hook', now: s.t, cfg, limitKey: 'DAILY_LIMIT_FEATURE' };
  const first = db.reserve(base);
  const refusal = { ...base, state: 'failed', message: null, attempt: first.attempt };
  ok(db.commit(refusal).ok, 'first attempt refused');
  eq(db.reserve(base).attempt, 2, 'another attempt has started');
  ok(!db.recoverDelivery(refusal).ok, 'old refusal rejected');
  ok(!db.recoverDelivery({ ...refusal, state: 'uncertain' }).ok, 'old uncertain reply rejected');
  eq(db.one('SELECT state FROM reports WHERE id=?', r.id).state, 'sending', 'newer reservation still active');
});

test('receipt: total write outage blocks late reposts and gives operators only the IDs to check', async () => {
  const s = shotSetup(), jpg = jpeg(), zip = report(T0, { kind: 'crash', shots: [jpg] });
  const token = (await s.send(zip)).screenshotTokens[0].token;
  const r = idea({ title: 'PRIVATE-TITLE', details: 'PRIVATE-DESCRIPTION' });
  s.g.store.db.exec("CREATE TRIGGER deny BEFORE INSERT ON deliveries BEGIN SELECT RAISE(ABORT,'SECRET storage error'); END");
  const problem = await sendIdea(s, r);
  const shot = await s.shot(zip.id, 1, jpg, token);
  for (const res of [problem, shot]) {
    eq(res.result, 'uncertain', 'no false success');
    eq(res.code, 'receipt', 'identified as a receipt error');
    eq(res.status, 502, 'unconfirmed response status');
    ok(!res.screenshotTokens, 'no token grant');
  }
  eq(shot.screenshot, 1, 'reply identifies the correct screenshot');
  eq(s.g.calls.filter(name => name === 'recoverDelivery').length, 4, 'bounded recovery');
  s.g.store.db.exec('DROP TRIGGER deny');
  eq((await sendIdea(s, r)).result, 'pending', 'immediate duplicate waits');
  eq((await s.run()).alerted, false, 'no alert for ordinary in-flight requests');
  s.t += 121000;
  const freshToken = (await s.send(zip)).screenshotTokens[0].token;
  eq((await s.shot(zip.id, 1, jpg, freshToken)).result, 'uncertain', 'new token cannot reset an outstanding image');
  eq((await sendIdea(s, r)).result, 'uncertain', 'late retry cannot post twice');
  eq(s.posted('suggestion').length, 1, 'only the original idea');
  eq(s.posted('crash').length, 2, 'one ZIP and one JPEG');
  eq((await s.run()).alerted, true, 'private retention monitor flags both unresolved receipts');
  const alert = s.posted('bug').at(-1);
  ok(alert.content.includes(r.id) && alert.content.includes(zip.id + ' screenshot 1'), 'operator can identify both posts');
  ok(!alert.file && !/SECRET|PRIVATE|203\.0\.113/.test(alert.content + s.logs.join()), 'no contents, raw errors or addresses');
  ok(!s.logs.join().includes(r.id), 'no request IDs in logs');
  eq((await s.run()).alerted, false, 'alerts use existing rate limit');
});

// ---------------- Logs ----------------
test('logs carry only codes', async () => {
  const s = setup();
  const r = report(s.t, { title: 'SECRET-TITLE' });
  await s.send(r, { ip: '203.0.113.99' });
  D.script.push({ save: true, status: 500 });
  await s.send(report(s.t), { ip: '203.0.113.98' });
  await s.send(report(s.t), { headers: { 'watchkeeper-report-sha256': 'c'.repeat(64) } });
  s.t += 91 * DAY; await s.run();
  const all = s.logs.join('\n');
  ok(s.logs.length > 3, 'something logged');
  for (const secret of [r.id, '203.0.113', 'SECRET-TITLE', s.hooks.bug.url.split('/').pop(), s.env.SOURCE_HASH_KEY])
    ok(!all.includes(secret), 'log omits ' + secret.slice(0, 12));
  ok(s.logs.every(l => /^[a-z0-9 =-]+$/.test(l)), 'codes only');
});

// ---------------- Retention ----------------
test('retention: delete after 90 days; pinned keeps the summary', async () => {
  const s = setup();
  const a = report(s.t), b = report(s.t);
  await s.send(a); await s.send(b, { ip: '7.7.7.7' });
  const [ma, mb] = s.posted('bug');
  mb.pinned = true;
  s.t += 89 * DAY; let run = await s.run();
  eq(run.deleted + run.kept, 0, 'nothing before 90 days');
  s.t += 1 * DAY + 1000; run = await s.run();
  eq(run.deleted, 1, 'one deleted'); eq(run.kept, 1, 'pinned kept');
  ok(![...D.messages.values()].includes(ma), 'message gone');
  ok(D.messages.has([...D.messages.entries()].find(([, m]) => m === mb)?.[0]), 'pinned message kept');
  eq(mb.file, null, 'pinned attachment removed');
  ok(mb.content.includes(b.id) && mb.content.includes('summary was kept'), 'summary and note kept');
  eq(JSON.stringify(mb.patch.allowed_mentions), '{"parse":[]}', 'edit keeps mentions off');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 0, 'no rows left');
});

test('retention test mode: minutes only with every guard, never in production', async () => {
  const until = new Date(T0 + 3 * 3600000).toISOString();
  const on = { RETENTION_DAYS: '1', RETENTION_TEST_MINUTES: '5', RETENTION_TEST_UNTIL: until };
  eq(retentionMs(config(on), T0), 5 * 60000, 'test mode: 5 minutes');
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const vars = Object.fromEntries([...toml.split('[vars]')[1].matchAll(/^(\w+) = "([^"]*)"/gm)].map(m => [m[1], m[2]]));
  ok(!/RETENTION_TEST/.test(toml), 'no test retention setting in wrangler.toml');
  eq(retentionMs(config(vars), T0), 90 * DAY, 'wrangler.toml: 90 days');
  eq(retentionMs(config({ ...vars, RETENTION_TEST_MINUTES: '5', RETENTION_TEST_UNTIL: until }), T0), 90 * DAY, 'production days ignore test vars');
  eq(retentionMs(config({ ...on, RETENTION_DAYS: '2' }), T0), 2 * DAY, 'only with RETENTION_DAYS 1');
  eq(retentionMs(config({ ...on, RETENTION_TEST_UNTIL: '' }), T0), DAY, 'needs an end time');
  eq(retentionMs(config({ ...on, RETENTION_TEST_UNTIL: 'soon' }), T0), DAY, 'invalid end time');
  eq(retentionMs(config(on), T0 + 3 * 3600000), DAY, 'lapses at the end time');
  eq(retentionMs(config({ ...on, RETENTION_TEST_UNTIL: new Date(T0 + 13 * 3600000).toISOString() }), T0), DAY, 'end time over 12 hours away refused');
  eq(retentionMs(config({ ...on, RETENTION_TEST_MINUTES: '0' }), T0), DAY, 'zero minutes: off');
  eq(config({ ...on, RETENTION_TEST_MINUTES: '600' }).RETENTION_TEST_MINUTES, 60, 'at most 60 minutes');
  ok(!retentionTest(config({}), T0), 'defaults: off');

  // Old messages (1-day test retention) fall due too; new ones get 5 minutes.
  const s = shotSetup({ RETENTION_DAYS: '1' });
  const old = report(s.t); await s.send(old);
  s.t += 3600000;
  Object.assign(s.env, { RETENTION_TEST_MINUTES: '5', RETENTION_TEST_UNTIL: new Date(s.t + 3 * 3600000).toISOString() });
  const img = jpeg();
  const a = report(s.t, { shots: [img] }), b = report(s.t, { shots: [img] });
  await s.shot(a.id, 1, img, (await s.send(a)).screenshotTokens[0].token);
  await s.shot(b.id, 1, img, (await s.send(b, { ip: '7.7.7.7' })).screenshotTokens[0].token, { ip: '7.7.7.7' });
  const [mOld, ma, pa, mb, pb] = s.posted('bug');
  eq(s.posted('bug').length, 5, 'old report, two reports, two screenshots');
  ma.pinned = true;
  s.t += 4 * 60000; let run = await s.run();
  eq(run.deleted + run.kept, 1, 'after 4 minutes only the old message');
  ok(![...D.messages.values()].includes(mOld), 'old message deleted');
  ok(s.logs.some(l => /retention-run .* test-minutes=5$/.test(l)), 'run log shows test mode');
  s.t += 2 * 60000; run = await s.run();
  eq(run.deleted, 3, 'unpinned report and both screenshots deleted'); eq(run.kept, 1, 'pinned kept');
  for (const m of [mb, pa, pb]) ok(![...D.messages.values()].includes(m), 'message gone');
  eq(ma.file, null, 'pinned attachment removed');
  ok(ma.content.includes(a.id) && ma.content.includes('summary was kept'), 'pinned summary kept');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 0, 'no rows left');

  // After the end time a new message gets the normal period again.
  s.t = Date.parse(s.env.RETENTION_TEST_UNTIL) + 1000;
  const c = report(s.t); await s.send(c, { ip: '8.8.8.8' });
  const row = s.g.core.one('SELECT posted, due FROM deliveries');
  eq(row.due - row.posted, DAY, 'after the end time: 1 day again');
});

test('retention: failures retried, detected and alerted', async () => {
  const s = setup();
  const r = report(s.t);
  await s.send(r);
  s.t += 90 * DAY + 1000;
  D.script.push({ status: 500 });
  let run = await s.run();
  eq(run.errors, 1, 'error counted');
  const row = s.g.core.one('SELECT * FROM deliveries');
  eq(row.error, 'get-500', 'error recorded'); ok(row.next > s.t, 'backed off');
  run = await s.run();
  eq(run.errors + run.deleted, 0, 'waits for back-off');
  s.t += 2 * 3600000;
  run = await s.run();
  eq(run.deleted, 1, 'recovered on a later run');
  // Manually deleted message (Unknown Message): counted as done.
  const m = report(s.t);
  await s.send(m, { ip: '6.6.6.6' });
  const id = [...D.messages.entries()].find(([, x]) => x.content.includes(m.id))[0];
  D.messages.delete(id);
  s.t += 90 * DAY + 1000;
  eq((await s.run()).deleted, 1, 'already deleted by hand');
});

test('retention: replaced webhook is never mistaken for deleted', async () => {
  const s = setup();
  const r = report(s.t);
  await s.send(r);
  const before = D.messages.size;
  s.env.DISCORD_WEBHOOK_BUG = D.add().url;
  s.t += 90 * DAY + 1000;
  let run = await s.run();
  eq(run.deleted, 0, 'not counted as deleted'); eq(run.errors, 1, 'error');
  eq(D.messages.size, before, 'message still there');
  eq(s.g.core.one('SELECT error FROM deliveries').error, 'webhook-replaced', 'reason recorded');
  ok(!run.alerted, 'no alert until a day overdue');
  s.t += DAY + 1000;
  run = await s.run();
  ok(run.alerted, 'alert after a day'); eq(run.overdue, 1, 'overdue counted');
  const alert = [...D.messages.values()].filter(m => m.hook === s.env.DISCORD_WEBHOOK_BUG.split('/').at(-2)).at(-1);
  ok(alert.content.includes(r.id) && alert.content.includes('by hand'), 'alert names the report');
  eq(JSON.stringify(alert.payload.allowed_mentions), '{"parse":[]}', 'alert mentions off');
  s.t += 3600000; run = await s.run();
  ok(!run.alerted, 'at most one alert a day');
  s.t += 14 * DAY; run = await s.run();
  ok(run.alerted, 'final alert when dropped');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 0, 'dropped after two weeks');
  // Deleted webhook during retention: Unknown Webhook is not "deleted" either.
  const s2 = setup();
  await s2.send(report(s2.t));
  D.remove(s2.hooks.bug.id);
  s2.t += 90 * DAY + 1000;
  run = await s2.run();
  eq(run.deleted, 0, 'deleted webhook not counted as deleted');
  eq(s2.g.core.one('SELECT error FROM deliveries').error, 'webhook-gone', 'webhook-gone recorded');
});

test('retention: batch size, rate limit and subrequest budget', async () => {
  const s = setup({ DAILY_LIMIT: '1000', DAILY_LIMIT_BUG: '1000', SOURCE_HOUR: '100', SOURCE_DAY: '500', SOURCE_ATTEMPTS_HOUR: '500', SOURCE_ATTEMPTS_DAY: '2000' });
  for (let i = 0; i < 45; i++) await s.send(report(s.t));
  s.t += 90 * DAY + 1000;
  const start = D.log.length, gateStart = s.g.calls.length;
  let run = await s.run();
  eq(run.deleted, 20, 'batch of 20');
  const discordCalls = D.log.length - start, gateCalls = s.g.calls.length - gateStart;
  eq(gateCalls, 2, 'two gate calls per run, whatever the batch');
  ok(discordCalls + gateCalls <= 42, `at most 42 subrequests per run (${discordCalls} Discord + ${gateCalls} gate; limit 50)`);
  // The largest allowed batch, with an alert, still fits.
  eq(config({ RETENTION_BATCH: '99' }).RETENTION_BATCH, 23, 'batch ceiling');
  ok(2 * 23 + 2 + 2 <= 50, 'ceiling batch + gate calls + alert within 50');
  D.script.push({}, {}, { status: 429, body: { retry_after: 5 } });
  run = await s.run();
  eq(run.deleted, 1, 'stops at a 429'); ok(run.waited, 'waited');
  eq(s.g.core.one("SELECT COUNT(*) AS n FROM deliveries WHERE state='error'").n, 0, '429 is not an error');
  run = await s.run();
  eq(run.deleted, 0, 'held for the 5 seconds Discord asked for');
  s.t += 6000; run = await s.run(); s.t += 6000; run = await s.run();
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 0, 'all done in later runs');
});

// A long, webhook-scoped 429 like the one measured live (1674 s, scope user).
test('rate limits: a held webhook is left alone, others go on, nothing is lost', async () => {
  const s = shotSetup();
  const img = jpeg();
  for (let i = 0; i < 6; i++) {
    const r = report(s.t, { shots: [img] });
    const tok = (await s.send(r, { ip: '9.9.9.' + i })).screenshotTokens[0].token;
    await s.shot(r.id, 1, img, tok, { ip: '9.9.9.' + i });
  }
  for (let i = 0; i < 4; i++) await s.send(report(s.t, { kind: 'crash' }), { ip: '8.8.8.' + i });
  const all = s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n;
  eq(all, 16, '12 bug messages (6 reports + 6 screenshots) and 4 crash reports');
  s.t += 90 * DAY + 1000;
  // Bug webhook: 2 deletions, then 1674 seconds, scope user.
  const bugHook = s.hooks.bug.id;
  let bugCalls = 0;
  const before = D.log.length;
  D.script.push({}, {}, {}, {}, { status: 429, headers: { 'retry-after': '1674', 'x-ratelimit-scope': 'user' },
    body: { message: 'You are being rate limited.', retry_after: 1673.2, global: false } });
  let run = await s.run();
  eq(run.deleted, 6, '2 bug messages, then the 4 crash reports after the bug webhook is held');
  ok(String(run.waited).startsWith('wait:get:1674:user') || String(run.waited).startsWith('wait:delete:1674:user'), 'measured 429 understood: ' + run.waited);
  ok(s.logs.some(l => /retention-run .* wait:\w+:1674:user held=1/.test(l)), 'run log: codes and numbers only');
  const hold = s.g.core.one("SELECT name, value FROM meta WHERE name LIKE 'hold:%'");
  ok(hold && Number(hold.value) >= s.t + 1673000 && hold.name !== 'hold:*', 'hold saved for that webhook only');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 10, '10 bug messages still pending');
  eq(s.g.core.one("SELECT COUNT(*) AS n FROM deliveries WHERE state<>'pending' OR attempts>0").n, 0, 'rate limiting is not an error');

  // A restart: a new Durable Object instance over the same storage keeps the hold.
  const g2 = new GateCore(s.g.store);
  ok(Object.keys(g2.holds({ now: s.t + 15 * 60000 })).length === 1, 'hold survives a restart');
  // Runs during the hold make no Discord call for the held webhook.
  const n0 = D.log.length;
  s.t += 15 * 60000; run = await s.run(); eq(run.deleted, 0, 'next run, 15 minutes later: still held');
  eq(D.log.length, n0, 'no Discord calls while the only remaining webhook is held');
  // The hold ends (27.9 minutes): everything goes at the following run.
  s.t += 15 * 60000; run = await s.run();
  eq(run.deleted, 10, 'all 10 pending bug messages deleted after the hold');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 0, 'nothing skipped');
  eq(s.g.core.one("SELECT COUNT(*) AS n FROM meta WHERE name LIKE 'hold:%'").n, 0, 'expired hold removed');
  eq(s.posted('bug').length + s.posted('crash').length, 0, 'every report and screenshot message gone from Discord');
});

test('rate limits: global limit stops every webhook; odd answers fall back safely', async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) await s.send(report(s.t), { ip: '6.6.6.' + i });
  for (let i = 0; i < 3; i++) await s.send(report(s.t, { kind: 'suggestion' }), { ip: '5.5.5.' + i });
  s.t += 90 * DAY + 1000;
  D.script.push({ status: 429, body: { message: 'global', retry_after: 30.5, global: true } });
  let run = await s.run();
  eq(run.deleted + run.kept, 0, 'nothing after a global 429');
  eq(s.g.core.one("SELECT name FROM meta WHERE name LIKE 'hold:%'").name, 'hold:*', 'global hold');
  const n0 = D.log.length;
  s.t += 30000; run = await s.run();
  eq(D.log.length, n0, 'no calls at all during a global hold (31 s, rounded up)');
  s.t += 1000; run = await s.run();
  eq(run.deleted, 6, 'all webhooks resume after it');

  // No headers or body: one minute, this webhook only.
  const t = setup();
  await t.send(report(t.t)); await t.send(report(t.t), { ip: '4.4.4.4' });
  t.t += 90 * DAY + 1000;
  D.script.push({ status: 429 });
  run = await t.run();
  ok(String(run.waited).endsWith(':60:-'), 'missing details: 60 seconds ' + run.waited);
  t.t += 59000; run = await t.run(); eq(run.deleted, 0, 'still held at 59 s');
  t.t += 2000; run = await t.run(); eq(run.deleted, 2, 'resumed after a minute');
  // Absurd values are capped at a day; a held webhook comes back within it.
  const u = setup();
  await u.send(report(u.t));
  u.t += 90 * DAY + 1000;
  D.script.push({ status: 429, headers: { 'retry-after': '99999999' } });
  await u.run();
  ok(Number(u.g.core.one("SELECT value FROM meta WHERE name LIKE 'hold:%'").value) <= u.t + DAY + 1000, 'hold at most a day');
  u.t += DAY + 1000; run = await u.run(); eq(run.deleted, 1, 'deleted after the capped hold');
  // A forged hold key can't be stored.
  u.g.core.finish({ results: [], holds: [{ hook: "x' OR 1=1", until: u.t + 1000 }], now: u.t });
  eq(u.g.core.one("SELECT COUNT(*) AS n FROM meta WHERE name LIKE 'hold:%'").n, 0, 'invalid hold key ignored');
});

test('rate limits: random 429s over many runs never lose a message', async () => {
  const s = shotSetup();
  const imgs = [jpeg(), jpeg({ width: 800, height: 600 })];
  let rng = 12345; const rand = () => (rng = (rng * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 8; i++) {
    const r = report(s.t, { kind: ['bug', 'crash', 'suggestion'][i % 3], shots: imgs });
    const sent = await s.send(r, { ip: '3.3.' + i + '.1' });
    const toks = sent.screenshotTokens;
    for (const k of toks) await s.shot(r.id, k.n, imgs[k.n - 1], k.token, { ip: '3.3.' + i + '.1' });
  }
  const total = s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n;
  eq(total, 24, '8 reports and 16 screenshots');
  const msgs = [...D.messages.values()].filter(m => Object.values(s.hooks).some(h => h.id === m.hook));
  msgs[0].pinned = true;
  s.t += 90 * DAY + 1000;
  let done = 0;
  for (let run = 0; run < 200 && s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n; run++) {
    for (let k = 0; k < 4; k++) if (rand() < 0.4) D.script.push(...Array(Math.floor(rand() * 3)).fill({}),
      { status: 429, headers: { 'retry-after': String(1 + Math.floor(rand() * 1800)), 'x-ratelimit-scope': rand() < 0.1 ? 'global' : 'user' } });
    const r = await s.run(); done += r.deleted + r.kept;
    D.script.length = 0;
    s.t += 15 * 60000;
  }
  eq(done, total, 'every message settled exactly once');
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM deliveries').n, 0, 'no record left behind');
  eq(msgs[0].file, null, 'pinned report kept without its file');
  eq([...D.messages.values()].filter(m => msgs.includes(m)).length, 1, 'only the pinned report remains');
});

// The relay's own ceiling only. Discord's rate limits allow far fewer
// deletions (measured: README, Retention); this checks the schedule and budget.
test('retention ceiling: schedule and subrequest budget', () => {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const cron = /^crons = \["([^"]+)"\]$/m.exec(toml)?.[1] ?? '';
  const [minutes, ...rest] = cron.split(' ');
  eq(rest.join(' '), '* * * *', 'every hour of every day');
  const perHour = minutes.split(',').filter(m => /^\d+$/.test(m) && Number(m) < 60).length;
  eq(perHour, 4, 'four runs an hour');
  const vars = Object.fromEntries([...toml.matchAll(/^([A-Z_]+) = "([^"]*)"$/gm)].map(m => [m[1], m[2]]));
  const c = config(vars);
  const daily = perHour * 24 * c.RETENTION_BATCH, inflow = c.DAILY_LIMIT + c.IMAGE_DAILY_LIMIT;
  ok(daily >= inflow, `ceiling ${daily} a day is above the ${inflow} that can arrive`);
  ok(2 * c.RETENTION_BATCH + 4 <= 50, 'one run stays within 50 subrequests, gate calls and alert included');
  eq(c.RELAY_ENABLED, undefined, 'config has no RELAY_ENABLED key');
  ok(!c.ENABLED && vars.RETENTION_DAYS === '90', 'wrangler.toml ships disabled with 90 days');
});

test('storage stays bounded', async () => {
  const s = setup({ DAILY_LIMIT: '1000', DAILY_LIMIT_BUG: '1000' });
  for (let d = 0; d < 10; d++) {
    for (let i = 0; i < 5; i++) await s.send(report(s.t), { ip: `172.16.${d}.${i}` });
    s.t += DAY; await s.run();
  }
  eq(s.g.core.one('SELECT COUNT(*) AS n FROM sources').n <= 2 * 5 * 3, true, 'source rows only for 2 days');
  ok(s.g.core.one('SELECT COUNT(*) AS n FROM reports').n <= 5 * 8, 'report rows only for the duplicate window');
  ok(s.g.core.one('SELECT COUNT(*) AS n FROM counters').n <= 3 * 3, 'counters only for 2 days');
  const writes = s.g.store.writes / 50;
  ok(writes < 12, `about ${writes.toFixed(1)} rows written per report (Free allows 100,000/day)`);
});

test('message text', () => {
  const m = message({ id: 'WK-261218-AAAAAA', kind: 'crash', version: '0.1.0-beta.10', official: false, level: 'basic', files: 3,
    title: '', description: '', crash: 'crash-20261218-120000-000-42.txt' }, 'reporter', true);
  ok(m.startsWith('**(resent) Crash report WK-261218-AAAAAA**'), 'header');
  ok(m.includes('unofficial build') && m.includes('problem reporter') && m.includes('crash-20261218'), 'details');
});

for (const [name, fn] of tests) {
  const before = failures;
  try { await fn(); } catch (e) { failures++; console.error('FAIL ' + name + ': ' + (e.stack || e)); }
  console.log((failures === before ? 'ok   ' : 'FAIL ') + name);
}
await D.close();
console.log(failures ? `${failures} of ${checks} relay checks failed.` : `Relay tests passed: ${checks} checks.`);
process.exit(failures ? 1 : 0);
