// Built-in submit validation (docs/CONTRACTS.md section 4.1, docs/EVENTS.md
// section 5). Runs independent of any VB code -- on a `Submit` call and on a
// CommandButton click with no handler.

import type { Control, Effect, FormIR } from '@vbe/ir';
import type { ControlProps } from './state.ts';
import { buildState } from './state.ts';
import { isNumericString } from './values.ts';

export function runSubmitChecks(ir: FormIR, props: Map<string, ControlProps>): Effect[] {
  const inputs = ir.controls
    .filter((c) => c.type === 'TextBox' || c.type === 'ListBox' || c.type === 'CheckBox')
    .sort((a, b) => a.tabIndex - b.tabIndex);

  for (const c of inputs) {
    const bag = props.get(c.id.toLowerCase());
    if (!bag) continue;
    const failure = checkControl(c, bag);
    if (failure) return [{ type: 'msgbox', text: failure }];
  }
  return [{ type: 'submit', data: buildState(ir, props) }];
}

function checkControl(c: Control, bag: ControlProps): string | null {
  if (c.type === 'CheckBox') {
    if (c.required && bag.Value !== true) return `${c.label} is required`;
    return null;
  }

  const text = String(bag.Text ?? '');
  if (c.required && text.trim().length === 0) return `${c.label} is required`;

  if (c.type === 'TextBox' && c.input === 'number' && text.trim().length > 0) {
    if (!isNumericString(text)) return `${c.label} must be a number`;
    const n = parseFloat(text);
    if ((c.min !== undefined && n < c.min) || (c.max !== undefined && n > c.max)) {
      return `${c.label} must be between ${c.min} and ${c.max}`;
    }
  }

  if (c.type === 'TextBox' && c.maxLength !== undefined && text.length > c.maxLength) {
    return `${c.label} must be at most ${c.maxLength} characters.`;
  }

  return null;
}
