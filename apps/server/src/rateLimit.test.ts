import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createRateLimiter } from './rateLimit.ts';

function appWithLimiter(max: number) {
  const app = express();
  app.use(createRateLimiter({ windowMs: 60_000, max, message: 'too many requests' }));
  app.get('/x', (_req, res) => res.json({ ok: true }));
  return app;
}

describe('createRateLimiter', () => {
  it('allows requests up to the limit', async () => {
    const app = appWithLimiter(2);
    expect((await request(app).get('/x')).status).toBe(200);
    expect((await request(app).get('/x')).status).toBe(200);
  });

  it('429s once the limit is exceeded, with the given message', async () => {
    const app = appWithLimiter(1);
    expect((await request(app).get('/x')).status).toBe(200);
    const res = await request(app).get('/x');
    expect(res.status).toBe(429);
    expect(res.body.error).toBe('too many requests');
  });
});
