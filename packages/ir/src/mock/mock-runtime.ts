// ============================================================================
// MOCK RUNTIME — not the real interpreter.
//
// Teammate 5 hand-writes the real @vbe/runtime (packages/runtime, do not
// touch). This mock exists only so the IDE and other apps have something to
// run against before Gate 1 (H8). It is hand-tailored to the shape of
// fixtures/foodbank.ir.json (a control named "cmdSubmit" that submits, a
// control named "txtName" that is required) and does not interpret the VB
// AST at all — it ignores ir.code entirely.
// ============================================================================

import type { FormIR } from '../form';
import type { CreateSession, Effect, RestoreSession, Session, UiEvent, Value } from '../runtime-api';

function initialState(ir: FormIR): Record<string, Value> {
  const state: Record<string, Value> = {};
  for (const control of ir.controls) {
    if (control.type === 'CheckBox') state[control.id] = false;
    else if (control.type === 'TextBox' || control.type === 'ListBox') state[control.id] = '';
  }
  return state;
}

function makeSession(state: Record<string, Value>): Session {
  return {
    start(): Effect[] {
      return [];
    },
    dispatch(e: UiEvent): Effect[] {
      if (e.type === 'change') {
        state[e.id] = e.value;
        return [];
      }
      if (e.id !== 'cmdSubmit') return [];

      const name = state.txtName;
      if (typeof name !== 'string' || name.trim().length === 0) {
        return [{ type: 'msgbox', text: 'Please enter your name.' }];
      }
      return [{ type: 'submit', data: { ...state } }];
    },
    state(): Record<string, Value> {
      return { ...state };
    },
    save(): string {
      return JSON.stringify(state);
    },
  };
}

// ponytail: opts.maxSteps / the "step budget exceeded" error effect is not
// enforced here -> upgrade: enforced by the real runtime (packages/runtime).
export const createSession: CreateSession = (ir) => makeSession(initialState(ir));

export const restoreSession: RestoreSession = (_ir, saved) =>
  makeSession(JSON.parse(saved) as Record<string, Value>);
