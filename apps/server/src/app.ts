// Express app (CLAUDE.md section 6.5 / docs/CONTRACTS.md section 5). Built as
// a factory so tests can inject an in-memory db instead of a real file.

import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FormIR, Value } from '@vbe/ir';
import type { Db } from './db.ts';
import { generateOwnerKey, hashOwnerKey, ownerKeyFromRequest, ownerKeyMatches } from './ownerKey.ts';
import { createRateLimiter } from './rateLimit.ts';
import { securityHeaders } from './securityHeaders.ts';
import { validateFormIR } from './schema.ts';
import { signBundle } from './signing.ts';
import { validateSubmission, encodeForStorage, decodeFromStorage } from './submission.ts';
import { publishSubmission, subscribeSubmissions, type SubmissionPayload } from './sse.ts';
import { verifyTwilioSignature } from './twilioAuth.ts';
import { handleVoice, type CallRow, type TwilioParams } from './voice.ts';

const BODY_LIMIT = '32kb';

type Channel = SubmissionPayload['channel'];
const CHANNELS: Channel[] = ['web', 'phone', 'kiosk'];

interface AppRow {
  id: string;
  ir: string;
  createdAt: string;
  ownerKeyHash: string | null;
}

interface SubmissionRow {
  id: number;
  channel: Channel;
  data: string;
  createdAt: string;
}

export interface CreateAppOptions {
  // Load-testing only (scripts/load-test.mjs) -- deliberately a function
  // argument, never an env var, so production can't be switched off by an
  // env var leaking into the wrong shell (CLAUDE.md section 3).
  disableRateLimit?: boolean;
}

