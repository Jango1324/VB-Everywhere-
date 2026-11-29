import type { Value } from '@vbe/ir';

export type Channel = 'web' | 'phone' | 'kiosk';

export interface Submission {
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

export function parseSubmission(
  raw: string,
): Submission | null {
  try {
    const value: unknown = JSON.parse(raw);

    if (!isRecord(value)) return null;

    const { channel, data, createdAt } = value;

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

      // ponytail: retain only known non-PII food-bank fields
      // -> upgrade: derive allowed fields from verified FormIR.
      if (
        key === 'txtHouseholdSize' ||
        key === 'lstPickupDay' ||
        key === 'chkDelivery'
      ) {
        safeData[key] = field;
      }
    }

    return {
      channel,
      data: safeData,
      createdAt,
    };
  } catch {
    return null;
  }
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