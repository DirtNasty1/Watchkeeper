# Watchkeeper report relay

A Cloudflare Worker (Workers Free plan) that receives problem reports from
Watchkeeper and the standalone problem reporter, checks them, and posts each
one to a private Discord channel:

- `bug-reports`
- `crash-reports`
- `feature-requests`

**Status:** in production since 19 Dec 2026
(`watchkeeper-reports.watchkeeper-app.workers.dev`): each report type posts to
its own private channel, with 90-day retention.

**Deploying:** `wrangler.toml` keeps `RELAY_ENABLED = "false"`, so a plain
`npx wrangler deploy` turns reports off (fail safe). To deploy with reports on,
run `npx wrangler deploy --var RELAY_ENABLED:true` from this folder, and pass no
other `--var`: every other setting, including `RETENTION_DAYS = "90"`, comes
from `wrangler.toml`. Check the variables the deploy prints.

## Files

| File | What it does |
|---|---|
| `src/relay.js` | Protocol 1 request handling and the retention run (every 15 minutes) |
| `src/zip.js` | Strict ZIP reader; inflates behind byte limits |
| `src/image.js` | Screenshot check: baseline JFIF JPEG, no metadata, size limits (never decodes pixels) |
| `src/report.js` | ZIP manifest checks, text-only suggestion checks and Discord message formatting |
| `src/gate.js` | The Durable Object's logic: limits, duplicates, retention records |
| `src/discord.js` | Webhook calls: post, delete or trim, alert |
| `src/config.js` | Variables with defaults and hard ceilings |
| `src/worker.js` | Cloudflare entry point (thin) |
| `wrangler.toml` | Worker settings. **Contains no secrets.** |
| `test/test-relay.mjs` | Relay test suite (Node, no network) |
| `test/fake.mjs` | Test doubles: Durable Object storage on node:sqlite, simulated Discord on 127.0.0.1, ZIP writer |
| `test/dev-server.mjs` | Runs the relay locally for the client tests |

## Text-only suggestions (local preview)

This protocol 1 addition is for review. Deploying the updated relay is a
separate step. Older relays may return HTTP 415. A client must never switch
a declined text-only submission to a diagnostic ZIP.

```http
POST /v1/reports
Content-Type: application/json
Content-Length: <body length in bytes>
Watchkeeper-Protocol: 1
Watchkeeper-Report-Id: WK-YYMMDD-XXXXXX
Watchkeeper-Report-Sha256: <lowercase hex SHA-256 of the exact body bytes>
Watchkeeper-Client: app/<version>

{"title":"Route planner","details":"Remember my waypoints."}
```

The body must be UTF-8 JSON without a BOM. The only optional media type
parameter is `charset=utf-8`. The byte limit is the smaller of 20 KiB and
`MAX_UPLOAD_BYTES`. Use the same ID format and client header as ZIP reports.
No compression, chunked transfer, screenshot or upload token headers.

- Supply both nonblank strings exactly once, with no other keys. The title
  is a single line up to 100 UTF-16 code units. Details allow 3,000 units,
  including line breaks and tabs. Other control characters, bidirectional
  formatting controls and unpaired surrogates are rejected.
- The relay assigns the suggestion type. Discord gets a feature request
  heading with the report ID and one plain text embed with the title and
  details. The display normalizes CR and CRLF to LF and substitutes lookalikes
  for backticks and mention markers to keep formatting inert. Mentions and
  notifications are disabled. No ZIPs, screenshots or upload tokens accompany
  this message. Existing `application/zip` submissions are unchanged, including
  suggestions from older clients.
- The standard protocol 1 response and retry rules apply. Resend the same
  ID and exact bytes on retry. The gate keys a suggestion by its ID and
  body hash. Separate requests with identical text can each be delivered.
  Reusing a delivered ID with changed text returns a rejection. The shared
  report limits and feature request cap apply. The gate never stores the
  submitted text and the relay logs only status codes.
- With `wait=true`, a successful Discord response with a valid message ID
  confirms a suggestion even when Discord normalizes the displayed text.
  The relay stores that ID for deletion. ZIPs and screenshots also require
  a matching attachment name and size. If the response is lost entirely,
  delivery remains uncertain and the relay has no message ID to delete.
  A manual retry can then create a second copy. Check the private channel
  for the request ID when investigating an unconfirmed send.
- Suggestions follow the report retention schedule. A pinned suggestion
  keeps its full text since there is no attachment to remove.

## Recovering a Discord delivery

