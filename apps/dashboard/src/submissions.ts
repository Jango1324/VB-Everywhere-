import type { Value } from '@vbe/ir';

export type Channel = 'web' | 'phone' | 'kiosk';

export interface Submission {
  id?: string | number;
  channel: Channel;
  data: Record<string, Value>;
  createdAt: string;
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

  const safeData: Record<string, Value> = {};

  for (const [key, field] of Object.entries(data)) {
    if (!isValue(field)) return null;

    // ponytail: food-bank-specific field filtering
    // -> upgrade: use verified FormIR metadata.
    if (
      key === 'txtHouseholdSize' &&
      (typeof field === 'number' ||
        (typeof field === 'string' &&
          /^\d+$/.test(field)))
    ) {
      safeData[key] = field;
    }

    if (
      key === 'lstPickupDay' &&
      (field === 'Mon' || field === 'Wed' || field === 'Fri')
    ) {
      safeData[key] = field;
    }

    if (
      key === 'chkDelivery' &&
      typeof field === 'boolean'
    ) {
      safeData[key] = field;
    }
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