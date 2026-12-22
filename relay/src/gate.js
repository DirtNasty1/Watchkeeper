// SPDX-License-Identifier: GPL-3.0-or-later
// The relay's only state: one SQLite-backed Durable Object named "gate".
// Each method is synchronous from start to finish, so a Durable Object runs
// it without interleaving another request; concurrent submissions can't
// both pass a limit or a duplicate check.
//
// Stored: counters, keyed source hashes (never addresses), report IDs with
// ZIP hashes for duplicate detection, the declared screenshots of each
// report (hash, size, dimensions) with a hashed single-use upload token, and
// Discord message IDs for deletion. No report text, image or file contents
// are ever stored.

import { retentionMs, retentionTest } from './config.js';

const HOUR = 3600000, DAY = 86400000;
export const SENDING_STALE_MS = 120000;   // A send that never finished counts as uncertain.

// A stale reservation can mean Discord accepted a message while the gate
// was unreachable. It is unsafe to post it again just because time passed.
function inFlight(row, now) {
  if (row?.state === 'alerted') return { result: 'uncertain', code: 'receipt' };
  if (row?.state !== 'sending') return null;
  return row.updated >= now - SENDING_STALE_MS ? { result: 'pending', retryAfter: 30 } :
    { result: 'uncertain', code: 'receipt' };
}

const dayOf = t => new Date(t).toISOString().slice(0, 10);
const toMidnight = t => Math.max(1, Math.ceil((DAY - (t % DAY)) / 1000));

export class GateCore {
  constructor(storage) {
    this.storage = storage;
    this.sql = storage.sql;
    for (const q of [
      'CREATE TABLE IF NOT EXISTS counters(day TEXT NOT NULL, name TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, name))',
      'CREATE TABLE IF NOT EXISTS sources(src TEXT NOT NULL, type TEXT NOT NULL, at INTEGER NOT NULL)',
      'CREATE INDEX IF NOT EXISTS sources_by_src ON sources(src, type, at)',
      'CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, sha TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL, updated INTEGER NOT NULL)',
      'CREATE INDEX IF NOT EXISTS reports_by_sha ON reports(sha)',
      'CREATE TABLE IF NOT EXISTS deliveries(message TEXT PRIMARY KEY, report TEXT NOT NULL, kind TEXT NOT NULL, posted INTEGER NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL, attempts INTEGER NOT NULL, next INTEGER NOT NULL, error TEXT, hook TEXT NOT NULL)',
      'CREATE INDEX IF NOT EXISTS deliveries_by_next ON deliveries(next)',
      'CREATE TABLE IF NOT EXISTS meta(name TEXT PRIMARY KEY, value TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS shots(report TEXT NOT NULL, n INTEGER NOT NULL, sha TEXT NOT NULL, bytes INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, total INTEGER NOT NULL, token TEXT, expires INTEGER NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(report, n))',
    ]) this.sql.exec(q);
    // Added with screenshots: image messages are always deleted at their date.
    try { this.sql.exec("ALTER TABLE deliveries ADD COLUMN type TEXT NOT NULL DEFAULT 'report'"); } catch { /* already there */ }
  }
  rows(q, ...b) { return this.sql.exec(q, ...b).toArray(); }
  one(q, ...b) { return this.rows(q, ...b)[0]; }
  count(day, name) { return this.one('SELECT n FROM counters WHERE day=? AND name=?', day, name)?.n ?? 0; }
  bump(day, name) {
    this.sql.exec('INSERT INTO counters(day, name, n) VALUES(?, ?, 1) ON CONFLICT(day, name) DO UPDATE SET n=n+1', day, name);
  }
  since(src, type, from) {
    return this.one('SELECT COUNT(*) AS n, MIN(at) AS first FROM sources WHERE src=? AND type=? AND at>?', src, type, from);
  }
  sending(now, kind) {
    const stale = now - SENDING_STALE_MS;
    return kind ? this.one("SELECT COUNT(*) AS n FROM reports WHERE state='sending' AND updated>=? AND kind=?", stale, kind).n :
      this.one("SELECT COUNT(*) AS n FROM reports WHERE state='sending' AND updated>=?", stale).n;
  }
  sendingShots(now) {
    return this.one("SELECT COUNT(*) AS n FROM shots WHERE state='sending' AND updated>=?", now - SENDING_STALE_MS).n;
  }
  // Per-source windows: a rolling hour and a rolling day.
  sourceLimit(src, type, hourMax, dayMax, now) {
    const h = this.since(src, type, now - HOUR);
    if (h.n >= hourMax) return Math.max(1, Math.ceil((h.first + HOUR - now) / 1000));
    const d = this.since(src, type, now - DAY);
    if (d.n >= dayMax) return Math.max(1, Math.ceil((d.first + DAY - now) / 1000));
    return 0;
  }

