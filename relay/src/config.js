// SPDX-License-Identifier: GPL-3.0-or-later
// Relay settings. Every value comes from a Worker variable (wrangler.toml
// [vars] or the dashboard) and falls back to the default below. No setting
// can go above its ceiling, so a typo can't raise the limits past what the
// Free plan and Discord can take. Secrets never pass through this file.

const MiB = 1024 * 1024;

// name: [default, minimum, ceiling]
const NUMBERS = {
  MAX_UPLOAD_BYTES: [512 * 1024, 1024, 9 * MiB],  // Whole request body (the ZIP). 512 KiB keeps CPU within Workers Free.
  TEXT_MAX_ENTRIES: [24, 4, 64],                  // Text files in one ZIP.
  TEXT_MAX_ENTRY_BYTES: [1 * MiB, 1024, 4 * MiB], // One text file, uncompressed.
  TEXT_MAX_TOTAL_BYTES: [1.5 * MiB, 4096, 8 * MiB], // All text files, uncompressed (CPU: unpacking dominates).
  // Screenshots: separate JPEG uploads after their report, never inside the ZIP.
  IMAGE_MAX_COUNT: [3, 0, 5],                     // Per report; 0 = screenshots not accepted.
  IMAGE_MAX_BYTES: [512 * 1024, 1024, 2 * MiB],   // One JPEG.
  IMAGE_MAX_SIDE: [1920, 64, 4096],               // Longest side in pixels.
  IMAGE_DAILY_LIMIT: [300, 0, 3000],              // Delivered screenshots per UTC day, all reports.
  IMAGE_TOKEN_MINUTES: [60, 5, 240],              // Upload tokens expire this long after the report arrives.
  DAILY_LIMIT: [150, 0, 1000],                    // Delivered reports per UTC day, all types.
  DAILY_LIMIT_BUG: [60, 0, 1000],
  DAILY_LIMIT_CRASH: [60, 0, 1000],
  DAILY_LIMIT_FEATURE: [30, 0, 1000],
  DAILY_ATTEMPTS: [1500, 0, 20000],               // Requests that reach the gate per UTC day.
  SOURCE_HOUR: [3, 0, 100],                       // Delivered reports per source.
  SOURCE_DAY: [8, 0, 500],
  SOURCE_ATTEMPTS_HOUR: [16, 0, 500],             // Attempts per source, rejected ones and screenshots included
  SOURCE_ATTEMPTS_DAY: [48, 0, 2000],             // (a report with 3 screenshots is 4 attempts).
  MAX_TRIES: [3, 1, 10],                          // Sends of one report ID.
  DUPLICATE_DAYS: [7, 1, 30],
  RETENTION_DAYS: [90, 1, 365],
  RETENTION_TEST_MINUTES: [0, 0, 60],            // Retention tests only; see retentionMs below.
  DISCORD_TIMEOUT_MS: [10000, 1000, 30000],
  RETENTION_BATCH: [20, 1, 23],                   // Messages per retention run, every 15 minutes: 2 Discord calls each,
                                                  // plus 2 gate calls and an alert (2 more): 50 subrequests at most.
};

export const PROTOCOL_CEILING = 9;

export function config(env = {}) {
  const c = {};
  for (const [name, [fallback, min, max]] of Object.entries(NUMBERS)) {
    const raw = env[name];
    let v = fallback;
    if (raw !== undefined && raw !== null && raw !== '') {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= min) v = Math.min(n, max);
    }
    c[name] = v;
  }
  // Fail closed: the relay accepts reports only when this is exactly "true".
  c.ENABLED = String(env.RELAY_ENABLED ?? '').trim().toLowerCase() === 'true';
  const protocols = String(env.PROTOCOLS ?? '1').split(',').map(s => Number(s.trim()))
    .filter(n => Number.isInteger(n) && n >= 1 && n <= PROTOCOL_CEILING);
  c.PROTOCOLS = protocols.length ? [...new Set(protocols)] : [1];
  // Discord is reached only at this origin. Tests point it at a local fake;
  // anything else in production is refused (see discordBase in discord.js).
  c.DISCORD_API = String(env.DISCORD_API ?? 'https://discord.com/api/v10');
  c.ALLOW_TEST_DISCORD = String(env.ALLOW_TEST_DISCORD ?? '') === 'true';
  const until = Date.parse(String(env.RETENTION_TEST_UNTIL ?? ''));
  c.RETENTION_TEST_UNTIL = Number.isFinite(until) ? until : 0;
  return c;
}

// A retention test may shorten retention to minutes, but only while all of
// these hold, so a leftover test variable can never shorten production
// retention: RETENTION_DAYS is 1 (test mode; production uses 90), and
// RETENTION_TEST_UNTIL is a time in the future, at most 12 hours away. After
// that time it lapses by itself. Neither variable is in wrangler.toml, and a
// plain `wrangler deploy` removes variables that are not in it.
export const TEST_WINDOW_MS = 12 * 3600000;
export function retentionTest(cfg, now) {
  return cfg.RETENTION_TEST_MINUTES > 0 && cfg.RETENTION_DAYS === 1 &&
    cfg.RETENTION_TEST_UNTIL > now && cfg.RETENTION_TEST_UNTIL - now <= TEST_WINDOW_MS;
}
export function retentionMs(cfg, now) {
  return retentionTest(cfg, now) ? cfg.RETENTION_TEST_MINUTES * 60000 : cfg.RETENTION_DAYS * 86400000;
}

export const KINDS = {
  bug: { secret: 'DISCORD_WEBHOOK_BUG', limit: 'DAILY_LIMIT_BUG', label: 'Bug report' },
  crash: { secret: 'DISCORD_WEBHOOK_CRASH', limit: 'DAILY_LIMIT_CRASH', label: 'Crash report' },
  suggestion: { secret: 'DISCORD_WEBHOOK_FEATURE', limit: 'DAILY_LIMIT_FEATURE', label: 'Feature request' },
};
