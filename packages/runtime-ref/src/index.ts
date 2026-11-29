// @vbe/runtime-ref -- a reference implementation of the runtime contract
// (CLAUDE.md section 6.4, docs/CONTRACTS.md, docs/EVENTS.md), for testing
// and as a fallback. Nathaniel's hand-written packages/runtime remains the
// primary engine; never edit that package.

export { createSession, restoreSession } from './session.ts';
export { runSubmitChecks } from './validate.ts';
export type { ControlProps } from './state.ts';
export { buildState, initialControlProps } from './state.ts';
export { isNumericString } from './values.ts';
