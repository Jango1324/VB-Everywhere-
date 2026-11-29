import { describe, it, expect } from 'vitest';

import {
  parseSubmission,
  countSubmissions,
  getAppId,
  getOwnerKey,
  resolveApiBase,
} from './submissions';

import type { Submission } from './submissions';

const validSubmission: Submission = {
  channel: 'kiosk',
  createdAt: '2026-11-28T12:00:00Z',
  data: {
    txtHouseholdSize: '4',
    lstPickupDay: 'Wed',
    chkDelivery: true,
  },
};

describe('Submission validation', () => {
  it('accepts a valid submission', () => {
    expect(
      parseSubmission(JSON.stringify(validSubmission)),
    ).toEqual(validSubmission);
  });

  it('accepts all three supported channels', () => {
    for (const channel of ['web', 'phone', 'kiosk']) {
      const result = parseSubmission(
        JSON.stringify({
          ...validSubmission,
          channel,
        }),
      );

      expect(result?.channel).toBe(channel);
    }
  });

  it('rejects invalid JSON', () => {
    expect(parseSubmission('invalid json')).toBeNull();
  });

  it('rejects unsupported channels', () => {
    expect(
      parseSubmission(
        JSON.stringify({
          ...validSubmission,
          channel: 'unknown',
        }),
      ),
    ).toBeNull();
  });

  it('rejects invalid timestamps', () => {
    expect(
      parseSubmission(
        JSON.stringify({
          ...validSubmission,
          createdAt: 'invalid date',
        }),
      ),
    ).toBeNull();
  });

  it('rejects missing submission data', () => {
    expect(
      parseSubmission(
        JSON.stringify({
          channel: 'web',
          createdAt: validSubmission.createdAt,
        }),
      ),
    ).toBeNull();
  });

  it('rejects nested objects as field values', () => {
    expect(
      parseSubmission(
        JSON.stringify({
          ...validSubmission,
          data: {
            txtHouseholdSize: { value: 4 },
          },
        }),
      ),
    ).toBeNull();
  });

  it('removes personal information', () => {
    const result = parseSubmission(
      JSON.stringify({
        ...validSubmission,
        data: {
          ...validSubmission.data,
          txtName: 'Test User',
          txtPhone: '5550100000',
          txtDOB: '2000-01-01',
          txtAllergies: 'Example allergy',
        },
      }),
    );

    expect(result?.data).toEqual(validSubmission.data);
  });

  it('rejects null and array payloads', () => {
    expect(parseSubmission('null')).toBeNull();
    expect(parseSubmission('[]')).toBeNull();
  });
});

describe('Submission counters', () => {
  it('returns zero counts for an empty dashboard', () => {
    expect(countSubmissions([])).toEqual({
      total: 0,
      web: 0,
      phone: 0,
      kiosk: 0,
    });
  });

  it('counts submissions by channel correctly', () => {
    const submissions: Submission[] = [
      { ...validSubmission, channel: 'web' },
      { ...validSubmission, channel: 'web' },
      { ...validSubmission, channel: 'phone' },
      { ...validSubmission, channel: 'kiosk' },
    ];

    expect(countSubmissions(submissions)).toEqual({
      total: 4,
      web: 2,
      phone: 1,
      kiosk: 1,
    });
  });
});

describe('getAppId', () => {
  const id = '569896b6-26fa-4256-9269-7492deae212a';

  it('reads a bare /:appId path (the dashboard vite dev server)', () => {
    expect(getAppId(`/${id}`, '')).toBe(id);
  });

  it('reads /d/:appId (served by the server, same pattern as /k/)', () => {
    expect(getAppId(`/d/${id}`, '')).toBe(id);
    expect(getAppId(`/d/${id}/`, '')).toBe(id);
  });

  it('prefers an explicit ?appId= override', () => {
    expect(getAppId('/', `?appId=${id}`)).toBe(id);
  });

  it('returns null with no app id anywhere', () => {
    expect(getAppId('/', '')).toBeNull();
  });
});

describe('getOwnerKey', () => {
  it('reads ?key= from the URL', () => {
    expect(getOwnerKey('?key=secret-key')).toBe('secret-key');
  });

  it('returns null with no key in the URL', () => {
    expect(getOwnerKey('')).toBeNull();
  });
});

describe('resolveApiBase', () => {
  it('prefers VITE_API_URL when set', () => {
    expect(
      resolveApiBase('https://configured.example/', true, 'http://127.0.0.1:5175'),
    ).toBe('https://configured.example');
  });

  it('defaults to localhost:8787 in dev with no VITE_API_URL', () => {
    expect(resolveApiBase(undefined, true, 'http://127.0.0.1:5175')).toBe(
      'http://localhost:8787',
    );
  });

  it('falls back to the same origin when served by the server (not dev)', () => {
    expect(resolveApiBase(undefined, false, 'https://hacksaw-drastic-math.ngrok-free.dev')).toBe(
      'https://hacksaw-drastic-math.ngrok-free.dev',
    );
  });
});