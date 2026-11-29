// VB value coercion (CLAUDE.md section 6.4's `Value = string | number | boolean`).
// Shared by the interpreter (expression evaluation) and the built-in submit checks.

import type { Value } from '@vbe/ir';

const NUMERIC_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

export function isNumericString(s: string): boolean {
  const t = s.trim();
  return t.length > 0 && NUMERIC_RE.test(t);
}

export function isNumericValue(v: Value): boolean {
  if (typeof v === 'number') return true;
  if (typeof v === 'string') return isNumericString(v);
  return false;
}

export function toStr(v: Value): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  return String(v);
}

// Val(): leading numeric prefix, 0 if none (VB semantics -- never throws).
export function toNum(v: Value): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const m = v.trim().match(/^[+-]?(\d+\.?\d*|\.\d+)/);
  return m ? parseFloat(m[0]) : 0;
}

export function toBool(v: Value): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return v.trim().length > 0;
}
