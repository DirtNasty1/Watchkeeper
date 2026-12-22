// SPDX-License-Identifier: GPL-3.0-or-later
// Watchkeeper report relay, protocol 1.
//
//   POST /v1/reports
//   Content-Type: application/zip, Content-Length: <bytes>
//   Watchkeeper-Protocol: 1
//   Watchkeeper-Report-Id: WK-YYMMDD-XXXXXX
//   Watchkeeper-Report-Sha256: <hex of the body>
//   Watchkeeper-Client: app/<version> | reporter/<version>
//   body: the report ZIP, byte for byte as the player previewed it
//   or: application/json for a text-only {"title":"...", "details":"..."}
//       suggestion. Same headers and hash of the actual body. No uploads.
//
//   POST /v1/screenshots                           (after the report arrived)
//   Content-Type: image/jpeg, Content-Length: <bytes>
//   Watchkeeper-Protocol: 1
//   Watchkeeper-Report-Id: WK-YYMMDD-XXXXXX (the report it belongs to)
//   Watchkeeper-Screenshot: <n>, 1 to 3
//   Watchkeeper-Upload-Token: <token from the report's reply>
//   Watchkeeper-Screenshot-Sha256: <hex of the body>
//   Watchkeeper-Client: app/<version> | reporter/<version>
//   body: screenshot n, exactly as report.json declared it (hash, size, dimensions)
//
// Reply (always JSON): {"protocol":1,"result":"...","reportId":"...",
//   "retryAfterSeconds":n|null,"code":"..."}; a delivered (or duplicate)
//   report with screenshots also gets "screenshotTokens":[{"n":1,"token":"..."}]
//   and "tokenExpiresInSeconds". Clients show their own text for each result
//   and ignore unknown fields. The relay assumes any request may come from
//   something other than Watchkeeper, so every check happens here.
import { config, KINDS, retentionTest } from './config.js';
import { Rejected } from './zip.js';
import { checkReport, checkSuggestion, message, suggestionMessage, shotMessage, sha256Hex, ID } from './report.js';
import { checkJpeg } from './image.js';
import { hookUrl, deliver, deliverSuggestion, expire, notify, parseWait } from './discord.js';

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
  'x-content-type-options': 'nosniff' };
const STATUS = { delivered: 200, duplicate: 200, pending: 409, disabled: 503, unavailable: 503, rejected: 400,
  'too-large': 413, unsupported: 426, uncertain: 502, failed: 500 };
const CLIENT = /^(app|reporter)\/[0-9A-Za-z.+-]{1,40}$/;
const DAY = 86400000;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const JSON_TYPE = /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i;
const SUGGESTION_BYTES = 20 * 1024; // Includes 3100 UTF-16 units even if all are JSON \uXXXX escapes.

function reply(result, { id = null, retryAfter = null, code = null, status, extra = null } = {}) {
  const headers = { ...HEADERS };
  if (retryAfter) headers['retry-after'] = String(retryAfter);
  const s = status ?? (result === 'limited' ? 429 : STATUS[result] ?? 500);
  return new Response(JSON.stringify({ protocol: 1, result, reportId: id, retryAfterSeconds: retryAfter, code, ...(extra ?? {}) }), { status: s, headers });
}

// 32 random bytes, base64url without padding (43 characters).
function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const fingerprint = async hook => (await sha256Hex(new TextEncoder().encode(hook))).slice(0, 16);

// Fresh single-use tokens for a delivered report's screenshots that have
// not arrived yet. Only the tokens' hashes are stored.
async function grantTokens(gate, id, sha, report, cfg, now) {
  if (!report.screenshots.length) return null;
  const tokens = report.screenshots.map(() => newToken());
  const hashes = await Promise.all(tokens.map(t => sha256Hex(new TextEncoder().encode(t))));
  const { granted } = await gate.tokens({ id, sha, shots: report.screenshots, hashes,
    expires: now + cfg.IMAGE_TOKEN_MINUTES * 60000, now });
  return { screenshotTokens: granted.map(n => ({ n, token: tokens[n - 1] })), tokenExpiresInSeconds: cfg.IMAGE_TOKEN_MINUTES * 60 };
}

