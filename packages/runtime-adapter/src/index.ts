// @vbe/runtime-adapter -- adapts Nathaniel's hand-written packages/runtime
// Engine (packages/runtime/engine/engine.js) to the team runtime contract
// (CLAUDE.md section 6.4, docs/CONTRACTS.md, docs/EVENTS.md). Only reads
// packages/runtime (by relative import) and calls its public constructor and
// handleEvent() -- never edits, creates, or deletes anything in that folder.

export { createSession, restoreSession } from './session.ts';
