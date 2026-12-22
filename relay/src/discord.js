// SPDX-License-Identifier: GPL-3.0-or-later
// Discord webhook calls. Webhook URLs come from Worker secrets and are never
// logged, returned or put in error codes.

const HOOK = /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d{17,21}\/[A-Za-z0-9_-]{40,100}$/;
const TEST_HOOK = /^http:\/\/127\.0\.0\.1:\d{2,5}\/api\/webhooks\/\d{17,21}\/[A-Za-z0-9_-]{40,100}$/;
// Discord sends these unsigned 64-bit values as strings. A JSON number
// could be rounded and leave us with the wrong ID for scheduled deletion.
function messageId(id) {
  return typeof id === 'string' && /^[1-9]\d{16,19}$/.test(id) && BigInt(id) <= 0xffffffffffffffffn;
}
const QUIET = 4096;   // SUPPRESS_NOTIFICATIONS
const FLAGS = 4 | QUIET;   // Also suppress embeds on messages with files.
const NO_MENTIONS = { parse: [] };

// Only real Discord webhooks are accepted. A local fake is allowed only
// when ALLOW_TEST_DISCORD is "true", which wrangler.toml never sets.
export function hookUrl(raw, cfg) {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (HOOK.test(url)) return url;
  if (cfg.ALLOW_TEST_DISCORD && TEST_HOOK.test(url)) return url;
  return null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function call(url, init, cfg) {
  return fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(cfg.DISCORD_TIMEOUT_MS) });
}

async function json(res) {
  try { return await res.json(); } catch { return null; }
}

export function deliver(hook, content, filename, bytes, cfg, type = 'application/zip') {
  return post(hook, cfg, { content, flags: FLAGS, attachments: [{ id: 0, filename }] }, { filename, bytes, type });
}

export function deliverSuggestion(hook, { content, description }, cfg) {
  return post(hook, cfg, { content, flags: QUIET, embeds: [{ description }] }, null);
}

// Posts one message. Returns:
//   delivered  - Discord returned the saved message ID and any expected file
//   failed     - Discord certainly did not save it (4xx, 429)
//   gone       - the webhook no longer exists (404/401)
//   uncertain  - no answer, timeout or 5xx: it may or may not be posted
// It retries once, and only after a short 429, which by definition was
// not saved, so a retry can never post a report twice.
async function post(hook, cfg, payload, file) {
  const data = JSON.stringify({ ...payload, allowed_mentions: NO_MENTIONS });
  for (let attempt = 0; attempt < 2; attempt++) {
    let init;
    if (file) {
      const form = new FormData();
      form.append('payload_json', data);
      form.append('files[0]', new Blob([file.bytes], { type: file.type }), file.filename);
      init = { method: 'POST', body: form };
    } else {
      init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: data };
    }
    let res;
    try { res = await call(hook + '?wait=true', init, cfg); }
    catch (e) { return { state: 'uncertain', code: e?.name === 'TimeoutError' ? 'discord-timeout' : 'discord-network' }; }
    if (res.status === 200) {
      const m = await json(res);
      const a = m?.attachments?.[0];
      // With wait=true Discord returns the created message. It can normalize
      // text, so comparing the echo would lose both deduplication and expiry.
      if (messageId(m?.id) && (!file || (a?.size === file.bytes.length && a.filename === file.filename)))
        return { state: 'delivered', message: m.id };
      return { state: 'uncertain', code: 'discord-reply' };
    }
    if (res.status === 429) {
      const m = await json(res);
      const after = Number(m?.retry_after ?? res.headers.get('retry-after'));
      if (attempt === 0 && m && m.global !== true && Number.isFinite(after) && after >= 0 && after <= 2) {
        await sleep(Math.ceil(after * 1000) + 50);
        continue;
      }
      return { state: 'failed', code: 'discord-429', retryAfter: Math.max(5, Math.ceil(Number.isFinite(after) ? after : 60)) };
    }
    await res.body?.cancel().catch(() => {});
    if (res.status === 404 || res.status === 401) return { state: 'gone', code: 'discord-' + res.status };
    if (res.status >= 400 && res.status < 500) return { state: 'failed', code: 'discord-' + res.status, retryAfter: 300 };
    return { state: 'uncertain', code: 'discord-' + (res.status >= 500 ? '5xx' : res.status) };
  }
  return { state: 'failed', code: 'discord-429', retryAfter: 5 };
}