// The source of a request, as a keyed hash that changes every UTC day.
// IPv6 addresses are grouped by /64, the block one home usually gets.
export async function sourceKey(ip, secret, now) {
  let addr = String(ip || 'unknown').trim().toLowerCase();
  if (addr.includes(':')) {
    const [head, tail = ''] = addr.split('::');
    const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
    const full = addr.includes('::') ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
    addr = full.slice(0, 4).map(h => h.replace(/^0+(?=.)/, '')).join(':') + '::/64';
  }
  const enc = new TextEncoder();
  const hmac = async (key, data) => new Uint8Array(await crypto.subtle.sign('HMAC',
    await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(data)));
  const dayKey = await hmac(enc.encode(secret), new Date(now).toISOString().slice(0, 10));
  return Array.from((await hmac(dayKey, addr)).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}

async function readBody(body, length) {
  if (!body) throw new Rejected('length');
  const out = new Uint8Array(length);
  const reader = body.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.length > length) { reader.cancel().catch(() => {}); throw new Rejected('length'); }
    out.set(value, total);
    total += value.length;
  }
  if (total !== length) throw new Rejected('length');
  return out;
}

export async function handle(request, env, deps) {
  const log = deps.log ?? (code => console.log('wk ' + code));
  const now = deps.now();
  const url = new URL(request.url);
  // Report IDs travel in headers, never in the URL, so they stay out of request logs.
  const shot = url.pathname === '/v1/screenshots';
  if (url.pathname !== '/v1/reports' && !shot) return reply('rejected', { code: 'path', status: 404 });
  const nText = shot ? request.headers.get('watchkeeper-screenshot') ?? '' : '';
  const n = /^[1-9]$/.test(nText) ? Number(nText) : 0;
  // Every reply about a screenshot names it, so a client never applies it to another.
  const answer = (result, o = {}) => reply(result, { ...o, extra: shot ? { screenshot: n || null } : null });
  if (request.method !== 'POST') return answer('rejected', { code: 'method', status: 405 });
  const cfg = config(env);
  if (!cfg.ENABLED) { log('disabled'); return answer('disabled'); }
  const h = request.headers;
  const protocol = Number(h.get('watchkeeper-protocol'));
  if (!cfg.PROTOCOLS.includes(protocol)) { log('unsupported'); return answer('unsupported'); }
  const id = h.get('watchkeeper-report-id') ?? '';
  if (!ID.test(id)) return answer('rejected', { code: 'id' });
  const known = { id };
  const contentType = h.get('content-type') ?? '';
  const type = contentType.split(';')[0].trim().toLowerCase();
  const textOnly = !shot && JSON_TYPE.test(contentType);
  if (textOnly) {
    if (h.get('watchkeeper-protocol') !== '1') return answer('unsupported', known);
    if (h.has('content-encoding') || h.has('watchkeeper-screenshot') || h.has('watchkeeper-upload-token') ||
        h.has('watchkeeper-screenshot-sha256')) return answer('rejected', { ...known, code: 'type', status: 415 });
  } else if (type !== (shot ? 'image/jpeg' : 'application/zip')) return answer('rejected', { ...known, code: 'type', status: 415 });
  if (h.has('transfer-encoding')) return answer('rejected', { ...known, code: 'length', status: 411 });
  const lengthText = h.get('content-length') ?? '';
  const length = /^\d{1,9}$/.test(lengthText) ? Number(lengthText) : NaN;
  if (!(length >= 1)) return answer('rejected', { ...known, code: 'length', status: 411 });
  const max = shot ? cfg.IMAGE_MAX_BYTES : textOnly ? Math.min(cfg.MAX_UPLOAD_BYTES, SUGGESTION_BYTES) : cfg.MAX_UPLOAD_BYTES;
  if (length > max) { log('too-large'); return answer('too-large', { ...known, code: shot ? 'image' : 'upload' }); }
  const sha = h.get(shot ? 'watchkeeper-screenshot-sha256' : 'watchkeeper-report-sha256') ?? '';
  if (!/^[0-9a-f]{64}$/.test(sha)) return answer('rejected', { ...known, code: 'sha' });
  const clientMatch = CLIENT.exec(h.get('watchkeeper-client') ?? '');
  if (!clientMatch) return answer('rejected', { ...known, code: 'client' });
  let token = '';
  if (shot) {
    if (!n || n > cfg.IMAGE_MAX_COUNT) return answer('rejected', { ...known, code: 'screenshot-n' });
    token = h.get('watchkeeper-upload-token') ?? '';
    if (!TOKEN.test(token)) return answer('rejected', { ...known, code: 'token' });
  }
  if (typeof env.SOURCE_HASH_KEY !== 'string' || env.SOURCE_HASH_KEY.length < 32) {
    log('config-source-key'); return answer('unavailable', { ...known, code: 'config' });
  }

  try {
    const gate = deps.gate(env);
    const src = await sourceKey(h.get('cf-connecting-ip'), env.SOURCE_HASH_KEY, now);
    const admitted = await gate.admit({ src, now, cfg, type: shot ? 'image' : 'report' });
    if (!admitted.ok) { log('limited-' + admitted.scope); return answer(admitted.result, { ...known, retryAfter: admitted.retryAfter, code: admitted.scope }); }
    const ctx = { gate, env, cfg, log, deps, id, known, sha, src, textOnly, client: clientMatch[1] };
    return shot ? await screenshot(request, length, ctx, n, token) : await report(request, length, ctx);
  } catch {
    // Storage errors (including Free-plan Durable Object limits) fail closed.
    log('gate-error');
    return answer('unavailable', { ...known, retryAfter: 300, code: 'gate' });
  }
}

