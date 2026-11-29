// Form IR (CLAUDE.md section 6.1). Frozen contract — change only when the
// lead explicitly asks, since apps/server, apps/kiosk, apps/dashboard and
// packages/runtime all consume this shape.
//
// v1.1 (agreed with Nathaniel/Teammate 5): additions only, all optional,
// backward compatible with every v1 fixture and test. See docs/CONTRACTS.md.

import type { Program } from './ast';

export type ControlType =
  | 'Label'
  | 'TextBox'
  | 'ListBox'
  | 'CheckBox'
  | 'CommandButton'
  | 'Image' // v2, accepted by the schema but ignored by everything in v1
  | 'Slider'; // v2, accepted by the schema but ignored by everything in v1

// Theme names are CSS templates the apps ship; forms never carry CSS.
export const THEMES = ['classic', 'high-contrast'] as const;
export type ThemeName = (typeof THEMES)[number];

export interface Control {
  id: string; // VB name, e.g. "txtName"; unique, case-insensitive. Never the display text — see `label`.
  type: ControlType;
  label: string; // Caption / prompt; spoken on the phone line. Plain display text, distinct from `id`.
  tabIndex: number; // order on phone + kiosk
  input?: 'text' | 'long' | 'number' | 'phone'; // TextBox only. "date" is reserved for v2 — not a valid value yet.
  required?: boolean;
  min?: number; // input:'number' only
  max?: number; // input:'number' only
  maxLength?: number; // TextBox only (text/long)
  items?: string[]; // ListBox only
  pii?: boolean; // personal data: encrypted at rest, never logged, never sent to AI
  style?: unknown; // v2, accepted by the schema but ignored by everything in v1
}

export interface FormIR {
  version: 1;
  form: {
    name: string;
    caption: string;
    description?: string;
    theme?: ThemeName;
    pages?: unknown; // v2, accepted by the schema but ignored by everything in v1
  };
  controls: Control[];
  layout: Record<string, { x: number; y: number; w: number; h: number }>; // IDE/web only
  code?: { source: string; ast: Program }; // optional: a form with no VB code is valid
}

// Control properties readable/writable from VB:
//   Text (TextBox), Caption (Label, CommandButton), Value (CheckBox, Boolean),
//   ListIndex and Text (ListBox), Visible, Enabled (all).
