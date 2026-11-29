import { describe, it, expect } from 'vitest';
import type { Control } from '@vbe/ir';

import {
  parseSubmission,
  countSubmissions,
  getAppId,
  getOwnerKey,
  stripOwnerKeyFromUrl,
  resolveApiBase,
  buildCsv,
  csvFilename,
  inputFields,
  unionFields,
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

  it('passes through every field key, regardless of name -- which keys belong to the form is decided later by inputFields', () => {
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

    expect(result?.data).toEqual({
      ...validSubmission.data,
      txtName: 'Test User',
      txtPhone: '5550100000',
      txtDOB: '2000-01-01',
      txtAllergies: 'Example allergy',
    });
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

describe('stripOwnerKeyFromUrl', () => {
  it('removes ?key=, leaving other params and the path alone', () => {
    expect(stripOwnerKeyFromUrl('http://localhost:5175/d/abc123?key=secret&demo=1')).toBe(
      'http://localhost:5175/d/abc123?demo=1',
    );
  });

  it('leaves no stray "?" when key was the only param', () => {
    expect(stripOwnerKeyFromUrl('http://localhost:5175/d/abc123?key=secret')).toBe(
      'http://localhost:5175/d/abc123',
    );
  });

  it('is a no-op when there is no key param', () => {
    expect(stripOwnerKeyFromUrl('http://localhost:5175/d/abc123?demo=1')).toBe(
      'http://localhost:5175/d/abc123?demo=1',
    );
  });
});

describe('inputFields', () => {
  it('keeps only TextBox/ListBox/CheckBox controls, in tabIndex order, id -> label', () => {
    const controls: Control[] = [
      { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 5 },
      { id: 'lblTitle', type: 'Label', label: 'Sign up', tabIndex: 1 },
      { id: 'txtHouseholdSize', type: 'TextBox', label: 'Household size', tabIndex: 3 },
      { id: 'txtName', type: 'TextBox', label: 'Your name', tabIndex: 2 },
      { id: 'chkDelivery', type: 'CheckBox', label: 'Need delivery?', tabIndex: 4 },
    ];

    expect(inputFields(controls)).toEqual([
      { id: 'txtName', label: 'Your name' },
      { id: 'txtHouseholdSize', label: 'Household size' },
      { id: 'chkDelivery', label: 'Need delivery?' },
    ]);
  });

  it('returns an empty list for a form with no input controls', () => {
    expect(inputFields([{ id: 'lblTitle', type: 'Label', label: 'Hello', tabIndex: 1 }])).toEqual([]);
  });
});

describe('unionFields', () => {
  it('falls back to the keys actually seen, label = id', () => {
    const rows: Submission[] = [
      { channel: 'web', createdAt: '2026-11-28T12:00:00Z', data: { txtHouseholdSize: '4' } },
      { channel: 'phone', createdAt: '2026-11-28T13:00:00Z', data: { lstPickupDay: 'Wed' } },
    ];
    expect(unionFields(rows)).toEqual([
      { id: 'txtHouseholdSize', label: 'txtHouseholdSize' },
      { id: 'lstPickupDay', label: 'lstPickupDay' },
    ]);
  });
});

describe('buildCsv', () => {
  const fields = [
    { id: 'txtHouseholdSize', label: 'Household size' },
    { id: 'chkDelivery', label: 'Need delivery?' },
    { id: 'lstPickupDay', label: 'Pickup day' },
  ];

  it('builds one row per submission, one column per given field, in that order', () => {
    const rows: Submission[] = [
      { channel: 'web', createdAt: '2026-11-28T12:00:00Z', data: { txtHouseholdSize: '4', chkDelivery: true } },
      { channel: 'phone', createdAt: '2026-11-28T13:00:00Z', data: { lstPickupDay: 'Wed' } },
    ];

    const csv = buildCsv(rows, fields);
    const lines = csv.trim().split('\r\n');

    // toLocaleString() itself contains a comma, so the Time field is quoted too.
    expect(lines[0]).toBe('Time,Channel,Household size,Need delivery?,Pickup day');
    expect(lines[1]).toBe(`"${new Date(rows[0].createdAt).toLocaleString()}",web,4,true,`);
    expect(lines[2]).toBe(`"${new Date(rows[1].createdAt).toLocaleString()}",phone,,,Wed`);
  });

  it('ignores data keys that are not in the given fields', () => {
    const rows: Submission[] = [
      {
        channel: 'kiosk',
        createdAt: '2026-11-28T12:00:00Z',
        data: { txtHouseholdSize: '4', txtSomeOtherFormsField: 'should not appear' },
      },
    ];

    const csv = buildCsv(rows, fields);
    expect(csv).not.toContain('should not appear');
  });

  it('escapes commas, quotes and newlines in field values', () => {
    const notesFields = [
      { id: 'txtAllergies', label: 'Allergies' },
      { id: 'txtNotes', label: 'Notes' },
      { id: 'txtAddress', label: 'Address' },
    ];
    const rows: Submission[] = [
      {
        channel: 'kiosk',
        createdAt: '2026-11-28T12:00:00Z',
        data: {
          txtAllergies: 'peanuts, tree nuts',
          txtNotes: 'the "best" kid',
          txtAddress: '12 Main St\nApt 4',
        },
      },
    ];

    const csv = buildCsv(rows, notesFields);
    const dataLine = csv.trim().split('\r\n')[1];

    expect(dataLine).toBe(
      `"${new Date(rows[0].createdAt).toLocaleString()}",kiosk,"peanuts, tree nuts","the ""best"" kid","12 Main St\nApt 4"`,
    );
  });

  it('returns just a header row for no submissions', () => {
    expect(buildCsv([], [])).toBe('Time,Channel\r\n');
  });
});

describe('csvFilename', () => {
  it('slugifies the form name', () => {
    expect(csvFilename('Food Bank Sign-Up')).toBe('Food-Bank-Sign-Up-submissions.csv');
  });

  it('falls back to "export" when the form name is unknown', () => {
    expect(csvFilename(null)).toBe('export-submissions.csv');
    expect(csvFilename('')).toBe('export-submissions.csv');
    expect(csvFilename('***')).toBe('export-submissions.csv');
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