// Retry only the database operation on a fresh Durable Object connection.
// Store refusals and uncertain outcomes too, so the player's next try is
// not blocked by a stale reservation. Never repeat the Discord POST here.
async function recordSend(gate, env, deps, log, receipt) {
  try {
    const result = receipt.n == null ? await gate.commit(receipt) : await gate.commitShot(receipt);
    if (result?.ok) return { gate };
  } catch (error) {
    if (error?.overloaded) { log('commit-overloaded'); return null; }
  }
  for (const delay of [50, 150]) {
    await new Promise(resolve => setTimeout(resolve, delay));
    try {
      const fresh = deps.gate(env);
      if (!(await fresh.recoverDelivery(receipt))?.ok) break;
      log('receipt-recovered');
      return { gate: fresh };
    } catch (error) {
      if (error?.overloaded) break;
    }
  }
  // Never delete a possibly recorded post or invite an automatic re-post.
  // The original reservation remains visible to the retention monitor.
  log('receipt-unconfirmed');
  return null;
}

async function report(request, length, { gate, env, cfg, log, deps, id, known, sha, src, textOnly, client }) {
  const now = deps.now();
  let bytes, report;
  try {
    bytes = await readBody(request.body, length);
    if (await sha256Hex(bytes) !== sha) throw new Rejected('sha-mismatch');
    report = textOnly ? checkSuggestion(bytes, id) : await checkReport(bytes, id, cfg, now);
  } catch (e) {
    if (e instanceof Rejected) { log('rejected-' + e.code); return reply('rejected', { ...known, code: e.code }); }
    throw e;
  }
  const kind = KINDS[report.kind];
  const hook = hookUrl(env[kind.secret], cfg);
  if (!hook) { log('config-webhook-' + report.kind); return reply('unavailable', { ...known, code: 'config' }); }
  const print = await fingerprint(hook);
  // A ZIP already contains its ID. JSON contains only the player's words.
  // Bind its duplicate check to this request so another player's identical
  // idea is delivered independently and gets its own valid removal ID.
  const key = textOnly ? await sha256Hex(new TextEncoder().encode(id + ':' + sha)) : sha;
  const claim = await gate.reserve({ id, sha: key, kind: report.kind, src, hook: print, now, cfg, limitKey: kind.limit });
  if (!claim.ok) {
    if (textOnly && claim.result === 'duplicate' && !claim.same)
      return reply('rejected', { ...known, code: 'id-conflict' });
    log('reserve-' + claim.result);
    // The same report again (its reply was lost, or screenshot tokens ran
    // out): not posted again, but its missing screenshots may still follow.
    const extra = claim.result === 'duplicate' && claim.same ? await grantTokens(gate, id, sha, report, cfg, now) : null;
    return reply(claim.result, { ...known, retryAfter: claim.retryAfter ?? null, code: claim.code ?? claim.scope ?? null, extra });
  }

  const sent = textOnly ? await deliverSuggestion(hook, suggestionMessage(report, claim.resent), cfg) :
    await deliver(hook, message(report, client, claim.resent), 'Watchkeeper-Report-' + id + '.zip', bytes, cfg);
  const done = deps.now();
  const state = sent.state === 'delivered' ? 'delivered' : sent.state === 'uncertain' ? 'uncertain' : 'failed';
  const recorded = await recordSend(gate, env, deps, log, { id, src, kind: report.kind, sha: key, attempt: claim.attempt,
    state, message: sent.message ?? null, hook: print, now: done, cfg });
  if (state === 'delivered' && !recorded) return reply('uncertain', { ...known, code: 'receipt' });
  let extra = null;
  if (state === 'delivered') {
    try { extra = await grantTokens(recorded.gate, id, sha, report, cfg, done); }
    catch { log('token-grant-failed'); } // A duplicate ZIP can refresh its tokens.
  }
  if (sent.state === 'gone') {
    try { await (recorded?.gate ?? gate).disable({ kind: report.kind, hook: print }); } catch { log('disable-failed'); }
  }
  log('result-' + (sent.code ?? state) + '-' + report.kind);
  if (sent.state === 'delivered') return reply('delivered', { ...known, extra });
  if (sent.state === 'uncertain') return reply('uncertain', { ...known, code: sent.code });
  return reply('unavailable', { ...known, retryAfter: sent.retryAfter ?? null, code: sent.code });
}

