// Re-validates submission data server-side (CLAUDE.md section 6.5: "never
// trust the browser") and encrypts/decrypts pii-marked fields for storage.
//
// Reuses @vbe/runtime-ref's runSubmitChecks -- the same required/number/
// min/max/maxLength rules the engine itself runs on submit (docs/CONTRACTS.md
// section 4.1) -- so validation can't drift between the runtime and the
// server (CLAUDE.md section 1).

import type { FormIR, Value } from '@vbe/ir';
import { runSubmitChecks, type ControlProps } from '@vbe/runtime-ref';
import { encryptPii, decryptPii } from './pii.ts';

export type ValidateSubmissionResult = { ok: true; data: Record<string, Value> } | { ok: false; error: string };

export function validateSubmission(ir: FormIR, data: Record<string, unknown>): ValidateSubmissionResult {
  const inputs = ir.controls.filter((c) => c.type === 'TextBox' || c.type === 'ListBox' || c.type === 'CheckBox');
  const props = new Map<string, ControlProps>();

  for (const c of inputs) {
    const value = data[c.id];
    if (c.type === 'CheckBox') {
      if (value !== undefined && typeof value !== 'boolean') {
        return { ok: false, error: `${c.id} must be true or false` };
      }
      props.set(c.id.toLowerCase(), { Value: value === true });
    } else {
      if (value !== undefined && typeof value !== 'string') {
        return { ok: false, error: `${c.id} must be a string` };
      }
      props.set(c.id.toLowerCase(), { Text: value ?? '' });
    }
  }

  const [effect] = runSubmitChecks(ir, props);
  if (effect.type === 'msgbox') return { ok: false, error: effect.text };
  if (effect.type === 'submit') return { ok: true, data: effect.data };
  return { ok: false, error: 'unexpected validation result' };
}

function piiControlIds(ir: FormIR): Set<string> {
  return new Set(ir.controls.filter((c) => c.pii).map((c) => c.id));
}

export function encodeForStorage(ir: FormIR, data: Record<string, Value>): Record<string, Value> {
  const pii = piiControlIds(ir);
  const out: Record<string, Value> = {};
  for (const [id, value] of Object.entries(data)) {
    out[id] = pii.has(id) ? encryptPii(JSON.stringify(value)) : value;
  }
  return out;
}

export function decodeFromStorage(ir: FormIR, stored: Record<string, Value>): Record<string, Value> {
  const pii = piiControlIds(ir);
  const out: Record<string, Value> = {};
  for (const [id, value] of Object.entries(stored)) {
    out[id] = pii.has(id) ? (JSON.parse(decryptPii(String(value))) as Value) : value;
  }
  return out;
}
