import type { FormIR } from '@vbe/ir';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { createDb, type Db } from './db.ts';

const foodbank: FormIR = {
  version: 1,
  form: { name: 'FoodBank', caption: 'Food Bank Sign-Up' },
  controls: [
    { id: 'txtName', type: 'TextBox', label: 'Name', tabIndex: 0, input: 'text', required: true, pii: true },
    { id: 'txtHouseholdSize', type: 'TextBox', label: 'Household size', tabIndex: 1, input: 'number', required: true, min: 1, max: 20 },
    { id: 'lstPickupDay', type: 'ListBox', label: 'Pickup day', tabIndex: 2, items: ['Mon', 'Wed', 'Fri'] },
    { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 3 },
  ],
  layout: {},
};

let db: Db;
let app: ReturnType<typeof createApp>;
let appId: string;

beforeEach(async () => {
  process.env.PHONE_SKIP_SIGNATURE = '1';
  db = createDb(':memory:');
  app = createApp(db);
  const res = await request(app).post('/api/apps').send(foodbank);
  appId = res.body.appId as string;
});

afterEach(() => {
  delete process.env.PHONE_SKIP_SIGNATURE;
  delete process.env.PHONE_AUTH_TOKEN;
  delete process.env.PUBLIC_BASE_URL;
});

function call(body: Record<string, string>) {
  return request(app).post(`/voice/${appId}`).type('form').send(body);
}

describe('POST /voice/:appId', () => {
  it('walks a full call to a stored phone submission', async () => {
    const sid = 'CA-full';

    let res = await call({ CallSid: sid });
    expect(res.status).toBe(200);
    expect(res.type).toBe('text/xml');
    expect(res.text).toContain('Food Bank Sign-Up');
    expect(res.text).toContain('Name');

    res = await call({ CallSid: sid, Digits: 'Ana', SpeechResult: 'Ana' });
    expect(res.text).toContain('Household size');

    res = await call({ CallSid: sid, Digits: '3' });
    expect(res.text).toContain('Pickup day');
    expect(res.text).toContain('Press 1 for Mon');

    res = await call({ CallSid: sid, Digits: '2' }); // 2 -> Wed
    expect(res.text).toContain("you're signed up");
    expect(res.text).toContain('<Hangup/>');

    const list = await request(app).get(`/api/apps/${appId}/submissions`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].channel).toBe('phone');
    expect(list.body[0].data).toEqual({ txtName: 'Ana', txtHouseholdSize: '3', lstPickupDay: 'Wed' });
  });

  it('repeats the question once on no input, then hangs up', async () => {
    const sid = 'CA-noinput';
    await call({ CallSid: sid });

    let res = await call({ CallSid: sid }); // no Digits/SpeechResult
    expect(res.text).toContain("I didn't hear anything");
    expect(res.text).toContain('<Gather');

    res = await call({ CallSid: sid }); // silent again
    expect(res.text).toContain('Goodbye');
    expect(res.text).toContain('<Hangup/>');
  });

  it('re-asks the same question on an out-of-range ListBox digit', async () => {
    const sid = 'CA-invalid';
    await call({ CallSid: sid });
    await call({ CallSid: sid, Digits: 'Ana', SpeechResult: 'Ana' });
    await call({ CallSid: sid, Digits: '3' });

    const res = await call({ CallSid: sid, Digits: '9' }); // only 3 items
    expect(res.text).toContain("wasn't a valid answer");
    expect(res.text).toContain('Pickup day');
    expect(res.text).toContain('<Gather');
  });

  it('re-asks the failing field when the built-in submit check fails', async () => {
    const sid = 'CA-failcheck';
    await call({ CallSid: sid });
    await call({ CallSid: sid, Digits: 'Ana', SpeechResult: 'Ana' });
    await call({ CallSid: sid, Digits: '99' }); // over max of 20, but numeric so change accepts it
    const res = await call({ CallSid: sid, Digits: '2' }); // Wed -- now click submit
    expect(res.text).toContain('must be between 1 and 20');
    expect(res.text).toContain('Household size');
  });

  it('goes straight back to submit after fixing the field the submit check flagged, without re-asking later fields', async () => {
    const sid = 'CA-reask-submit';
    await call({ CallSid: sid });
    await call({ CallSid: sid, Digits: 'Ana', SpeechResult: 'Ana' });
    await call({ CallSid: sid, Digits: '99' }); // over max of 20, but numeric so the change accepts it
    await call({ CallSid: sid, Digits: '2' }); // Wed -- now click submit, which fails on household size

    const res = await call({ CallSid: sid, Digits: '5' }); // fix household size
    expect(res.text).toContain("you're signed up");
    expect(res.text).toContain('<Hangup/>');
    expect(res.text).not.toContain('Pickup day');

    const list = await request(app).get(`/api/apps/${appId}/submissions`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].data).toEqual({ txtName: 'Ana', txtHouseholdSize: '5', lstPickupDay: 'Wed' });
  });

  it('does not double punctuation when a label already ends in ? or .', async () => {
    const form: FormIR = {
      version: 1,
      form: { name: 'Delivery', caption: 'Delivery Signup' },
      controls: [
        { id: 'chkDelivery', type: 'CheckBox', label: 'Need home delivery?', tabIndex: 0 },
        { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 1 },
      ],
      layout: {},
    };
    const created = await request(app).post('/api/apps').send(form);

    const res = await request(app).post(`/voice/${created.body.appId}`).type('form').send({ CallSid: 'CA-punct' });
    expect(res.text).toContain('Need home delivery? Press 1 for yes, 2 for no.');
    expect(res.text).not.toContain('?.');
  });

  it('rejects a bad Twilio signature', async () => {
    delete process.env.PHONE_SKIP_SIGNATURE;
    process.env.PHONE_AUTH_TOKEN = 'test-auth-token';
    process.env.PUBLIC_BASE_URL = 'http://localhost:8787';

    const res = await request(app)
      .post(`/voice/${appId}`)
      .type('form')
      .set('X-Twilio-Signature', 'not-a-real-signature')
      .send({ CallSid: 'CA-bad' });

    expect(res.status).toBe(403);
  });
});
