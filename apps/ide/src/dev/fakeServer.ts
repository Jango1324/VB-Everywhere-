// Fake stand-in for POST /api/apps (CLAUDE.md section 6.5), same request/
// response shape, used behind VITE_FAKE_SERVER=true while apps/server is
// built in parallel. Delete the flag and this file once the real server is
// up for good.

import type { FormIR } from '@vbe/ir';
import type { MakeAppResult } from '../server';

const FAKE_LATENCY_MS = 600;

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'form';
}

// Deterministic from appId so a given form always gets the same fake
// outcome, while still exercising both the "has a line" and "Phone line not
// configured" result-dialog states across different forms.
function fakePhoneNumber(appId: string): string | null {
  let hash = 0;
  for (const ch of appId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  if (hash % 2 === 0) return null;
  const digits = String(hash % 10000000).padStart(7, '0');
  return `+1 (555) ${digits.slice(0, 3)}-${digits.slice(3)}`;
}

export async function fakeMakeApp(ir: FormIR, appId?: string): Promise<MakeAppResult> {
  await new Promise((resolve) => setTimeout(resolve, FAKE_LATENCY_MS));

  if (!ir.form.name.trim()) {
    throw new Error('Form name is required.');
  }

  const id = appId ?? `${slugify(ir.form.name)}-${Math.random().toString(36).slice(2, 7)}`;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  return {
    appId: id,
    kioskUrl: `${origin}/b/${id}`,
    webUrl: `${origin}/a/${id}`,
    phoneNumber: fakePhoneNumber(id),
  };
}
