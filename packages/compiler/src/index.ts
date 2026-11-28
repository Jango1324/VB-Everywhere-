// VB source -> FormIR with a checked AST (CLAUDE.md section 6.3). Not
// implemented yet — H0 scaffolding only. Until this exists, use the fixtures
// in packages/ir/fixtures and the mock runtime.

import type { Control, FormIR } from '@vbe/ir';

export function compile(source: string, controls: Control[]): FormIR {
  throw new Error('not implemented');
}