  // Before the body is read. Counts the attempt only if it is let through,
  // so a blocked flood adds no rows.
  // Screenshots share the attempt limits (per source and in total) but have
  // their own daily cap instead of the report cap.
  admit({ src, now, cfg, type = 'report' }) {
    return this.storage.transactionSync(() => {
      const day = dayOf(now);
      const full = type === 'image' ? this.count(day, 'images') + this.sendingShots(now) >= cfg.IMAGE_DAILY_LIMIT :
        this.count(day, 'delivered') + this.sending(now) >= cfg.DAILY_LIMIT;
      if (full || this.count(day, 'attempts') >= cfg.DAILY_ATTEMPTS)
        return { result: 'limited', scope: 'daily', retryAfter: toMidnight(now) };
      const wait = this.sourceLimit(src, 'attempt', cfg.SOURCE_ATTEMPTS_HOUR, cfg.SOURCE_ATTEMPTS_DAY, now);
      if (wait) return { result: 'limited', scope: 'source', retryAfter: wait };
      this.bump(day, 'attempts');
      this.sql.exec('INSERT INTO sources(src, type, at) VALUES(?, ?, ?)', src, 'attempt', now);
      return { ok: true };
    });
  }

  // After the ZIP passed every check. Claims the report ID so a second copy
  // sent at the same moment is told it is already being sent.
  reserve({ id, sha, kind, src, hook, now, cfg, limitKey }) {
    return this.storage.transactionSync(() => {
      if (this.one('SELECT value FROM meta WHERE name=?', 'disabled:' + kind)?.value === hook)
        return { result: 'unavailable', code: 'webhook-gone' };
      const row = this.one('SELECT * FROM reports WHERE id=?', id);
      const same = this.one("SELECT id FROM reports WHERE sha=? AND state='delivered'", sha);
      // Same report, same bytes: whoever sends it has the whole report, so it
      // may get fresh screenshot tokens (see tokens()).
      if (same || row?.state === 'delivered') return { result: 'duplicate', same: row?.state === 'delivered' && row.sha === sha };
      const pending = inFlight(row, now);
      if (pending) return pending;
      if (row && row.tries >= cfg.MAX_TRIES) return { result: 'rejected', code: 'too-many-tries' };
      const day = dayOf(now);
      if (this.count(day, 'delivered') + this.sending(now) >= cfg.DAILY_LIMIT ||
          this.count(day, 'delivered:' + kind) + this.sending(now, kind) >= cfg[limitKey])
        return { result: 'limited', scope: 'daily', retryAfter: toMidnight(now) };
      const wait = this.sourceLimit(src, 'delivered', cfg.SOURCE_HOUR, cfg.SOURCE_DAY, now);
      if (wait) return { result: 'limited', scope: 'source', retryAfter: wait };
      // A send that ended uncertain may have reached
      // Discord, so the next copy is marked "(resent)".
      const resent = row?.state === 'uncertain';
      this.sql.exec(`INSERT INTO reports(id, sha, kind, state, tries, updated) VALUES(?, ?, ?, 'sending', 1, ?)
        ON CONFLICT(id) DO UPDATE SET sha=excluded.sha, kind=excluded.kind, state='sending', tries=tries+1, updated=excluded.updated`,
        id, sha, kind, now);
      return { ok: true, resent, attempt: (row?.tries ?? 0) + 1 };
    });
  }

  commit(a) { return this.finishSend(a, false); }
  commitShot(a) { return this.finishSend(a, true); }

  // A separate RPC prevents a new Worker from replaying commit() on an
  // older gate that cannot recognize a repeated receipt during rollout.
  recoverDelivery(a) {
    if (!a.attempt || !a.sha || !['delivered', 'failed', 'uncertain'].includes(a.state) ||
        (a.state === 'delivered') !== !!a.message) return { ok: false };
    return this.finishSend(a, a.n != null);
  }

