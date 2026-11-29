// Express app (CLAUDE.md section 6.5 / docs/CONTRACTS.md section 5). Built as
// a factory so tests can inject an in-memory db instead of a real file.

import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
import type { FormIR, Value } from '@vbe/ir';
import type { Db } from './db.ts';
import { validateFormIR } from './schema.ts';
import { signBundle } from './signing.ts';
import { validateSubmission, encodeForStorage, decodeFromStorage } from './submission.ts';
import { publishSubmission, subscribeSubmissions, type SubmissionPayload } from './sse.ts';

type Channel = SubmissionPayload['channel'];
const CHANNELS: Channel[] = ['web', 'phone', 'kiosk'];

interface AppRow {
  id: string;
  ir: string;
  createdAt: string;
}

interface SubmissionRow {
  id: number;
  channel: Channel;
  data: string;
  createdAt: string;
}

export function createApp(db: Db) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  function getAppRow(appId: string): AppRow | undefined {
    return db.prepare('SELECT id, ir, createdAt FROM apps WHERE id = ?').get(appId) as AppRow | undefined;
  }

  app.post('/api/apps', (req, res) => {
    const result = validateFormIR(req.body);
    if (!result.valid) return res.status(400).json({ error: result.error });

    const ir = req.body as FormIR;
    const appId = randomUUID();
    db.prepare('INSERT INTO apps (id, ir, createdAt) VALUES (?, ?, ?)').run(appId, JSON.stringify(ir), new Date().toISOString());

    const kioskUrl = `${process.env.PUBLIC_BASE_URL ?? 'http://localhost:8787'}/k/${appId}`;
    const phoneNumber = process.env.PHONE_NUMBER ?? null;
    res.status(201).json({ appId, kioskUrl, phoneNumber });
  });

  app.get('/b/:appId', (req, res) => {
    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });

    const { signature, publicKey } = signBundle(row.ir);
    res.json({ form: JSON.parse(row.ir), signature, publicKey });
  });

  app.post('/api/apps/:appId/submissions', (req, res) => {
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

    const createdAt = new Date().toISOString();
    const stored = encodeForStorage(ir, result.data);
    const info = db
      .prepare('INSERT INTO submissions (appId, channel, data, createdAt) VALUES (?, ?, ?, ?)')
      .run(req.params.appId, channel, JSON.stringify(stored), createdAt);

    const submission: SubmissionPayload = { id: Number(info.lastInsertRowid), channel, data: result.data, createdAt };
    publishSubmission(req.params.appId, submission);
    res.status(201).json(submission);
  });

  app.get('/api/apps/:appId/submissions', (req, res) => {
    const row = getAppRow(req.params.appId);
    if (!row) return res.status(404).json({ error: 'app not found' });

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

  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const parseError = err as { type?: string } | undefined;
    if (parseError?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid JSON body' });
    }
    console.error(err);
    res.status(500).json({ error: 'internal server error' });
  });

  return app;
}
