// SPDX-License-Identifier: GPL-3.0-or-later
// Checks ZIP reports and text-only suggestions. Client-supplied JSON is
// never passed directly to Discord.
import { readDirectory, inflate, Rejected } from './zip.js';
import { KINDS } from './config.js';

const fail = code => { throw new Rejected(code); };
export const ID = /^WK-\d{6}-[0-9A-HJKMNP-TV-Z]{6}$/;
const CRASH = /^crash-\d{8}-\d{6}-\d{3}-\d{1,10}\.txt$/;
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const CONTROL_ALL = new RegExp(CONTROL.source, 'g');
const VERSION = /^[0-9A-Za-z.+-]{1,40}$/;
const SOURCE = /^[A-Za-z0-9 ._()-]{1,60}$/;
const LEVELS = new Set(['basic', 'standard', 'extended']);
const DAY = 86400000;

export async function sha256Hex(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(d, b => b.toString(16).padStart(2, '0')).join('');
}

// A separate, closed schema. No diagnostics, files or screenshot claims.
// ignoreBOM preserves a leading BOM so JSON.parse will reject it.
export function checkSuggestion(bytes, id) {
  let text, value;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    value = JSON.parse(text);
  } catch { fail('json-parse'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      !Object.hasOwn(value, 'title') || !Object.hasOwn(value, 'details') || Object.keys(value).length !== 2)
    fail('json-shape');
  const { title, details } = value;
  // JSON.parse silently merges duplicate names. In valid JSON every colon
  // outside a quoted string introduces one member, including escaped names.
  const members = text.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g);
  if (members?.length !== 2) fail('json-shape');
  const valid = (s, limit) => typeof s === 'string' && s.length <= limit &&
    /[^\s\p{Default_Ignorable_Code_Point}]/u.test(s) &&
    !CONTROL.test(s) && !/[\u0080-\u009f\p{Bidi_Control}\p{Surrogate}]/u.test(s);
  if (!valid(title, 100) || /[\t\r\n\u2028\u2029]/.test(title)) fail('json-title');
  if (!valid(details, 3000)) fail('json-details');
  return { id, kind: 'suggestion', title, details, screenshots: [] };
}

