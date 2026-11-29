import { describe, expect, it } from 'vitest';
import { lex } from './lexer';

function kinds(source: string) {
  return lex(source).tokens.map((t) => t.kind);
}

describe('lex', () => {
  it('reads keywords case-insensitively, preserving original casing', () => {
    const { tokens } = lex('dIm If THEN');
    expect(tokens.map((t) => t.kind)).toEqual(['Keyword', 'Keyword', 'Keyword', 'EOF']);
    expect(tokens.map((t) => t.text)).toEqual(['dIm', 'If', 'THEN', '']);
  });

  it('reads identifiers, numbers, and operators including multi-char ones', () => {
    const { tokens, errors } = lex('txtName.Text <> 0');
    expect(errors).toEqual([]);
    expect(tokens.map((t) => [t.kind, t.text])).toEqual([
      ['Ident', 'txtName'],
      ['Op', '.'],
      ['Ident', 'Text'],
      ['Op', '<>'],
      ['Num', '0'],
      ['EOF', ''],
    ]);
  });

  it('parses a decimal number', () => {
    const { tokens } = lex('3.5');
    expect(tokens[0].value).toBe(3.5);
  });

  it('decodes a string with an escaped quote', () => {
    const { tokens } = lex('"Say ""hi"""');
    expect(tokens[0]).toMatchObject({ kind: 'Str', text: 'Say "hi"' });
  });

  it('treats a leading quote as a comment to end of line', () => {
    expect(kinds("' a comment\nDim x")).toEqual(['Newline', 'Keyword', 'Ident', 'EOF']);
  });

  it('treats a bare Rem as a comment to end of line, but not Remove', () => {
    expect(kinds('Rem a comment\nDim x')).toEqual(['Newline', 'Keyword', 'Ident', 'EOF']);
    expect(kinds('Remove')).toEqual(['Ident', 'EOF']);
  });

  it('tracks line and column (1-based)', () => {
    const { tokens } = lex('Dim x\n  y = 1');
    const dim = tokens[0];
    expect(dim.loc).toEqual({ line: 1, col: 1 });
    expect(dim.endCol).toBe(4);

    const y = tokens.find((t) => t.text === 'y')!;
    expect(y.loc).toEqual({ line: 2, col: 3 });
  });

  it('reports an unterminated string but keeps lexing', () => {
    const { tokens, errors } = lex('"unterminated\nDim x');
    expect(errors).toEqual([{ message: 'Unterminated string', line: 1, col: 1, endCol: 14 }]);
    expect(tokens.map((t) => t.kind)).toEqual(['Str', 'Newline', 'Keyword', 'Ident', 'EOF']);
  });

  it('reports an unexpected character but keeps lexing', () => {
    const { tokens, errors } = lex('x = @1');
    expect(errors).toEqual([{ message: "Unexpected character '@'", line: 1, col: 5, endCol: 6 }]);
    expect(tokens.map((t) => t.kind)).toEqual(['Ident', 'Op', 'Num', 'EOF']);
  });
});