async function screenshot(request, length, { gate, env, cfg, log, deps, id, known, sha }, n, token) {
  const now = deps.now();
  const shotReply = (result, o = {}) => reply(result, { ...known, ...o, extra: { screenshot: n } });
  let bytes, size;
  try {
    bytes = await readBody(request.body, length);
    if (await sha256Hex(bytes) !== sha) throw new Rejected('sha-mismatch');
    size = checkJpeg(bytes, cfg);
  } catch (e) {
    if (e instanceof Rejected) { log('shot-rejected-' + e.code); return shotReply('rejected', { code: e.code }); }
    throw e;
  }
  const hooks = {}, prints = {};
  for (const [k, v] of Object.entries(KINDS)) {
    hooks[k] = hookUrl(env[v.secret], cfg);
    prints[k] = hooks[k] ? await fingerprint(hooks[k]) : null;
  }
  const claim = await gate.claimShot({ id, n, sha, token: await sha256Hex(new TextEncoder().encode(token)),
    width: size.width, height: size.height, hooks: prints, now, cfg });
  if (!claim.ok) { log('shot-' + claim.result + (claim.code ? '-' + claim.code : '')); return shotReply(claim.result, { retryAfter: claim.retryAfter ?? null, code: claim.code ?? claim.scope ?? null }); }
  const hook = hooks[claim.kind];
  if (!hook) {
    await recordSend(gate, env, deps, log, { id, n, kind: claim.kind, sha, attempt: claim.attempt,
      state: 'failed', message: null, hook: null, now, cfg });
    log('config-webhook-' + claim.kind); return shotReply('unavailable', { code: 'config' });
  }
  const sent = await deliver(hook, shotMessage(claim.kind, id, n, claim.total, claim.resent), `${id}-screenshot-${n}.jpg`, bytes, cfg, 'image/jpeg');
  const done = deps.now();
  const state = sent.state === 'delivered' ? 'delivered' : sent.state === 'uncertain' ? 'uncertain' : 'failed';
  const recorded = await recordSend(gate, env, deps, log, { id, n, kind: claim.kind, sha, attempt: claim.attempt,
    state, message: sent.message ?? null, hook: prints[claim.kind], now: done, cfg });
  if (state === 'delivered' && !recorded) return shotReply('uncertain', { code: 'receipt' });
  if (sent.state === 'gone') {
    try { await (recorded?.gate ?? gate).disable({ kind: claim.kind, hook: prints[claim.kind] }); } catch { log('disable-failed'); }
  }
  log('shot-result-' + (sent.code ?? state));
  if (sent.state === 'delivered') return shotReply('delivered');
  if (sent.state === 'uncertain') return shotReply('uncertain', { code: sent.code });
  return shotReply('unavailable', { retryAfter: sent.retryAfter ?? null, code: sent.code });
}

