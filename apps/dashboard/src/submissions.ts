import type { Control, Value } from '@vbe/ir';

export type Channel = 'web' | 'phone' | 'kiosk';

export interface Submission {
  id?: string | number;
  channel: Channel;
  data: Record<string, Value>;
  createdAt: string;
}

// A column to show/export: one per input control on the form (TextBox,
// ListBox, CheckBox -- the only control types a submission's data has a key
// for, docs/EVENTS.md section 5), label is the display header.
export interface Field {
  id: string;
  label: string;
}

export const channels: Channel[] = [
  'web',
  'phone',
  'kiosk',
];

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isValue(value: unknown): value is Value {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

export function validateSubmission(
  value: unknown,
): Submission | null {
  if (!isRecord(value)) return null;

  const { id, channel, data, createdAt } = value;

  if (
    channel !== 'web' &&
    channel !== 'phone' &&
    channel !== 'kiosk'
  ) {
    return null;
  }

  if (
    typeof createdAt !== 'string' ||
    !Number.isFinite(Date.parse(createdAt))
  ) {
    return null;
  }

  if (!isRecord(data)) return null;

  // Every key/value pair passes through as long as the value is a plain
  // Value -- which fields actually belong to this form (and their display
  // labels) is decided later, from the form's own FormIR (see inputFields),
  // not hardcoded here.
  const safeData: Record<string, Value> = {};

  for (const [key, field] of Object.entries(data)) {
    if (!isValue(field)) return null;
    safeData[key] = field;
  }

  const submission: Submission = {
    channel,
    data: safeData,
    createdAt,
  };

  if (typeof id === 'string' || typeof id === 'number') {
    submission.id = id;
  }

  return submission;
}

export function parseSubmission(
  raw: string,
): Submission | null {
  try {
    return validateSubmission(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function parseSubmissionList(
  value: unknown,
): Submission[] {
  // ponytail: support array and wrapped-array responses
  // until Michael's exact response format is confirmed.
  const list = Array.isArray(value)
    ? value
    : isRecord(value)
      ? value.submissions
      : null;

  if (!Array.isArray(list)) {
    throw new Error('Invalid submission list.');
  }

  return list.map((item) => {
    const submission = validateSubmission(item);

    if (!submission) {
      throw new Error('Invalid submission in list.');
    }

    return submission;
  });
}

// Reads :appId from the URL. Handles /d/:appId (served by the server, same
// pattern as the kiosk's /k/:appId), a bare /:appId (the dashboard's own vite
// dev server has no /d/ prefix), and an explicit ?appId= override.
export function getAppId(
  pathname: string,
  search: string,
): string | null {
  const fromQuery = new URLSearchParams(search).get('appId');
  if (fromQuery) return fromQuery;

  const match = pathname.match(/^\/(?:d\/)?([a-zA-Z0-9-]+)\/?$/);
  return match ? match[1] : null;
}

// Reads ?key= -- the owner key the IDE's Make dialogs put in the Dashboard
// link (docs/CONTRACTS.md 5.1). EventSource can't set headers, so this is
// the only way the dashboard page can authenticate.
export function getOwnerKey(search: string): string | null {
  return new URLSearchParams(search).get('key');
}

// Removes ?key= from a URL, leaving every other part (path, other query
// params, hash) untouched. Used right after reading the key out of it, so
// it never sits in the address bar, browser history, or a shared screenshot.
export function stripOwnerKeyFromUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('key');
  return url.toString();
}

// VITE_API_URL always wins when set. Otherwise: the vite dev server (port
// 5175) has no API of its own, so default to the server's local port; when
// built and served by the server itself (apps/server/dist via /d/:appId),
// the API is the same origin.
export function resolveApiBase(
  viteApiUrl: string | undefined,
  isDev: boolean,
  origin: string,
): string {
  const base = viteApiUrl || (isDev ? 'http://localhost:8787' : origin);
  return base.replace(/\/+$/, '');
}

const INPUT_TYPES: Control['type'][] = ['TextBox', 'ListBox', 'CheckBox'];

// The form's own input controls, in tabIndex order, id -> display label.
// Fetched from GET /b/:appId -- this is what decides which submission data
// keys are shown/exported, and under what header, instead of a hardcoded
// field list. Any data key with no matching control (of any form) is
// simply never read by buildCsv/the table, so it's silently ignored.
export function inputFields(controls: Control[]): Field[] {
  return controls
    .filter((c) => INPUT_TYPES.includes(c.type))
    .slice()
    .sort((a, b) => a.tabIndex - b.tabIndex)
    .map((c) => ({ id: c.id, label: c.label }));
}

// Fallback for when no form is known yet (demo mode, or the bundle fetch
// hasn't resolved) -- the union of data keys actually seen, label = id.
export function unionFields(submissions: Submission[]): Field[] {
  return Array.from(new Set(submissions.flatMap((s) => Object.keys(s.data)))).map((id) => ({ id, label: id }));
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

// One row per submission: time, channel, then one column per given field.
// Caller picks which submissions (e.g. channel-filtered) and fields
// (inputFields of the current form, or unionFields as a fallback).
export function buildCsv(submissions: Submission[], fields: Field[]): string {
  const header = ['Time', 'Channel', ...fields.map((f) => f.label)];

  const rows = submissions.map((s) => [
    new Date(s.createdAt).toLocaleString(),
    s.channel,
    ...fields.map((f) => (f.id in s.data ? String(s.data[f.id]) : '')),
  ]);

  return [header, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n';
}

// <form-name>-submissions.csv, with the form name (untrusted FormIR data)
// cut down to filename-safe characters; falls back to "export" when unknown
// (e.g. demo mode, or the bundle fetch hasn't resolved yet).
export function csvFilename(formName: string | null): string {
  const slug = (formName ?? '').trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${slug || 'export'}-submissions.csv`;
}

export function countSubmissions(
  submissions: Submission[],
): Record<Channel | 'total', number> {
  const counts = {
    total: 0,
    web: 0,
    phone: 0,
    kiosk: 0,
  };

  for (const submission of submissions) {
    counts.total += 1;
    counts[submission.channel] += 1;
  }

  return counts;
}