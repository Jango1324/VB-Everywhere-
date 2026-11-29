import type { ControlType } from '@vbe/ir';
import type { CompileError } from '@vbe/compiler';

export type ProcedureEvent = 'Click' | 'Change' | 'Load';

// Real VB6 default events (double-clicking a control opens its code at this
// sub) -- CommandButton/CheckBox/ListBox default to Click, TextBox to Change.
export function defaultEventFor(type: ControlType): 'Click' | 'Change' {
  return type === 'TextBox' ? 'Change' : 'Click';
}

// Matches the checker's CHANGE_CAPABLE list (packages/compiler/src/checker.ts)
// -- duplicated here rather than imported since the compiler package is
// read-only for this task and doesn't export it.
const CHANGE_CAPABLE: ControlType[] = ['TextBox', 'ListBox', 'CheckBox'];

export function proceduresFor(type: ControlType): Array<'Click' | 'Change'> {
  return CHANGE_CAPABLE.includes(type) ? ['Click', 'Change'] : ['Click'];
}

// 0-based line index of `Private Sub <object>_<event>(` in source, or null.
export function findHandlerLine(source: string, object: string, event: string): number | null {
  const target = `${object}_${event}`.toLowerCase();
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const match = /^\s*Private\s+Sub\s+([A-Za-z0-9_]+)\s*\(/i.exec(lines[i]);
    if (match && match[1].toLowerCase() === target) return i;
  }
  return null;
}

// Appends an empty `Private Sub <object>_<event>() ... End Sub` stub to the
// end of source. Returns the 0-based line index of the blank body line, so
// the caller can place the cursor there.
export function appendStub(source: string, object: string, event: string): { source: string; cursorLine: number } {
  const trimmed = source.replace(/[\r\n]+$/, '');
  const lines = trimmed.length > 0 ? trimmed.split('\n') : [];
  if (lines.length > 0) lines.push('');
  lines.push(`Private Sub ${object}_${event}()`);
  const cursorLine = lines.length;
  lines.push('    ');
  lines.push('End Sub');
  return { source: lines.join('\n') + '\n', cursorLine };
}

// The VB6 MsgBox text Run/Make show when there's an uncompiled draft open in
// the Code window -- null means nothing is blocking.
export function compileErrorMessage(errors: CompileError[]): string | null {
  if (errors.length === 0) return null;
  const first = errors[0];
  return `Compile error in line ${first.line}: ${first.message}`;
}
