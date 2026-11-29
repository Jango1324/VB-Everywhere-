// Tiny in-memory per-IP rate limiter (security pack, docs/CONTRACTS.md
// section 5). No new dependency for a handful of lines; a hackathon demo
// runs as one process, so in-memory counters are fine.
//
// shortcut: counters live in process memory, so they reset on restart and
// don't share across multiple server instances. Upgrade: a shared store
// (e.g. redis) if we ever run more than one server process.

import type { NextFunction, Request, Response } from 'express';

export function createRateLimiter({ windowMs, max, message }: { windowMs: number; max: number; message: string }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return function rateLimit(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();
    const key = req.ip ?? 'unknown';
    const entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (entry.count >= max) {
      res.status(429).json({ error: message });
      return;
    }

    entry.count += 1;
    next();
  };
}