// A code block keeps links and Markdown inert without doubling the size of
// punctuation-heavy suggestions. Keep the heading outside the player's text.
export function suggestionMessage(r, resent) {
  const body = (r.title + '\n\n' + r.details).replace(/\r\n?/g, '\n')
    .replace(/`/g, '\u02cb').replace(/@(?=everyone|here|[!&]?\d)/gi, '\uff20');
  return {
    content: `**${resent ? '(resent) ' : ''}${KINDS.suggestion.label} ${r.id}**`,
    description: '```\n' + body + '\n```',
  };
}

export async function checkReport(bytes, headerId, cfg, now) {
  const entries = readDirectory(bytes, cfg);
  if (entries[0].name !== 'report.json') fail('json-first');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const data = [];
  for (const e of entries) {
    const out = await inflate(bytes, e);
    try { decoder.decode(out); } catch { fail('text-utf8'); }
    data.push(out);
  }
  let index;
  try { index = JSON.parse(decoder.decode(data[0])); } catch { fail('json-parse'); }
  if (!index || typeof index !== 'object' || Array.isArray(index)) fail('json-shape');
  if (index.schema !== 1) fail('json-schema');
  if (typeof index.id !== 'string' || !ID.test(index.id) || index.id !== headerId) fail('json-id');
  const created = typeof index.created === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(index.created) ?
    Date.parse(index.created) : NaN;
  if (!Number.isFinite(created) || created < now - 7 * DAY || created > now + DAY) fail('json-created');
  if (!Object.hasOwn(KINDS, index.kind)) fail('json-kind');
  if (!LEVELS.has(index.level)) fail('json-level');
  const title = index.title, description = index.description;
  if (typeof title !== 'string' || title.length > 100 || /[\r\n]/.test(title) || CONTROL.test(title)) fail('json-title');
  if (typeof description !== 'string' || description.length > 3000 || CONTROL.test(description)) fail('json-description');
  if (index.kind !== 'crash' && (!title.trim() || !description.trim())) fail('json-text');
  if (index.crash !== null && index.crash !== undefined && (typeof index.crash !== 'string' || !CRASH.test(index.crash))) fail('json-crash');
  const app = index.app;
  if (!app || typeof app !== 'object' || typeof app.version !== 'string' || !VERSION.test(app.version) ||
      typeof app.official !== 'boolean' || typeof app.source !== 'string' || !SOURCE.test(app.source)) fail('json-app');
  // report.json lists every other file, in ZIP order, with its size and hash.
  const files = index.files;
  if (!Array.isArray(files) || files.length !== entries.length - 1) fail('json-files');
  for (let i = 0; i < files.length; i++) {
    const f = files[i], e = entries[i + 1];
    if (!f || f.name !== e.name || f.bytes !== e.usize || typeof f.sha256 !== 'string' ||
        f.sha256 !== await sha256Hex(data[i + 1])) fail('json-files');
  }
  // Screenshots the player previewed and agreed to send. They follow as
  // separate uploads; only these exact files (by hash) can be attached.
  const shots = index.screenshots ?? [];
  if (!Array.isArray(shots) || shots.length > cfg.IMAGE_MAX_COUNT) fail('json-screenshots');
  const seen = new Set();
  const screenshots = shots.map((s, i) => {
    const side = v => Number.isInteger(v) && v >= 16 && v <= cfg.IMAGE_MAX_SIDE;
    if (!s || typeof s !== 'object' || s.name !== `screenshot-${i + 1}.jpg` || !Number.isInteger(s.bytes) ||
        s.bytes < 128 || s.bytes > cfg.IMAGE_MAX_BYTES || typeof s.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(s.sha256) ||
        !side(s.width) || !side(s.height) || seen.has(s.sha256)) fail('json-screenshots');
    seen.add(s.sha256);
    return { n: i + 1, sha: s.sha256, bytes: s.bytes, width: s.width, height: s.height };
  });
  return { id: index.id, kind: index.kind, level: index.level, title, description, screenshots,
           crash: index.crash || null, version: app.version, official: app.official, files: entries.length };
}

// Player text goes into Discord as plain text. allowed_mentions already
// stops every ping; this also breaks @mentions, links and Markdown so the
// message reads exactly as typed.
export function plain(text, max) {
  let s = String(text).replace(CONTROL_ALL, '').replace(/[\u202a-\u202e\u2066-\u2069]/g, '');
  s = s.replace(/([\\`*_~|\[\]()<])/g, '\\$1').replace(/^(\s*)([#>-])/gm, '$1\\$2');
  s = s.replace(/@/g, '@\u200b').replace(/(https?|discord|steam|ftp)(:\/\/)/gi, '$1\u200b$2');
  if (s.length > max) s = s.slice(0, max - 1).replace(/\\$/, '') + '\u2026';
  return s;
}

export function message(r, client, resent) {
  const lines = [
    `**${resent ? '(resent) ' : ''}${KINDS[r.kind].label} ${r.id}**`,
    `Watchkeeper ${plain(r.version, 40)}${r.official ? '' : ' (unofficial build)'} \u00b7 ${client === 'reporter' ? 'problem reporter' : 'Watchkeeper window'} \u00b7 ${r.level} diagnostics \u00b7 ${r.files} files`,
  ];
  if (r.crash) lines.push(`Crash: ${plain(r.crash, 60)}`);
  if (r.screenshots?.length) lines.push(`Screenshots: ${r.screenshots.length} (sent as separate messages)`);
  if (r.title) lines.push(`Summary: ${plain(r.title, 200)}`);
  if (r.description) lines.push('', plain(r.description, 1200));
  return lines.join('\n').slice(0, 1900);
}

export function shotMessage(kind, id, n, total, resent) {
  return `${resent ? '(resent) ' : ''}Screenshot ${n} of ${total} for **${KINDS[kind].label} ${id}**`;
}
