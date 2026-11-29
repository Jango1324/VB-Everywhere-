import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FormIR } from '@vbe/ir';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { createDb, type Db } from './db.ts';

const validForm: FormIR = {
  version: 1,
  form: { name: 'FoodBank', caption: 'Food Bank Sign-Up' },
  controls: [
    { id: 'txtName', type: 'TextBox', label: 'Name', tabIndex: 0, input: 'text', required: true, pii: true },
    { id: 'txtHouseholdSize', type: 'TextBox', label: 'Household size', tabIndex: 1, input: 'number', required: true, min: 1, max: 20 },
    { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 2 },
  ],
  layout: {
    txtName: { x: 0, y: 0, w: 100, h: 20 },
    txtHouseholdSize: { x: 0, y: 30, w: 100, h: 20 },
    cmdSubmit: { x: 0, y: 60, w: 80, h: 20 },
  },
};

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = createDb(':memory:');
  app = createApp(db);
});

describe('GET /health', () => {
  it('reports ok with uptime and a working db, no auth required', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, uptimeSec: expect.any(Number), db: 'ok' });
  });

  it('is not rate-limited', async () => {
    for (let i = 0; i < 15; i++) {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
    }
  });
});

describe('POST /api/apps', () => {
  it('rejects an invalid FormIR', async () => {
    const res = await request(app).post('/api/apps').send({ version: 1, form: { name: 'x' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTypeOf('string');
  });

  it('stores a valid FormIR and returns appId/kioskUrl/webUrl/phoneNumber/ownerKey', async () => {
    const res = await request(app).post('/api/apps').send(validForm);
    expect(res.status).toBe(201);
    expect(res.body.appId).toBeTypeOf('string');
    expect(res.body.kioskUrl).toBe(`http://localhost:8787/k/${res.body.appId}`);
    expect(res.body.webUrl).toBe(`http://localhost:8787/a/${res.body.appId}`);
    expect(res.body.phoneNumber).toBeNull();
    expect(res.body.ownerKey).toBeTypeOf('string');
    expect(res.body.ownerKey.length).toBeGreaterThan(0);
  });

  it('gives each app a different ownerKey', async () => {
    const a = await request(app).post('/api/apps').send(validForm);
    const b = await request(app).post('/api/apps').send(validForm);
    expect(a.body.ownerKey).not.toBe(b.body.ownerKey);
  });

  it('429s the 11th app create within a minute from the same IP', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await request(app).post('/api/apps').send(validForm);
      expect(res.status).toBe(201);
    }
    const res = await request(app).post('/api/apps').send(validForm);
    expect(res.status).toBe(429);
  });
});

describe('PUT /api/apps/:appId', () => {
  it('404s for an unknown appId', async () => {
    const res = await request(app).put('/api/apps/does-not-exist').send(validForm);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeTypeOf('string');
  });

  it('rejects an invalid FormIR (with the correct owner key)', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app)
      .put(`/api/apps/${created.body.appId}`)
      .set('X-Owner-Key', created.body.ownerKey)
      .send({ version: 1, form: { name: 'x' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTypeOf('string');
  });

  it('401s without the owner key', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app).put(`/api/apps/${created.body.appId}`).send(validForm);
    expect(res.status).toBe(401);
    expect(res.body.error).toBeTypeOf('string');
  });

  it('401s with the wrong owner key', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app).put(`/api/apps/${created.body.appId}`).set('X-Owner-Key', 'wrong-key').send(validForm);
    expect(res.status).toBe(401);
  });

  it('replaces the stored form and keeps existing submissions, returning the same appId', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;
    const ownerKey = created.body.ownerKey as string;

    await request(app)
      .post(`/api/apps/${appId}/submissions`)
      .send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });

    const updatedForm: FormIR = { ...validForm, form: { ...validForm.form, caption: 'Food Bank Sign-Up v2' } };
    const res = await request(app).put(`/api/apps/${appId}`).set('X-Owner-Key', ownerKey).send(updatedForm);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      appId,
      kioskUrl: `http://localhost:8787/k/${appId}`,
      webUrl: `http://localhost:8787/a/${appId}`,
      phoneNumber: null,
    });

    const bundle = await request(app).get(`/b/${appId}`);
    expect(bundle.body.form.form.caption).toBe('Food Bank Sign-Up v2');

    const list = await request(app).get(`/api/apps/${appId}/submissions`).set('X-Owner-Key', ownerKey);
    expect(list.body).toHaveLength(1);
  });

  it('429s the 21st update within a minute from the same IP (security review: PUT was unrated)', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;
    const ownerKey = created.body.ownerKey as string;

    for (let i = 0; i < 20; i++) {
      const res = await request(app).put(`/api/apps/${appId}`).set('X-Owner-Key', ownerKey).send(validForm);
      expect(res.status).toBe(200);
    }
    const res = await request(app).put(`/api/apps/${appId}`).set('X-Owner-Key', ownerKey).send(validForm);
    expect(res.status).toBe(429);
  });

  it('claims an app made before owner keys existed: no key needed, and the new key is returned once', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;
    db.prepare('UPDATE apps SET ownerKeyHash = NULL WHERE id = ?').run(appId);

    const res = await request(app).put(`/api/apps/${appId}`).send(validForm);
    expect(res.status).toBe(200);
    expect(res.body.ownerKey).toBeTypeOf('string');

    // the app is now claimed -- a second PUT with no key is rejected
    const again = await request(app).put(`/api/apps/${appId}`).send(validForm);
    expect(again.status).toBe(401);
  });
});

