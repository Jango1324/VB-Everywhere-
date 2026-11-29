# Performance

Load test: `node scripts/load-test.mjs` -- the real Express app from
`apps/server`, in-process on an ephemeral port, a temp-file SQLite db, and
rate limiting disabled via `createApp(db, { disableRateLimit: true })`
(never an env var -- see CLAUDE.md section 3). 50 connections POSTing valid
`web` submissions to `/api/apps/:appId/submissions` for 15 seconds via
[autocannon](https://github.com/mcollina/autocannon).

## Machine

- CPU: 12th Gen Intel(R) Core(TM) i7-12700H (20 logical cores)
- Node: v22.20.0
- Platform: win32 x64
- Run at: 2026-11-29T12:41:42.090Z

## Results

| Metric | Value |
|---|---|
| Requests/sec (average) | 690 |
| Latency p50 | 74 ms |
| Latency p99 | 142 ms |
| Errors | 0 |
| Timeouts | 0 |
| Non-2xx responses | 0 |
| Total requests completed | 10350 |
| Submissions stored in db | 10400 |

Rows stored (10400) met or exceeded autocannon's completed-request
count (10350) -- no submission was
dropped under load. (Rows can run slightly ahead of that count: the db
insert happens before the response is written, so a few connections' last
in-flight request can land in the db after autocannon stops counting.)

## How to scale further

This is one process with one SQLite file (CLAUDE.md section 8: hackathon
demo). Past this scale:

- **Postgres** instead of SQLite -- SQLite's single-writer lock is the first
  thing concurrent phone + web + kiosk traffic would hit; Postgres removes
  that ceiling and lets multiple server instances share one database.
- **Redis pub/sub for SSE** (`apps/server/src/sse.ts`) -- today `GET
  /api/apps/:appId/stream` publishes in-process, so a dashboard client only
  sees submissions handled by the *same* instance. Redis pub/sub fans a new
  submission out to every instance's connected clients regardless of which
  one stored it.
- **Multiple server instances behind a load balancer** -- once state moves
  out of the process (Postgres + Redis above), `apps/server` is stateless
  and horizontally scalable; add instances behind any load balancer (nginx,
  a cloud LB) for more throughput and redundancy.
- **Twilio scales calls** independently of this server -- each `POST
  /voice/:appId` webhook is one short HTTP round trip per call step, so the
  phone channel's capacity is Twilio's, not ours; it scales the same way web
  traffic does once the server itself is load-balanced.
