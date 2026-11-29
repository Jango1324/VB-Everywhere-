// Per-control property bags (CLAUDE.md section 6.1's "control properties
// readable/writable from VB") and the state() / submit `data` projection
// (docs/EVENTS.md section 5: one key per *input* control, keyed by `id`).

import type { Control, FormIR, Value } from '@vbe/ir';
import { defaultForType } from './vars.ts';

export type ControlProps = Record<string, Value>;

export function initialControlProps(ir: FormIR): Map<string, ControlProps> {
  const props = new Map<string, ControlProps>();
  for (const c of ir.controls) {
    props.set(c.id.toLowerCase(), initialProps(c));
  }
  return props;
}

function initialProps(c: Control): ControlProps {
  const base: ControlProps = { Visible: true, Enabled: true };
  switch (c.type) {
    case 'TextBox':
      base.Text = '';
      break;
    case 'ListBox':
      base.Text = '';
      base.ListIndex = -1;
      break;
    case 'CheckBox':
      base.Value = false;
      break;
    case 'Label':
    case 'CommandButton':
      base.Caption = c.label;
      break;
  }
  return base;
}

export function initialGlobals(ir: FormIR): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const d of ir.code?.ast.globals ?? []) out[d.name.toLowerCase()] = defaultForType(d.varType);
  return out;
}

export function buildState(ir: FormIR, props: Map<string, ControlProps>): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const c of ir.controls) {
    if (c.type !== 'TextBox' && c.type !== 'ListBox' && c.type !== 'CheckBox') continue;
    const bag = props.get(c.id.toLowerCase());
    if (!bag) continue;
    out[c.id] = c.type === 'CheckBox' ? bag.Value : bag.Text;
  }
  return out;
}