describe('GET /b/:appId', () => {
  it('404s for an unknown appId', async () => {
    const res = await request(app).get('/b/does-not-exist');
    expect(res.status).toBe(404);
  });

  it('returns the FormIR with a verifiable Ed25519 signature', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app).get(`/b/${created.body.appId}`);
    expect(res.status).toBe(200);
    expect(res.body.form).toEqual(validForm);

    const publicKey = createPublicKey({ key: Buffer.from(res.body.publicKey, 'base64'), format: 'der', type: 'spki' });
    const ok = cryptoVerify(null, Buffer.from(JSON.stringify(res.body.form)), publicKey, Buffer.from(res.body.signature, 'base64'));
    expect(ok).toBe(true);
  });
});

describe('POST /api/apps/:appId/submissions', () => {
  async function makeApp() {
    const res = await request(app).post('/api/apps').send(validForm);
    return res.body.appId as string;
  }

  it('404s for an unknown appId', async () => {
    const res = await request(app).post('/api/apps/does-not-exist/submissions').send({ channel: 'web', data: {} });
    expect(res.status).toBe(404);
  });

  it('rejects an unknown channel', async () => {
    const appId = await makeApp();
    const res = await request(app)
      .post(`/api/apps/${appId}/submissions`)
      .send({ channel: 'carrier-pigeon', data: { txtName: 'Ana', txtHouseholdSize: '3' } });
    expect(res.status).toBe(400);
  });

  it('rejects data that fails a required-field rule', async () => {
    const appId = await makeApp();
    const res = await request(app)
      .post(`/api/apps/${appId}/submissions`)
      .send({ channel: 'web', data: { txtName: '', txtHouseholdSize: '3' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Name is required');
  });

  it('rejects a non-numeric number field', async () => {
    const appId = await makeApp();
    const res = await request(app)
      .post(`/api/apps/${appId}/submissions`)
      .send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: 'abc' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Household size must be a number');
  });

  it('accepts a valid submission and stores pii fields encrypted', async () => {
    const appId = await makeApp();
    const res = await request(app)
      .post(`/api/apps/${appId}/submissions`)
      .send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ txtName: 'Ana', txtHouseholdSize: '3' });

    const row = db.prepare('SELECT data FROM submissions WHERE appId = ?').get(appId) as { data: string };
    const stored = JSON.parse(row.data);
    expect(stored.txtName).not.toBe('Ana');
    expect(stored.txtHouseholdSize).toBe('3');
  });

  it('429s the 31st submission within a minute from the same IP', async () => {
    const appId = await makeApp();
    for (let i = 0; i < 30; i++) {
      const res = await request(app)
        .post(`/api/apps/${appId}/submissions`)
        .send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });
      expect(res.status).toBe(201);
    }
    const res = await request(app)
      .post(`/api/apps/${appId}/submissions`)
      .send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });
    expect(res.status).toBe(429);
  });
});

