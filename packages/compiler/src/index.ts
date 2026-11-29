// VB source -> FormIR's checked AST (CLAUDE.md section 6.3). Lexer -> parser
// (with error recovery) -> checker, each a small file judges can read.

import type { Control, Program } from '@vbe/ir';
import { check } from './checker';
import type { CompileError } from './lexer';
import { lex } from './lexer';
import { parse } from './parser';

export type { CompileError } from './lexer';

export type CompileResult = { ok: true; ast: Program } | { ok: false; errors: CompileError[] };

function byPosition(a: CompileError, b: CompileError): number {
  return a.line - b.line || a.col - b.col;
}

export function compile(source: string, controls: Control[]): CompileResult {
  const { tokens, errors: lexErrors } = lex(source);
  const { program, errors: parseErrors } = parse(tokens);
  const syntaxErrors = [...lexErrors, ...parseErrors].sort(byPosition);
  if (syntaxErrors.length > 0) return { ok: false, errors: syntaxErrors };

  const checkErrors = check(program, controls);
  if (checkErrors.length > 0) return { ok: false, errors: checkErrors.sort(byPosition) };

  return { ok: true, ast: program };
}