  // A failed RPC can mean either the transaction or only its reply was lost.
  // Confirm the exact receipt first. A replay must not spend quota twice,
  // renew the deletion deadline or overwrite another attempt's result.
  finishSend({ id, n, src, sha, attempt, kind, state, message, hook, now, cfg }, image) {
    return this.storage.transactionSync(() => {
      const delivered = state === 'delivered';
      const type = image ? 'image' : 'report';
      const label = image ? id + ' screenshot ' + n : id;
      if (delivered && !message) return { ok: false };
      const row = image ?
        this.one('SELECT s.state, s.tries, s.sha, r.kind FROM shots s JOIN reports r ON r.id=s.report WHERE s.report=? AND s.n=?', id, n) :
        this.one('SELECT state, tries, sha, kind FROM reports WHERE id=?', id);
      // In-flight workers from the previous deployment omit attempt and sha.
      if (!row || row.kind !== kind || (attempt != null && row.tries !== attempt) ||
          (sha != null && row.sha !== sha)) return { ok: false };
      if (row.state !== 'sending' && row.state !== 'alerted') {
        if (delivered && row.state === 'delivered') {
          const prior = this.one('SELECT report, kind, type, hook FROM deliveries WHERE message=?', message);
          return { ok: !!prior && prior.report === label && prior.kind === kind && prior.type === type && prior.hook === hook };
        }
        return { ok: !delivered && row.state === state };
      }
      if (image) {
        this.sql.exec(`UPDATE shots SET state=?, updated=?, token=CASE WHEN ?='delivered' THEN NULL ELSE token END
          WHERE report=? AND n=?`, state, now, state, id, n);
      } else {
        this.sql.exec('UPDATE reports SET state=?, updated=? WHERE id=?', state, now, id);
      }
      if (!delivered) return { ok: true };
      const due = now + retentionMs(cfg, now);
      this.sql.exec(`INSERT INTO deliveries(message, report, kind, posted, due, state, attempts, next, error, hook, type)
        VALUES(?, ?, ?, ?, ?, 'pending', 0, ?, NULL, ?, ?)`, message, label, kind, now, due, due, hook, type);
      const day = dayOf(now);
      if (image) this.bump(day, 'images');
      else {
        this.bump(day, 'delivered');
        this.bump(day, 'delivered:' + kind);
        this.sql.exec('INSERT INTO sources(src, type, at) VALUES(?, ?, ?)', src, 'delivered', now);
      }
      return { ok: true };
    });
  }

  // Records a delivered report's screenshots and stores each new token's
  // hash. A token is tied to one report, one position and one image hash,
  // expires, and is cleared when that screenshot arrives. Screenshots
  // already delivered get no token.
  tokens({ id, sha, shots, hashes, expires, now }) {
    return this.storage.transactionSync(() => {
      const report = this.one('SELECT state, sha FROM reports WHERE id=?', id);
      if (!report || report.state !== 'delivered' || report.sha !== sha) return { granted: [], delivered: [] };
      const granted = [], delivered = [];
      for (const s of shots) {
        const row = this.one('SELECT state, sha FROM shots WHERE report=? AND n=?', id, s.n);
        if (row?.state === 'delivered') { delivered.push(s.n); continue; }
        if (row && row.sha !== s.sha) continue;   // Impossible for the same report bytes.
        this.sql.exec(`INSERT INTO shots(report, n, sha, bytes, width, height, total, token, expires, state, tries, updated)
          VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 0, ?)
          ON CONFLICT(report, n) DO UPDATE SET token=excluded.token, expires=excluded.expires,
            updated=CASE WHEN shots.state IN ('sending','alerted') THEN shots.updated ELSE excluded.updated END`,
          id, s.n, s.sha, s.bytes, s.width, s.height, shots.length, hashes[s.n - 1], expires, now);
        granted.push(s.n);
      }
      return { granted, delivered };
    });
  }

  // Before a screenshot is posted. Every failure that could reveal whether
  // a token exists answers the same 'token' code.
  claimShot({ id, n, sha, token, width, height, hooks, now, cfg }) {
    return this.storage.transactionSync(() => {
      const report = this.one('SELECT state, kind FROM reports WHERE id=?', id);
      const row = this.one('SELECT * FROM shots WHERE report=? AND n=?', id, n);
      if (!report || report.state !== 'delivered' || !row) return { result: 'rejected', code: 'token' };
      if (row.state === 'delivered') return row.sha === sha ? { result: 'duplicate' } : { result: 'rejected', code: 'token' };
      if (row.token !== token) return { result: 'rejected', code: 'token' };
      if (row.expires <= now) return { result: 'rejected', code: 'token-expired' };
      if (row.sha !== sha || row.width !== width || row.height !== height) return { result: 'rejected', code: 'image-mismatch' };
      if (this.one('SELECT value FROM meta WHERE name=?', 'disabled:' + report.kind)?.value === hooks[report.kind])
        return { result: 'unavailable', code: 'webhook-gone' };
      const pending = inFlight(row, now);
      if (pending) return pending;
      if (row.tries >= cfg.MAX_TRIES) return { result: 'rejected', code: 'too-many-tries' };
      const day = dayOf(now);
      if (this.count(day, 'images') + this.sendingShots(now) >= cfg.IMAGE_DAILY_LIMIT)
        return { result: 'limited', scope: 'daily', retryAfter: toMidnight(now) };
      const resent = row.state === 'uncertain';
      this.sql.exec("UPDATE shots SET state='sending', tries=tries+1, updated=? WHERE report=? AND n=?", now, id, n);
      return { ok: true, kind: report.kind, total: row.total, resent, attempt: row.tries + 1 };
    });
  }

