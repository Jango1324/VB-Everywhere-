// Client for POST /api/apps (CLAUDE.md section 6.5 / docs/CONTRACTS.md section 5).
// VITE_FAKE_SERVER=true routes to a same-shape fake (./dev/fakeServer) while
// Teammate 1's real apps/server is built in parallel.

import type { FormIR } from '@vbe/ir';
import { fakeMakeApp } from './dev/fakeServer';

const DEFAULT_API_URL = 'http://localhost:8787';

export interface MakeAppResult {
  appId: string;
  kioskUrl: string;
  phoneNumber: string | null;
}

function apiUrl(): string {
  return import.meta.env.VITE_API_URL || DEFAULT_API_URL;
}

export async function makeApp(ir: FormIR): Promise<MakeAppResult> {
  if (import.meta.env.VITE_FAKE_SERVER === 'true') return fakeMakeApp(ir);

  let res: Response;
  try {
    res = await fetch(`${apiUrl()}/api/apps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ir),
    });
  } catch {
    throw new Error(`Could not reach the server at ${apiUrl()}.`);
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `Server error (${res.status})`;
    throw new Error(message);
  }
  return body as MakeAppResult;
}