The gate reserves each report or screenshot before the relay posts it.
Once Discord returns a message ID, one SQLite transaction saves that ID
for deletion, marks the upload delivered, updates limits and consumes
any screenshot token. A token-grant failure after a successful ZIP upload
is separate. The client can resubmit the ZIP to recover missing tokens.

If the transaction or its reply fails, the Worker retries the database
operation up to twice on fresh gate connections, stopping on overload.
This applies to successful, refused and uncertain sends. Recovery requires
the original attempt number and content hash. It never posts to Discord
again, charges the quota twice or resets a deletion deadline. Recording a
refusal lets the player retry. After an uncertain Discord reply, the
player can still choose to retry and that post is marked "(resent)".
The Worker and gate ship together using the existing tables.

If Discord confirmed delivery but storage cannot confirm the receipt, the
client gets `uncertain` with code `receipt` and no upload tokens. Another
request with the same ID checks the reservation.
An unfinished send returns `pending` for two minutes and then `uncertain`
while the reservation exists. The relay will not post a second copy for
that reservation. This differs from losing Discord's response entirely,
where the relay received no message ID in the first place.

### When a receipt needs manual review

When storage and the alert channel are available, the private retention
alert in `#bug-reports` lists up to ten unresolved IDs, oldest first,
including screenshot numbers. The alert contains no feedback text,
attachments or webhook addresses.

Check each ID promptly in the original private channel. For a screenshot
marked `unknown`, check all three private channels. If you find a post,
compare its Discord message ID against `deliveries` and remove any
untracked copy by hand. An interrupted save can also follow a refusal
that left no post. A confirmed alert does not prove a post was deleted.

There is no age cutoff for an unreported claim. The relay requests
`wait=true` and checks the returned alert ID and each listed label.
Only those exact claims leave the queue, in the same transaction as the
alert timestamp. A lost acknowledgement can repeat an alert. Entries
beyond the first ten remain queued for subsequent daily alerts. Related
screenshots stay with their parent to prevent another upload of a
delivered image. Duplicate protection continues for `DUPLICATE_DAYS`
plus one day after confirmation (eight days by default).

Use this read-only query to list the full backlog awaiting an alert.

```sql
SELECT id, kind, 0 AS screenshot, updated FROM reports
WHERE state='sending' AND updated < (unixepoch()-120)*1000
UNION ALL
SELECT s.report, COALESCE(r.kind,'unknown'), s.n, s.updated FROM shots s LEFT JOIN reports r ON r.id=s.report
WHERE s.state='sending' AND s.updated < (unixepoch()-120)*1000
ORDER BY updated, id, screenshot
```

## Screenshots

Screenshots are never inside the report ZIP. `report.json` lists each one
(`screenshots`: name, bytes, SHA-256, width, height), and the client sends
them afterwards, one request each:

```
POST /v1/screenshots
Content-Type: image/jpeg
Watchkeeper-Protocol: 1
Watchkeeper-Report-Id: WK-YYMMDD-XXXXXX
Watchkeeper-Screenshot: 1..3
Watchkeeper-Upload-Token: <from the report's reply>
Watchkeeper-Screenshot-Sha256: <hex>
```

- **Tokens:** a delivered report's reply carries one token per declared
  screenshot (`screenshotTokens`, `tokenExpiresInSeconds`). Tokens are
  random, stored only as hashes, bound to the report, the screenshot number
  and the hash `report.json` declared, expire after `IMAGE_TOKEN_MINUTES`,
  and are spent when the screenshot is delivered.
- **Retrying:** sending the same report again returns `duplicate` (nothing is
  posted) with fresh tokens for screenshots that haven't arrived, so a client
  can retry one screenshot without the report being posted twice.
- **Checks:** size, the declared hash, width and height, and the JPEG
  structure (JFIF, baseline, 8-bit). Exif, XMP, ICC, IPTC and comments are
  refused, not stripped: the client removes them before the player consents.
- **Limits:** each screenshot request counts as an attempt for its sender and
  for the day, and screenshots have their own daily cap. A refused request
  never uses up a token.
- **Report IDs** travel in headers, never in URLs, so they stay out of
  request logs.

## Running the tests

```
node relay/test/test-relay.mjs
```

The tests also run as part of `npm test` and `prepare-release.ps1`.
`desktop/TestSubmit.cs` sends real Watchkeeper reports through
`dev-server.mjs`.

## Secrets

