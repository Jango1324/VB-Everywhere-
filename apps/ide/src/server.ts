// Client for POST /api/apps (CLAUDE.md section 6.5 / docs/CONTRACTS.md section 5).
// VITE_FAKE_SERVER=true routes to a same-shape fake (./dev/fakeServer) while
// Teammate 1's real apps/server is built in parallel.

import type { FormIR } from '@vbe/ir';
import { fakeMakeApp } from './dev/fakeServer';

const DEFAULT_API_URL = 'http://localhost:8787';

export interface MakeAppResult {
  appId: string;
  kioskUrl: string;
  webUrl: string;
  phoneNumber: string | null;
}

function apiUrl(): string {
  return import.meta.env.VITE_API_URL || DEFAULT_API_URL;
}

async function send(method: 'POST' | 'PUT', url: string, ir: FormIR): Promise<Response> {
  try {
    return await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ir) });
  } catch {
    throw new Error(`Could not reach the server at ${apiUrl()}.`);
  }
}

async function parseResult(res: Response): Promise<MakeAppResult> {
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

// appId present -> re-Make: PUT to update the same app (docs/CONTRACTS.md 5) so
// web/phone/kiosk of one form share one appId instead of forking into three.
// A 404 means the server's db was reset -- fall back to making a new app.
export async function makeApp(ir: FormIR, appId?: string): Promise<MakeAppResult> {
  if (import.meta.env.VITE_FAKE_SERVER === 'true') return fakeMakeApp(ir, appId);

  if (appId) {
    const res = await send('PUT', `${apiUrl()}/api/apps/${appId}`, ir);
    if (res.status !== 404) return parseResult(res);
  }
  return parseResult(await send('POST', `${apiUrl()}/api/apps`, ir));
}
