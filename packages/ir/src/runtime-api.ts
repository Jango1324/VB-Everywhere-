// Runtime API (CLAUDE.md section 6.4).
//
// This file is the CONTRACT only: types, not an implementation. Teammate 5
// implements these function signatures by hand in packages/runtime (do not
// touch that folder). Until Gate 1, use src/mock/mock-runtime.ts instead,
// which implements this same contract with canned behaviour.
//
// UI code must treat Effects as the only output of the runtime. Never reach
// into runtime internals.

import type { FormIR } from './form';

export type Value = string | number | boolean;

export type UiEvent = { type: 'click'; id: string } | { type: 'change'; id: string; value: Value };

export type Effect =
  | { type: 'set'; id: string; prop: string; value: Value }
  | { type: 'msgbox'; text: string }
  | { type: 'submit'; data: Record<string, Value> }
  | { type: 'error'; message: string }; // includes "step budget exceeded"

export interface Session {
  start(): Effect[]; // runs Form_Load
  dispatch(e: UiEvent): Effect[]; // click / change
  state(): Record<string, Value>; // current control values
  save(): string; // serialised state (phone calls between webhooks)
}

export type CreateSession = (ir: FormIR, opts?: { maxSteps?: number }) => Session;
export type RestoreSession = (ir: FormIR, saved: string) => Session;