// Every 15 minutes: removes expired rows, deletes or trims due Discord messages, and
// raises an alert at most once a day if any deletion is overdue.
export async function scheduled(env, deps) {
  const log = deps.log ?? (code => console.log('wk ' + code));
  const now = deps.now();
  const cfg = config(env);
  const gate = deps.gate(env);
  const summary = { deleted: 0, kept: 0, errors: 0, waited: false, alerted: false };
  const { dropped, due, holds: active = {} } = await gate.begin({ now, cfg, limit: cfg.RETENTION_BATCH });
  const held = new Set(Object.keys(active));
  const results = [], holds = [];
  for (const row of due) {
    if (held.has('*')) break;              // Discord's global limit: nothing more this run.
    if (held.has(row.hook)) continue;       // This webhook is held; its messages stay pending.

    const hook = hookUrl(env[KINDS[row.kind]?.secret], cfg);
    // A message can only be deleted through the webhook that posted it.
    const same = hook && (await sha256Hex(new TextEncoder().encode(hook))).slice(0, 16) === row.hook;
    const outcome = !hook ? 'error:no-webhook' : !same ? 'error:webhook-replaced' : await expire(hook, row.message, cfg, row.type === 'image');
    if (outcome.startsWith('wait')) {      // Discord asked us to stop for a while: remember it, skip only what it covers.
      const w = parseWait(outcome);
      const key = w.scope === 'global' ? '*' : row.hook;
      holds.push({ hook: key, until: deps.now() + w.seconds * 1000 });
      held.add(key);
      summary.waited = outcome;
      continue;
    }
    if (outcome === 'deleted' || outcome === 'kept') summary[outcome]++;
    else summary.errors++;
    results.push({ message: row.message, outcome: outcome.startsWith('error:') ? 'error' : outcome, error: outcome.slice(6) });
  }
  const status = await gate.finish({ results, holds, now: deps.now() });
  const unresolved = status.unresolved ?? [];
  if (unresolved.length || status.overdue > 0 || dropped > 0) {
    if (unresolved.length) log('receipt-review-needed');
    log('retention-overdue-' + status.overdue + '-dropped-' + dropped);
    const hook = hookUrl(env.DISCORD_WEBHOOK_BUG, cfg);
    if (hook && !held.has('*') && !held.has(await fingerprint(hook)) &&
        (dropped > 0 || deps.now() - status.lastAlert >= DAY)) {
      const ids = status.sample.map(r => `${r.report} (${r.error || 'not tried yet'})`).join(', ');
      let text = `**Watchkeeper relay: retention needs attention.** `;
      const named = unresolved.slice(0, 10);
      const labels = named.map(r => `${r.kind} ${r.id}${r.n ? ' screenshot ' + r.n : ''}`);
      if (named.length) {
        text += `Delivery could not be verified. Check the private channels for these IDs and manually remove any untracked posts: ${labels.join(', ')}. `;
        if (unresolved.length > 10) text += 'More IDs require review. Check the gate for stale sending records. ';
      }
      if (status.overdue > 0) text += `${status.overdue} report message(s) are more than a day past their ` +
        `${cfg.RETENTION_DAYS}-day deletion date. Oldest: ${ids}. Deletion is retried automatically. Messages posted through a ` +
        `webhook that was later replaced or deleted can't be removed by the relay: delete those by hand. `;
      if (dropped > 0) text += `${dropped} such message(s) are now two weeks overdue and no longer tracked; make sure they were deleted by hand.`;
      if (await notify(hook, text, cfg, labels)) {
        await gate.alerted({ now: deps.now(), named });
        summary.alerted = true;
      }
    }
  }
  log(`retention-run deleted=${summary.deleted} kept=${summary.kept} errors=${summary.errors} due=${due.length}` +
    (summary.waited ? ` ${summary.waited}` : '') + (held.size ? ` held=${held.size}` : '') + (status.pending !== undefined ? ` pending=${status.pending}` : '') +
    (retentionTest(cfg, now) ? ` test-minutes=${cfg.RETENTION_TEST_MINUTES}` : ''));
  return { ...summary, overdue: status.overdue, pending: status.pending };
}
