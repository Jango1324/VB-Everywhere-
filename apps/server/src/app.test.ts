import { createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { existsSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { FormIR } from '@vbe/ir';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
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

describe('POST /api/apps', () => {
  it('rejects an invalid FormIR', async () => {
    const res = await request(app).post('/api/apps').send({ version: 1, form: { name: 'x' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTypeOf('string');
  });

  it('stores a valid FormIR and returns appId/kioskUrl/webUrl/phoneNumber', async () => {
    const res = await request(app).post('/api/apps').send(validForm);
    expect(res.status).toBe(201);
    expect(res.body.appId).toBeTypeOf('string');
    expect(res.body.kioskUrl).toBe(`http://localhost:8787/k/${res.body.appId}`);
    expect(res.body.webUrl).toBe(`http://localhost:8787/a/${res.body.appId}`);
    expect(res.body.phoneNumber).toBeNull();
  });
});

describe('PUT /api/apps/:appId', () => {
  it('404s for an unknown appId', async () => {
    const res = await request(app).put('/api/apps/does-not-exist').send(validForm);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeTypeOf('string');
  });

  it('rejects an invalid FormIR', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const res = await request(app).put(`/api/apps/${created.body.appId}`).send({ version: 1, form: { name: 'x' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTypeOf('string');
  });

  it('replaces the stored form and keeps existing submissions, returning the same appId', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;

    await request(app)
      .post(`/api/apps/${appId}/submissions`)
      .send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });

    const updatedForm: FormIR = { ...validForm, form: { ...validForm.form, caption: 'Food Bank Sign-Up v2' } };
    const res = await request(app).put(`/api/apps/${appId}`).send(updatedForm);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      appId,
      kioskUrl: `http://localhost:8787/k/${appId}`,
      webUrl: `http://localhost:8787/a/${appId}`,
      phoneNumber: null,
    });

    const bundle = await request(app).get(`/b/${appId}`);
    expect(bundle.body.form.form.caption).toBe('Food Bank Sign-Up v2');

    const list = await request(app).get(`/api/apps/${appId}/submissions`);
    expect(list.body).toHaveLength(1);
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
});

describe('GET /api/apps/:appId/submissions', () => {
  it('lists submissions newest-first with pii decrypted', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;

    await request(app).post(`/api/apps/${appId}/submissions`).send({ channel: 'web', data: { txtName: 'Ana', txtHouseholdSize: '3' } });
    await request(app).post(`/api/apps/${appId}/submissions`).send({ channel: 'phone', data: { txtName: 'Beto', txtHouseholdSize: '5' } });

    const res = await request(app).get(`/api/apps/${appId}/submissions`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].data.txtName).toBe('Beto');
    expect(res.body[1].data.txtName).toBe('Ana');
  });
});

describe('GET /api/apps/:appId/stream', () => {
  it('404s for an unknown appId', async () => {
    const res = await request(app).get('/api/apps/does-not-exist/stream');
    expect(res.status).toBe(404);
  });

  it('pushes a new submission to a connected client', async () => {
    const created = await request(app).post('/api/apps').send(validForm);
    const appId = created.body.appId as string;

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

    const received = new Promise<string>((resolve, reject) => {
      const req = http.get({ host: '127.0.0.1', port, path: `/api/apps/${appId}/stream` }, (streamRes) => {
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