describe('GET /api/apps/:appId/submissions', () => {
  it('401s without an owner key', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app).get(`/api/apps/${created.body.appId}/submissions`);
    expect(res.status).toBe(401);
  });

  it('401s with the wrong owner key', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app).get(`/api/apps/${created.body.appId}/submissions`).set('X-Owner-Key', 'wrong-key');
    expect(res.status).toBe(401);
  });

  it('lists submissions newest-first with pii decrypted, given the owner key header', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;
    const ownerKey = created.body.ownerKey as string;

    await request(app).post(`/api/apps/${appId}/submissions`).send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });
    await request(app).post(`/api/apps/${appId}/submissions`).send({ channel: 'phone', data: { txtName: 'Beto', txtHouseholdSize: '5' } });

    const res = await request(app).get(`/api/apps/${appId}/submissions`).set('X-Owner-Key', ownerKey);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].data.txtName).toBe('Beto');
    expect(res.body[1].data.txtName).toBe('Ana');
  });

  it('also accepts the owner key as a ?key= query param (for the dashboard page)', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;
    const ownerKey = created.body.ownerKey as string;

    const res = await request(app).get(`/api/apps/${appId}/submissions?key=${ownerKey}`);
    expect(res.status).toBe(200);
  });
});

describe('GET /api/apps/:appId/stream', () => {
  it('404s for an unknown appId', async () => {
    const res = await request(app).get('/api/apps/does-not-exist/stream');
    expect(res.status).toBe(404);
  });

  it('401s without an owner key', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app).get(`/api/apps/${created.body.appId}/stream`);
    expect(res.status).toBe(401);
  });

  it('pushes a new submission to a connected client authenticated via ?key=', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;
    const ownerKey = created.body.ownerKey as string;

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

    const received = new Promise<string>((resolve, reject) => {
      const req = http.get({ host: '127.0.0.1', port, path: `/api/apps/${appId}/stream?key=${ownerKey}` }, (streamRes) => {
        streamRes.on('data', (chunk: Buffer) => {
          const text = chunk.toString();
          if (text.startsWith('data:')) resolve(text);
        });
      });
      req.on('error', reject);
    });

    await request(app).post(`/api/apps/${appId}/submissions`).send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });

    const text = await received;
    expect(text).toContain('Ana');
    server.close();
  });
});

describe('security headers and body limits', () => {
  it('sets standard security headers on every response', async () => {
    const res = await request(app).get('/b/does-not-exist');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
  });

  it('413s a JSON body over 32kb', async () => {
    const bigForm: FormIR = { ...validForm, form: { ...validForm.form, description: 'x'.repeat(40_000) } };
    const res = await request(app).post('/api/apps').send(bigForm);
    expect(res.status).toBe(413);
  });
});

describe('createApp({ disableRateLimit: true })', () => {
  it('skips both rate limiters (load-test only, never an env var)', async () => {
    const noLimitDb = createDb(':memory:');
    const noLimitApp = createApp(noLimitDb, { disableRateLimit: true });

    for (let i = 0; i < 11; i++) {
      const res = await request(noLimitApp).post('/api/apps').send(validForm);
      expect(res.status).toBe(201);
    }
  });
});

describe('rate limiting behind a reverse proxy (trust proxy)', () => {
  // supertest connects over a real loopback socket, so Express's "loopback"
  // trust setting honours X-Forwarded-For here exactly as it would behind
  // ngrok -- this is what stops every visitor sharing one IP's quota.
  it('keys the per-IP limit on X-Forwarded-For, not the proxy socket', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await request(app).post('/api/apps').set('X-Forwarded-For', '203.0.113.1').send(validForm);
      expect(res.status).toBe(201);
    }
    const exhausted = await request(app).post('/api/apps').set('X-Forwarded-For', '203.0.113.1').send(validForm);
    expect(exhausted.status).toBe(429);

    // a different forwarded client IP has its own, untouched quota
    const otherClient = await request(app).post('/api/apps').set('X-Forwarded-For', '203.0.113.2').send(validForm);
    expect(otherClient.status).toBe(201);
  });
});