  // Discord said this webhook no longer exists. Sending that type stops
  // until the secret is replaced (the stored fingerprint then differs).
  disable({ kind, hook }) {
    this.sql.exec('INSERT OR REPLACE INTO meta(name, value) VALUES(?, ?)', 'disabled:' + kind, hook);
    return { ok: true };
  }

  // ---- Retention ----
  due({ now, limit, skip = [] }) {
    const held = skip.filter(h => /^[0-9a-f]{16}$/.test(h));
    return this.rows(`SELECT message, report, kind, attempts, hook, type FROM deliveries
      WHERE state IN ('pending', 'error') AND next<=?${held.length ? ` AND hook NOT IN (${held.map(() => '?').join(',')})` : ''}
      ORDER BY due LIMIT ?`, now, ...held, limit);
  }
  // deleted/kept: finished, the row goes. error: retried with back-off
  // (1 h, 2 h, 4 h ... at most a day), never given up on.
  settle(a) {
    return this.storage.transactionSync(() => this.settleOne(a));
  }
  settleOne({ message, outcome, error, now }) {
    if (outcome === 'deleted' || outcome === 'kept') {
      this.sql.exec('DELETE FROM deliveries WHERE message=?', message);
    } else {
      const r = this.one('SELECT attempts FROM deliveries WHERE message=?', message);
      if (!r) return { ok: true };
      const wait = Math.min(DAY, HOUR * 2 ** Math.min(r.attempts, 5));
      this.sql.exec("UPDATE deliveries SET state='error', attempts=attempts+1, next=?, error=? WHERE message=?",
        now + wait, String(error || 'unknown').slice(0, 60), message);
    }
    return { ok: true };
  }
  // A retention run uses two gate calls in all, whatever its batch size, so
  // its subrequests stay within the Free plan's 50 even if Durable Object
  // calls count toward them: begin (clean-up + due messages) and finish
  // (every outcome + status). Outcomes are settled together at the end; if
  // a run stops early, the next one finds those messages deleted or trimmed
  // and settles them then.
  // Discord rate limits: "until" times in meta, as 'hold:<webhook print>'
  // or 'hold:*' for Discord's global limit. Kept in the Durable Object's
  // storage, so they outlast Worker restarts and redeploys. A held webhook's
  // messages stay pending, untouched, and are picked up once the hold ends.
  holds({ now }) {
    const out = {};
    for (const r of this.rows("SELECT name, value FROM meta WHERE name LIKE 'hold:%'")) {
      const until = Number(r.value);
      if (until > now) out[r.name.slice(5)] = until;
    }
    return out;
  }
  begin({ now, cfg, limit }) {
    const { dropped } = this.cleanup({ now, cfg });
    const holds = this.holds({ now });
    if (holds['*']) return { dropped, due: [], holds };
    return { dropped, due: this.due({ now, limit, skip: Object.keys(holds) }), holds };
  }
  finish({ results, holds = [], now }) {
    this.storage.transactionSync(() => {
      for (const r of results) this.settleOne({ ...r, now });
      for (const h of holds) {
        if (!(h.hook === '*' || /^[0-9a-f]{16}$/.test(h.hook)) || !Number.isFinite(h.until)) continue;
        const until = Math.min(h.until, now + 86400000);
        const prior = Number(this.one('SELECT value FROM meta WHERE name=?', 'hold:' + h.hook)?.value ?? 0);
        if (until > prior) this.sql.exec('INSERT OR REPLACE INTO meta(name, value) VALUES(?, ?)', 'hold:' + h.hook, String(until));
      }
    });
    return this.status({ now });
  }
  // Overdue = more than a day past its deletion date.
  status({ now }) {
    const overdue = this.rows('SELECT report, error, attempts FROM deliveries WHERE due<? ORDER BY due LIMIT 10', now - DAY);
    const total = this.one('SELECT COUNT(*) AS n FROM deliveries WHERE due<?', now - DAY).n;
    const pending = this.one('SELECT COUNT(*) AS n FROM deliveries').n;
    const last = Number(this.one('SELECT value FROM meta WHERE name=?', 'alerted')?.value ?? 0);
    // If storage failed for the whole request, only the pre-send claim may
    // have survived. Surface these IDs through the existing private alert.
    const stale = now - SENDING_STALE_MS;
    // Oldest first. Row eleven signals a backlog and is never acknowledged
    // until it is actually named in a later alert. Include legacy orphans.
    const unresolved = this.rows(`SELECT id, kind, 0 AS n, updated, tries FROM reports WHERE state='sending' AND updated<?
      UNION ALL SELECT s.report, COALESCE(r.kind,'unknown'), s.n, s.updated, s.tries FROM shots s LEFT JOIN reports r ON r.id=s.report
      WHERE s.state='sending' AND s.updated<? ORDER BY updated, id, n LIMIT 11`, stale, stale);
    return { overdue: total, sample: overdue, pending, unresolved, lastAlert: last };
  }
  alerted({ now, named = [] }) {
    // An alert is an acknowledgement of these exact claims, never delivery
    // of the reports themselves. A newer attempt or a late commit wins.
    return this.storage.transactionSync(() => {
      for (const { id, n, tries, updated } of named) {
        if (n === 0) {
          this.sql.exec(`UPDATE reports SET state='alerted', updated=?
            WHERE id=? AND state='sending' AND tries=? AND updated=?`, now, id, tries, updated);
        } else {
          this.sql.exec(`UPDATE shots SET state='alerted', updated=?
            WHERE report=? AND n=? AND state='sending' AND tries=? AND updated=?`, now, id, n, tries, updated);
        }
      }
      this.sql.exec('INSERT OR REPLACE INTO meta(name, value) VALUES(?, ?)', 'alerted', String(now));
      return { ok: true };
    });
  }
  // Messages posted through a webhook that has since been replaced can't be
  // deleted by the relay. They are reported daily for two weeks past their
  // date, then dropped from tracking with a final count in the alert.
  cleanup({ now, cfg }) {
    return this.storage.transactionSync(() => {
      const dropped = this.one("SELECT COUNT(*) AS n FROM deliveries WHERE error IN ('webhook-replaced', 'webhook-gone') AND due<?", now - 14 * DAY).n;
      this.sql.exec("DELETE FROM deliveries WHERE error IN ('webhook-replaced', 'webhook-gone') AND due<?", now - 14 * DAY);
      this.sql.exec('DELETE FROM sources WHERE at<?', now - 2 * DAY);
      this.sql.exec('DELETE FROM counters WHERE day<?', dayOf(now - 2 * DAY));
      // An outage has no fixed deadline. Never age out an unfinished claim
      // before a confirmed alert names it. Keep delivered siblings too:
      // the parent ZIP can refresh tokens for any missing screenshot.
      const cutoff = now - cfg.DUPLICATE_DAYS * DAY;
      this.sql.exec(`DELETE FROM reports WHERE updated<? AND state<>'sending'
        AND (state<>'alerted' OR updated<?)
        AND NOT EXISTS (SELECT 1 FROM shots WHERE report=reports.id AND
          (state='sending' OR (state='alerted' AND updated>=?)))`, cutoff, cutoff - DAY, cutoff - DAY);
      this.sql.exec(`DELETE FROM shots WHERE state<>'sending' AND (state<>'alerted' OR updated<?)
        AND NOT EXISTS (SELECT 1 FROM reports WHERE id=shots.report)`, cutoff - DAY);
      this.sql.exec("UPDATE shots SET token=NULL WHERE token IS NOT NULL AND expires<?", now);
      this.sql.exec("DELETE FROM meta WHERE name LIKE 'hold:%' AND CAST(value AS INTEGER)<=?", now);
      // Retention test: messages already waiting (test messages, since the
      // test needs RETENTION_DAYS 1) fall due on the shortened period too.
      if (retentionTest(cfg, now)) {
        const ms = retentionMs(cfg, now);
        this.sql.exec("UPDATE deliveries SET due=posted+?, next=posted+? WHERE state='pending' AND due>posted+?", ms, ms, ms);
      }
      return { ok: true, dropped };
    });
  }
}
