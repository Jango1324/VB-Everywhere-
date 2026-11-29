// VB variable scoping: module-level `Dim`s (Program.globals) persist for the
// session's lifetime; a `Dim` inside a handler body is local to that one call.

import type { Dim, Stmt, Value } from '@vbe/ir';

export function defaultForType(t: Dim['varType']): Value {
  switch (t) {
    case 'String':
    case 'Variant':
      return '';
    case 'Boolean':
      return false;
    case 'Integer':
    case 'Double':
      return 0;
  }
}

// Pre-scans a handler body (recursively, like the checker does) so every
// local variable exists with its default value before the body runs.
export function collectLocalDims(body: Stmt[], out: Record<string, Value>): void {
  for (const s of body) {
    if (s.kind === 'Dim') {
      out[s.name.toLowerCase()] = defaultForType(s.varType);
    } else if (s.kind === 'If') {
      for (const branch of s.branches) collectLocalDims(branch.body, out);
      if (s.else) collectLocalDims(s.else, out);
    } else if (s.kind === 'For' || s.kind === 'DoWhile') {
      collectLocalDims(s.body, out);
    }
  }
}

export function getVar(name: string, locals: Record<string, Value>, globals: Record<string, Value>): Value {
  const key = name.toLowerCase();
  if (key in locals) return locals[key];
  return globals[key] ?? '';
}

export function setVar(
  name: string,
  value: Value,
  locals: Record<string, Value>,
  globals: Record<string, Value>,
): void {
  const key = name.toLowerCase();
  if (key in locals) locals[key] = value;
  else globals[key] = value;
}
