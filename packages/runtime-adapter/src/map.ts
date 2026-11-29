// Maps our FormIR (CLAUDE.md section 6.1) onto Nathaniel's engine input shape
// (packages/runtime/engine/engine.js): one page, elements with {id, type, required}.

import type { Control, FormIR } from '@vbe/ir';

export const ENGINE_VERSION = 'v0.0.0';
export const PAGE_NAME = 'page1';

type EngineElementType = 'textinput' | 'numberinput' | 'button' | 'list' | 'label';

export interface EngineElement {
  id: string;
  type: EngineElementType;
  required: 0 | 1;
}

export interface EngineAst {
  version: typeof ENGINE_VERSION;
  start: typeof PAGE_NAME;
  pages: Record<typeof PAGE_NAME, { elements: EngineElement[] }>;
}

// His engine's `data.r === 1` check is a strict equality, not a truthiness
// check -- so `required` has to be the literal number 1/0, not true/false.
function elementType(c: Control): EngineElementType {
  switch (c.type) {
    case 'TextBox':
      return c.input === 'number' ? 'numberinput' : 'textinput';
    case 'ListBox':
      return 'list';
    case 'CommandButton':
      return 'button';
    default:
      // Label, and the v2-reserved Image/Slider -- non-interactive, falls into
      // his `default:` branch (not stored, not counted toward `required`).
      return 'label';
  }
}

// CheckBox has no equivalent in his engine (his only boolean slot, "button",
// is for buttons, not checkboxes) -- left out of his elements entirely and
// tracked purely in the adapter's own ControlProps (see session.ts).
export function buildEngineAst(ir: FormIR): EngineAst {
  const elements: EngineElement[] = [];
  for (const c of ir.controls) {
    if (c.type === 'CheckBox') continue;
    elements.push({
      id: c.id,
      type: elementType(c),
      required: c.required && c.type !== 'CommandButton' ? 1 : 0,
    });
  }
  return { version: ENGINE_VERSION, start: PAGE_NAME, pages: { [PAGE_NAME]: { elements } } };
}