Set them with `Set-RelaySecrets.ps1` in this folder (`-Channels Test` sends
every kind to `#report-testing`; `-Channels Production` asks for the three
channels' webhooks). Input is hidden and checked with a read-only request.
Never put them in a file.

| Secret | Value |
|---|---|
| `DISCORD_WEBHOOK_BUG` | Webhook URL of `#bug-reports` |
| `DISCORD_WEBHOOK_CRASH` | Webhook URL of `#crash-reports` |
| `DISCORD_WEBHOOK_FEATURE` | Webhook URL of `#feature-requests` |
| `SOURCE_HASH_KEY` | At least 32 random characters, used to hash sender addresses |

Webhook URLs must be `https://discord.com/api/webhooks/...`; anything else is
refused. Without these secrets, or without `RELAY_ENABLED = "true"`, every
report is refused (fail closed).

## Switches

**Emergency off:** set the variable `RELAY_ENABLED` to `false` in Workers →
watchkeeper-reports → Settings → Variables. It takes effect when saved.
`wrangler.toml` ships with it set to `false`; it is set to `true` only at
go-live.

**One channel off:** delete or regenerate its webhook in Discord. The relay
sees 404 and stops posting that type until the secret is replaced.

**Everything off:** disable the workers.dev route in the dashboard.

## Limits

All limits are Worker variables in `wrangler.toml`; each has a hard ceiling in
`src/config.js`.

| Variable | Default |
|---|---|
| `MAX_UPLOAD_BYTES` | 512 KiB (larger ZIPs exceed the Free plan CPU budget; the client says so and offers Save) |
| `TEXT_MAX_ENTRIES` / `TEXT_MAX_ENTRY_BYTES` / `TEXT_MAX_TOTAL_BYTES` | 24 / 1 MiB / 1.5 MiB unpacked (CPU budget; the client checks it before consent) |
| `IMAGE_MAX_COUNT` / `IMAGE_MAX_BYTES` / `IMAGE_MAX_SIDE` | 3 per report / 512 KiB / 1920 px |
| `IMAGE_DAILY_LIMIT` | 300 screenshots per UTC day |
| `IMAGE_TOKEN_MINUTES` | 60 |
| `DAILY_LIMIT` (bug / crash / feature) | 150 (60 / 60 / 30) delivered per UTC day |
| `SOURCE_HOUR` / `SOURCE_DAY` | 3 / 8 delivered per sender |
| `SOURCE_ATTEMPTS_HOUR` / `SOURCE_ATTEMPTS_DAY` | 16 / 48 attempts per sender, refused requests and screenshots included (a report with 3 screenshots is 4 attempts) |
| `DUPLICATE_DAYS` | 7 |
| `RETENTION_DAYS` | 90 |

## Retention

A Cron Trigger every 15 minutes deletes report messages once they are 90 days
old, oldest first, up to 20 messages a run.
Screenshot messages are always deleted at that point, even when pinned.

**Capacity, measured (19 Dec 2026, test relay, one webhook, a backlog of
about 75 messages cleared in 5 hours):** Discord allowed 3-16 deletions in a
run, usually 3-4, then answered 429 with a wait of 1602-1798 seconds, scope
`user`, so only every other run could delete. Over the last 3.5 hours of the
backlog that averaged about 11 messages an hour, roughly 270 a day; the worst
sustained rate seen was 3 every 30 minutes, about 145 a day. Discord's 429s
came on reads as well as deletions, so both count. Since then screenshot
messages are deleted without a read first (they are deleted even when
pinned), one Discord call instead of two; that should raise the rate for
screenshots, but it has **not been measured live**. Plan on the measured
figures. The 1920-a-day figure (96 runs x 20) is only the relay's own ceiling.
The most that can arrive is 450 messages a day (150 reports and 300
screenshots); real volumes are expected to be far lower. Whether the bug,
crash and feature webhooks have independent limits is **not verified**, so
plan on the single-webhook figure. A sustained flood at the daily caps could
build a backlog. It drains once arrivals drop, nothing is skipped, and
anything more than a day overdue raises the alert below.

- **Rate limits:** a 429 is never an error and never drops a record. The relay
  stores Discord's requested wait in the Durable Object, so it survives
  restarts and redeploys. Until then it makes no calls through that webhook,
  while the other webhooks carry on. A global limit pauses all of them. If
  Discord gives no wait, it pauses for a minute; waits are capped at a day.
  Messages stay pending until Discord confirms the deletion or the edit.

- **Pinned messages:** the message keeps its text, and its ZIP is removed
  instead. **Pin a report in Discord to keep the summary of an unresolved
  problem.**
- **Failed deletions:** retried with back-off.
- **Overdue messages:** anything more than a day overdue raises at most one
  alert a day in `#bug-reports`.
- **Replaced webhooks:** messages posted through a webhook that has since been
  replaced can't be deleted by the relay. The alert names them so they can be
  deleted by hand. After two weeks, a final alert says they are no longer
  tracked.
