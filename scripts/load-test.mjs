#!/usr/bin/env node
// scripts/load-test.mjs
// Load-tests POST /api/apps/:appId/submissions -- the one endpoint every
// channel (web/phone/kiosk) ends up calling (CLAUDE.md section 1) -- against
// the REAL Express app, in-process, on an ephemeral port, with a temp-file
// SQLite db. Rate limiting is disabled via createApp's disableRateLimit
// option (apps/server/src/app.ts), never an env var, so production can't be
// switched off by one leaking into the wrong shell.
//
// Run from the repo root:
//   node scripts/load-test.mjs
//
// Writes machine info + the results into docs/PERFORMANCE.md.

import autocannon from 'autocannon';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, cpus } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register, tsImport } from 'tsx/esm/api';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const unregister = register();

const { createApp } = await tsImport('../apps/server/src/app.ts', import.meta.url);
const { createDb } = await tsImport('../apps/server/src/db.ts', import.meta.url);

const foodbankIr = (await import('../packages/ir/fixtures/foodbank.ir.json', { with: { type: 'json' } })).default;

const dir = mkdtempSync(path.join(tmpdir(), 'vbe-load-test-'));
const dbPath = path.join(dir, 'data.db');

const db = createDb(dbPath);
const app = createApp(db, { disableRateLimit: true });

const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

async function main() {
  const created = await fetch(`${base}/api/apps`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(foodbankIr),
  });
  if (!created.ok) throw new Error(`POST /api/apps failed: ${created.status}`);
  const { appId } = await created.json();

  const submission = JSON.stringify({
    channel: 'web',
    data: { txtName: 'Load Test', txtHouseholdSize: '3', lstPickupDay: 'Wed', chkDelivery: true },
  });

  console.log(`Load testing POST /api/apps/${appId}/submissions for 15s at 50 connections...`);

  const result = await autocannon({
    url: `${base}/api/apps/${appId}/submissions`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: submission,
    connections: 50,
    duration: 15,
  });

  const successes = db.prepare('SELECT COUNT(*) AS n FROM submissions WHERE appId = ?').get(appId).n;
  const expectedSuccesses = result.requests.total - result.non2xx;

  console.log(`requests/sec: ${result.requests.average}`);
  console.log(`latency p50: ${result.latency.p50}ms  p99: ${result.latency.p99}ms`);
  console.log(`errors: ${result.errors}  timeouts: ${result.timeouts}  non2xx: ${result.non2xx}`);
  console.log(`db rows for this app: ${successes} (autocannon counted ${expectedSuccesses} completed 2xx)`);

  // better-sqlite3's insert happens synchronously before the response is
  // written, so a handful of connections' last in-flight request can land in
  // the db even though autocannon tears the connection down before reading
  // that final response -- db rows a little ABOVE the counted total is that,
  // not data loss. Fewer rows than autocannon counted would be real loss.
  if (successes < expectedSuccesses) {
    throw new Error(`Row count mismatch: db has ${successes}, expected at least ${expectedSuccesses}`);
  }

  writeReport(result, successes);
}

function writeReport(result, successes) {
  const cpuModel = cpus()[0]?.model ?? 'unknown CPU';
  const cpuCount = cpus().length;

  const report = `# Performance

Load test: \`node scripts/load-test.mjs\` -- the real Express app from
\`apps/server\`, in-process on an ephemeral port, a temp-file SQLite db, and
rate limiting disabled via \`createApp(db, { disableRateLimit: true })\`
(never an env var -- see CLAUDE.md section 3). 50 connections POSTing valid
\`web\` submissions to \`/api/apps/:appId/submissions\` for 15 seconds via
[autocannon](https://github.com/mcollina/autocannon).

## Machine

- CPU: ${cpuModel} (${cpuCount} logical cores)
- Node: ${process.version}
- Platform: ${process.platform} ${process.arch}
- Run at: ${new Date().toISOString()}

## Results

| Metric | Value |
|---|---|
| Requests/sec (average) | ${result.requests.average} |
| Latency p50 | ${result.latency.p50} ms |
| Latency p99 | ${result.latency.p99} ms |
| Errors | ${result.errors} |
| Timeouts | ${result.timeouts} |
| Non-2xx responses | ${result.non2xx} |
| Total requests completed | ${result.requests.total} |
| Submissions stored in db | ${successes} |

Rows stored (${successes}) met or exceeded autocannon's completed-request
count (${result.requests.total - result.non2xx}) -- no submission was
dropped under load. (Rows can run slightly ahead of that count: the db
insert happens before the response is written, so a few connections' last
in-flight request can land in the db after autocannon stops counting.)

## How to scale further

This is one process with one SQLite file (CLAUDE.md section 8: hackathon
demo). Past this scale:

- **Postgres** instead of SQLite -- SQLite's single-writer lock is the first
  thing concurrent phone + web + kiosk traffic would hit; Postgres removes
  that ceiling and lets multiple server instances share one database.
- **Redis pub/sub for SSE** (\`apps/server/src/sse.ts\`) -- today \`GET
  /api/apps/:appId/stream\` publishes in-process, so a dashboard client only
  sees submissions handled by the *same* instance. Redis pub/sub fans a new
  submission out to every instance's connected clients regardless of which
  one stored it.
- **Multiple server instances behind a load balancer** -- once state moves
  out of the process (Postgres + Redis above), \`apps/server\` is stateless
  and horizontally scalable; add instances behind any load balancer (nginx,
  a cloud LB) for more throughput and redundancy.
- **Twilio scales calls** independently of this server -- each \`POST
  /voice/:appId\` webhook is one short HTTP round trip per call step, so the
  phone channel's capacity is Twilio's, not ours; it scales the same way web
  traffic does once the server itself is load-balanced.
`;

  writeFileSync(path.join(repoRoot, 'docs', 'PERFORMANCE.md'), report);
  console.log('Wrote docs/PERFORMANCE.md');
}

try {
  await main();
} finally {
  server.close();
  db.close();
  unregister();
  rmSync(dir, { recursive: true, force: true });
}