export function createApp(db: Db, options: CreateAppOptions = {}) {
  const app = express();
  // Behind ngrok/any reverse proxy, every request's socket peer is the proxy
  // itself (loopback) -- without this, req.ip is 127.0.0.1 for every caller,
  // so the per-IP rate limits below would be shared by the whole internet.
  // 'loopback' only trusts X-Forwarded-For from a loopback hop, so it can't
  // be spoofed by a client connecting from outside the machine. A real
  // deploy (Railway) sits behind exactly one reverse proxy hop instead, which
  // sets X-Forwarded-For correctly -- TRUST_PROXY=1 trusts that one hop
  // without trusting further hops a client could spoof in.
  app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : 'loopback');
  app.use(securityHeaders);
  app.use(cors());
  app.use(express.json({ limit: BODY_LIMIT }));

  const noop = (_req: Request, _res: Response, next: NextFunction) => next();
  const createAppLimiter = options.disableRateLimit
    ? noop
    : createRateLimiter({ windowMs: 60_000, max: 10, message: 'too many apps created, try again in a minute' });
  const submissionLimiter = options.disableRateLimit
    ? noop
    : createRateLimiter({ windowMs: 60_000, max: 30, message: 'too many submissions, try again in a minute' });
  // Same category as createAppLimiter (a public write, pre-claim no key is
  // needed at all) -- without this an unauthenticated caller could hammer
  // SQLite or race the claim step with no limit (security review finding).
  const updateAppLimiter = options.disableRateLimit
    ? noop
    : createRateLimiter({ windowMs: 60_000, max: 20, message: 'too many updates, try again in a minute' });

  function getAppRow(appId: string): AppRow | undefined {
    return db.prepare('SELECT id, ir, createdAt, ownerKeyHash FROM apps WHERE id = ?').get(appId) as AppRow | undefined;
  }

  // Shared by PUT/GET submissions/GET stream (docs/CONTRACTS.md 5) so an
  // unauthorised caller gets the same 401 wording everywhere.
  function requireOwnerKey(req: Request, res: Response, row: AppRow): boolean {
    if (ownerKeyMatches(ownerKeyFromRequest(req), row.ownerKeyHash)) return true;
    res.status(401).json({ error: 'owner key required' });
    return false;
  }

  // Shared by POST /api/apps/:appId/submissions and POST /voice/:appId so the
  // store+encrypt+SSE-publish path never drifts between channels (CLAUDE.md section 1).
  function storeSubmission(appId: string, ir: FormIR, channel: Channel, data: Record<string, Value>): SubmissionPayload {
    const createdAt = new Date().toISOString();
    const stored = encodeForStorage(ir, data);
    const info = db
      .prepare('INSERT INTO submissions (appId, channel, data, createdAt) VALUES (?, ?, ?, ?)')
      .run(appId, channel, JSON.stringify(stored), createdAt);
    const submission: SubmissionPayload = { id: Number(info.lastInsertRowid), channel, data, createdAt };
    publishSubmission(appId, submission);
    return submission;
  }

  function getCallRow(callSid: string): CallRow | undefined {
    return db
      .prepare(
        'SELECT callSid, appId, saved, controlIndex, noInputCount, reasking, confirming, pendingValue FROM calls WHERE callSid = ?',
      )
      .get(callSid) as CallRow | undefined;
  }

  function upsertCallRow(row: CallRow): void {
    db.prepare(
      `INSERT INTO calls (callSid, appId, saved, controlIndex, noInputCount, reasking, confirming, pendingValue) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(callSid) DO UPDATE SET saved = excluded.saved, controlIndex = excluded.controlIndex, noInputCount = excluded.noInputCount,
         reasking = excluded.reasking, confirming = excluded.confirming, pendingValue = excluded.pendingValue`,
    ).run(row.callSid, row.appId, row.saved, row.controlIndex, row.noInputCount, row.reasking, row.confirming, row.pendingValue);
  }

  function deleteCallRow(callSid: string): void {
    db.prepare('DELETE FROM calls WHERE callSid = ?').run(callSid);
  }

  // Shared by POST (new app) and PUT (update) so the response shape can
  // never drift between "make" and "re-make" of the same form.
  function makeResult(appId: string) {
    const base = process.env.PUBLIC_BASE_URL ?? 'http://localhost:8787';
    const kioskUrl = `${base}/k/${appId}`;
    const webUrl = `${base}/a/${appId}`;
    const phoneNumber = process.env.PHONE_NUMBER ?? null;
    return { appId, kioskUrl, webUrl, phoneNumber };
  }

  // No auth, not rate-limited (docs/CONTRACTS.md section 5) -- a load
  // balancer/uptime check must always be able to reach this.
  app.get('/health', (_req, res) => {
    let dbOk = true;
    try {
      db.prepare('SELECT 1').get();
    } catch {
      dbOk = false;
    }
    res.json({ ok: dbOk, uptimeSec: process.uptime(), db: dbOk ? 'ok' : 'error' });
  });

  app.post('/api/apps', createAppLimiter, (req, res) => {
    const result = validateFormIR(req.body);
    if (!result.valid) return res.status(400).json({ error: result.error });

    const ir = req.body as FormIR;
    const appId = randomUUID();
    const ownerKey = generateOwnerKey();
    db.prepare('INSERT INTO apps (id, ir, createdAt, ownerKeyHash) VALUES (?, ?, ?, ?)').run(
      appId,
      JSON.stringify(ir),
      new Date().toISOString(),
      hashOwnerKey(ownerKey),
    );

    res.status(201).json({ ...makeResult(appId), ownerKey });
  });

  // Re-Make of an already-made form: same appId, so web/phone/kiosk and the
  // dashboard stay on the one app instead of forking into three (docs/CONTRACTS.md 5).
  // An app made before owner keys existed has no ownerKeyHash yet -- the
  // first PUT claims it: no key required, and the new key is returned once.
  app.put('/api/apps/:appId', updateAppLimiter, (req, res) => {
    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });

    const claiming = !row.ownerKeyHash;
    if (!claiming && !requireOwnerKey(req, res, row)) return;

    const result = validateFormIR(req.body);
    if (!result.valid) return res.status(400).json({ error: result.error });

    const ir = req.body as FormIR;
    const newOwnerKey = claiming ? generateOwnerKey() : null;
    if (claiming) {
      db.prepare('UPDATE apps SET ir = ?, ownerKeyHash = ? WHERE id = ?').run(JSON.stringify(ir), hashOwnerKey(newOwnerKey!), req.params.appId);
    } else {
      db.prepare('UPDATE apps SET ir = ? WHERE id = ?').run(JSON.stringify(ir), req.params.appId);
    }

    res.json(newOwnerKey ? { ...makeResult(req.params.appId), ownerKey: newOwnerKey } : makeResult(req.params.appId));
  });

  app.get('/b/:appId', (req, res) => {
    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });

    const { signature, publicKey } = signBundle(row.ir);
    res.json({ form: JSON.parse(row.ir), signature, publicKey });
  });

  app.post('/api/apps/:appId/submissions', submissionLimiter, (req, res) => {
    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });

    const { channel, data } = (req.body ?? {}) as { channel?: Channel; data?: unknown };
    if (!channel || !CHANNELS.includes(channel)) {
      return res.status(400).json({ error: `channel must be one of ${CHANNELS.join(', ')}` });
    }
    if (typeof data !== 'object' || data === null) {
      return res.status(400).json({ error: 'data is required' });
    }

    const ir = JSON.parse(row.ir) as FormIR;
    const result = validateSubmission(ir, data as Record<string, unknown>);
    if (!result.ok) return res.status(400).json({ error: result.error });

    const submission = storeSubmission(req.params.appId, ir, channel, result.data);
    res.status(201).json(submission);
  });

  app.post('/voice/:appId', express.urlencoded({ extended: false, limit: BODY_LIMIT }), (req, res) => {
    if (!verifyTwilioSignature(req)) return res.status(403).send('Forbidden');

    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });

    const params = req.body as TwilioParams;
    if (!params.CallSid) return res.status(400).send('CallSid required');

    const ir = JSON.parse(row.ir) as FormIR;
    const existing = getCallRow(params.CallSid);
    const result = handleVoice(req.params.appId, ir, params, existing);

    if (result.row) upsertCallRow(result.row);
    else deleteCallRow(params.CallSid);

    if (result.submission) storeSubmission(req.params.appId, ir, 'phone', result.submission);

    res.type('text/xml').send(result.twiml);
  });

  app.get('/api/apps/:appId/submissions', (req, res) => {
    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });
    if (!requireOwnerKey(req, res, row)) return;

    const ir = JSON.parse(row.ir) as FormIR;
    const rows = db
      .prepare('SELECT id, channel, data, createdAt FROM submissions WHERE appId = ? ORDER BY id DESC')
      .all(req.params.appId) as SubmissionRow[];

    res.json(
      rows.map((r) => ({
        id: r.id,
        channel: r.channel,
        data: decodeFromStorage(ir, JSON.parse(r.data) as Record<string, Value>),
        createdAt: r.createdAt,
      })),
    );
  });

  app.get('/api/apps/:appId/stream', (req, res) => {
    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });
    if (!requireOwnerKey(req, res, row)) return;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(':ok\n\n');

    const unsubscribe = subscribeSubmissions(req.params.appId, (submission) => {
      res.write(`data: ${JSON.stringify(submission)}\n\n`);
    });
    req.on('close', unsubscribe);
  });

  // Serves the kiosk SPA at /k/:appId (kiosk mode) and /a/:appId (web mode) once
  // Teammate 3 has built it -- same build both paths, apps/kiosk tells the two
  // apart from the URL itself, so the engine/validation never drifts between
  // channels (CLAUDE.md section 1). Absent until built -- no route registered.
  // Looped instead of two hand-duplicated blocks so /k and /a can't drift
  // apart the way they did in production (one mounted, the other forgotten).
  const kioskDist = fileURLToPath(new URL('../../kiosk/dist', import.meta.url));
  if (existsSync(kioskDist)) {
    for (const prefix of ['/k', '/a']) {
      app.use(`${prefix}/:appId`, express.static(kioskDist));
      app.get(`${prefix}/:appId`, (req, res) => res.sendFile(path.join(kioskDist, 'index.html')));
    }
  }

  // Serves the dashboard SPA at /d/:appId (same pattern as the kiosk above),
  // so ngrok devices reach the live dashboard through the server's own origin
  // instead of a separate vite dev server/port.
  const dashboardDist = fileURLToPath(new URL('../../dashboard/dist', import.meta.url));
  if (existsSync(dashboardDist)) {
    app.use('/d/:appId', express.static(dashboardDist));
    app.get('/d/:appId', (req, res) => res.sendFile(path.join(dashboardDist, 'index.html')));
  }

  // Serves the built IDE at /ide in production (same origin as the API), so
  // the IDE's relative API base (apps/ide/src/server.ts DEFAULT_API_URL)
  // resolves to this server with no VITE_API_URL needed at build time.
  const ideDist = fileURLToPath(new URL('../../ide/dist', import.meta.url));
  if (existsSync(ideDist)) {
    app.use('/ide', express.static(ideDist));
    app.get('/ide', (req, res) => res.sendFile(path.join(ideDist, 'index.html')));
  }

  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const bodyError = err as { type?: string; status?: number } | undefined;
    if (bodyError?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid JSON body' });
    }
    if (bodyError?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'request body too large' });
    }
    console.error(err);
    res.status(500).json({ error: 'internal server error' });
  });

  return app;
}