// Retention: removes a report message, or keeps a pinned one without its
// attachment. Screenshot messages (always) are deleted even when pinned, so
// they skip the read that checks for a pin: one Discord call instead of two.
// Returns deleted, kept, wait (rate limited) or error:<code>.
const KEPT_NOTE = '\n_Diagnostic ZIP removed after the retention period. This pinned summary was kept._';
export async function expire(hook, message, cfg, alwaysDelete = false) {
  if (!messageId(message)) return 'error:bad-id';
  const url = hook + '/messages/' + message;
  let res;
  if (alwaysDelete) return remove(url, cfg);
  try { res = await call(url, { method: 'GET' }, cfg); } catch { return 'error:get-network'; }
  if (res.status === 404) return gone(res);           // Deleted by hand, or the webhook is gone.
  if (res.status === 429) return waitCode(res, 'get');
  if (res.status !== 200) { await res.body?.cancel().catch(() => {}); return 'error:get-' + res.status; }
  const m = await json(res);
  if (!m) return 'error:get-reply';
  if (m.pinned === true && !alwaysDelete) {
    if (!m.attachments?.length) return 'kept';
    const content = String(m.content ?? '').slice(0, 2000 - KEPT_NOTE.length) + KEPT_NOTE;
    try {
      res = await call(url, { method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content, attachments: [], allowed_mentions: NO_MENTIONS }) }, cfg);
    } catch { return 'error:patch-network'; }
    await res.body?.cancel().catch(() => {});
    if (res.status === 200) return 'kept';
    if (res.status === 404) return gone(res);
    return res.status === 429 ? waitCode(res, 'patch') : 'error:patch-' + res.status;
  }
  return remove(url, cfg);
}

// Deletes a message. A 404 for an unknown message counts as deleted (gone()).
async function remove(url, cfg) {
  let res;
  try { res = await call(url, { method: 'DELETE' }, cfg); } catch { return 'error:delete-network'; }
  if (res.status === 404) return gone(res);
  await res.body?.cancel().catch(() => {});
  if (res.status === 204 || res.status === 200) return 'deleted';
  return res.status === 429 ? waitCode(res, 'delete') : 'error:delete-' + res.status;
}

// A 429 as "wait:<step>:<seconds>:<scope>": how long Discord asked us to
// stop, and for what. scope is global (every webhook: Discord's global limit),
// user (this webhook) or shared (the channel or resource); anything Discord
// leaves out counts as this webhook, for a minute. Seconds are rounded up and
// kept between 1 second and a day. Numbers and a scope word only: never a URL
// or an ID, because this goes into the run log.
export const WAIT_DEFAULT_S = 60, WAIT_MAX_S = 86400;
async function waitCode(res, step) {
  const m = await json(res);
  const seconds = [res.headers.get('retry-after'), res.headers.get('x-ratelimit-reset-after'), m?.retry_after]
    .filter(v => v !== null && v !== undefined && v !== '').map(Number).filter(n => Number.isFinite(n) && n >= 0);
  const s = seconds.length ? Math.min(Math.max(Math.ceil(Math.max(...seconds)), 1), WAIT_MAX_S) : WAIT_DEFAULT_S;
  const header = String(res.headers.get('x-ratelimit-scope') ?? '').toLowerCase();
  const scope = m?.global === true || res.headers.get('x-ratelimit-global') === 'true' || header === 'global' ? 'global'
    : header === 'shared' ? 'shared' : header === 'user' ? 'user' : '-';
  return `wait:${step}:${s}:${scope}`;
}
export function parseWait(code) {
  const [, step = '-', s = '', scope = '-'] = String(code).split(':');
  const seconds = Number(s);
  return { step, seconds: Number.isInteger(seconds) && seconds >= 1 ? Math.min(seconds, WAIT_MAX_S) : WAIT_DEFAULT_S, scope };
}

// Discord error 10008 is Unknown Message: someone deleted it already.
// Anything else (10015 Unknown Webhook, no code) proves nothing, so the
// message is not counted as deleted.
async function gone(res) {
  const m = await json(res);
  return m?.code === 10008 ? 'deleted' : m?.code === 10015 ? 'error:webhook-gone' : 'error:not-found';
}

export async function notify(hook, content, cfg, labels = []) {
  try {
    // A fire-and-forget 204 cannot confirm that an alert was saved. Confirm
    // the message ID and the machine-generated labels that permit cleanup.
    const res = await call(hook + '?wait=true', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: NO_MENTIONS, flags: 4 }) }, cfg);   // Alerts do notify.
    if (res.status !== 200) { await res.body?.cancel().catch(() => {}); return false; }
    const saved = await json(res);
    return messageId(saved?.id) && labels.every(label => typeof saved.content === 'string' && saved.content.includes(label));
  } catch { return false; }
}