describe('GET /a/:appId (web mode) vs GET /k/:appId (kiosk mode)', () => {
  // Skipped unless apps/kiosk has actually been built (npm run build -w @vbe/kiosk)
  // -- dist/ is gitignored and CI doesn't build the front-end apps before `npm test`,
  // same as why the routes themselves are only registered when the dist exists.
  const kioskDist = fileURLToPath(new URL('../../kiosk/dist', import.meta.url));

  it.skipIf(!existsSync(kioskDist))('serves the same kiosk build at both URLs so web vs. kiosk mode is a client-side choice', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;

    // express.static 301s a bare "/a/:appId" to add the trailing slash before
    // it'll serve the directory's index.html -- same as "/k/:appId" already
    // does -- so follow it like a browser would.
    const web = await request(app).get(`/a/${appId}`).redirects(1);
    const kiosk = await request(app).get(`/k/${appId}`).redirects(1);

    expect(web.status).toBe(200);
    expect(kiosk.status).toBe(200);
    expect(web.text).toBe(kiosk.text);
  });
});

describe('GET /a, /k, /d under NODE_ENV=production (Railway deploy shape)', () => {
  // Regression test for a prod-only 404 on /a/:appId: catches it again if a
  // future edit touches the /k static-serving block without mirroring /a.
  const kioskDist = fileURLToPath(new URL('../../kiosk/dist', import.meta.url));
  const dashboardDist = fileURLToPath(new URL('../../dashboard/dist', import.meta.url));
  const builtDist = existsSync(kioskDist) && existsSync(dashboardDist);

  let prevNodeEnv: string | undefined;

  beforeEach(() => {
    prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
  });

  afterEach(() => {
    process.env.NODE_ENV = prevNodeEnv;
  });

  it.skipIf(!builtDist)('serves /a/<id>, /a/<id>/, /k/<id> and /d/<id> as 200 HTML', async () => {
    const prodDb = createDb(':memory:');
    const prodApp = createApp(prodDb);

    const created = await request(prodApp).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;

    const webNoSlash = await request(prodApp).get(`/a/${appId}`).redirects(1);
    const webSlash = await request(prodApp).get(`/a/${appId}/`);
    const kiosk = await request(prodApp).get(`/k/${appId}`).redirects(1);
    const dashboard = await request(prodApp).get(`/d/${appId}`).redirects(1);

    for (const res of [webNoSlash, webSlash, kiosk, dashboard]) {
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
    }
  });
});

describe('owner key claim persists across a server restart (real file db, not :memory:)', () => {
  let dir: string;
  let dbPath: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'vbe-owner-key-'));
    dbPath = path.join(dir, 'data.db');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('a claim written by one process is still enforced after the db is reopened', async () => {
    const firstDb = createDb(dbPath);
    const firstApp = createApp(firstDb);

    const created = await request(firstApp).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;
    firstDb.prepare('UPDATE apps SET ownerKeyHash = NULL WHERE id = ?').run(appId); // simulate a pre-owner-key app

    const claimed = await request(firstApp).put(`/api/apps/${appId}`).send(validForm);
    expect(claimed.status).toBe(200);
    const ownerKey = claimed.body.ownerKey as string;
    expect(ownerKey).toBeTypeOf('string');

    firstDb.close(); // "restart" the server

    const secondDb = createDb(dbPath);
    const secondApp = createApp(secondDb);

    // the claim survived: the saved key still works, and no key is now rejected
    const withKey = await request(secondApp).get(`/api/apps/${appId}/submissions`).set('X-Owner-Key', ownerKey);
    expect(withKey.status).toBe(200);

    const withoutKey = await request(secondApp).get(`/api/apps/${appId}/submissions`);
    expect(withoutKey.status).toBe(401);

    secondDb.close();
  });
});
