// Form IR (CLAUDE.md section 6.1). Frozen contract — change only when the
// lead explicitly asks, since apps/server, apps/kiosk, apps/dashboard and
// packages/runtime all consume this shape.

import type { Program } from './ast';

export type ControlType = 'Label' | 'TextBox' | 'ListBox' | 'CheckBox' | 'CommandButton';

export interface Control {
  id: string; // VB name, e.g. "txtName"; unique, case-insensitive
  type: ControlType;
  label: string; // Caption / prompt; spoken on the phone line
  tabIndex: number; // order on phone + kiosk
  input?: 'text' | 'number' | 'phone'; // TextBox only
  required?: boolean;
  items?: string[]; // ListBox only
  pii?: boolean; // personal data: encrypted at rest, never logged, never sent to AI
}

export interface FormIR {
  version: 1;
  form: { name: string; caption: string };
  controls: Control[];
  layout: Record<string, { x: number; y: number; w: number; h: number }>; // IDE/web only
  code: { source: string; ast: Program };
}

// Control properties readable/writable from VB:
//   Text (TextBox), Caption (Label, CommandButton), Value (CheckBox, Boolean),
//   ListIndex and Text (ListBox), Visible, Enabled (all).
