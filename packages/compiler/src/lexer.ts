// Lexer for the VB v1 subset (CLAUDE.md section 6.3). Hand-rolled: no parser
// libraries, per the lead's instruction.

import type { Loc } from '@vbe/ir';

export interface CompileError {
  message: string;
  line: number;
  col: number;
  endCol: number;
}

export type TokenKind = 'Keyword' | 'Ident' | 'Num' | 'Str' | 'Op' | 'Newline' | 'EOF';

export interface Token {
  kind: TokenKind;
  text: string; // decoded value for Str; original casing for Ident/Keyword/Op
  value?: number; // Num only: the parsed numeric value
  loc: Loc;
  endCol: number; // one past the token's last column (so [col, endCol) is the span)
}

const KEYWORDS = new Set([
  'private', 'sub', 'end', 'if', 'then', 'elseif', 'else', 'for', 'to', 'step', 'next',
  'do', 'while', 'loop', 'exit', 'dim', 'as', 'not', 'and', 'or', 'true', 'false',
]);

const TWO_CHAR_OPS = ['<>', '<=', '>='];
const ONE_CHAR_OPS = '+-*/&=(),.<>';

function isIdentStart(ch: string): boolean {
  return /[A-Za-z]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

class Lexer {
  private i = 0;
  private line = 1;
  private col = 1;
  private readonly tokens: Token[] = [];
  private readonly errors: CompileError[] = [];

  constructor(private readonly src: string) {}

  run(): { tokens: Token[]; errors: CompileError[] } {
    while (this.i < this.src.length) this.next();
    this.push('EOF', '', this.loc(), this.col);
    return { tokens: this.tokens, errors: this.errors };
  }

  private loc(): Loc {
    return { line: this.line, col: this.col };
  }

  private peek(offset = 0): string {
    return this.src[this.i + offset] ?? '';
  }

  private advance(): string {
    const ch = this.src[this.i];
    this.i++;
    this.col++;
    return ch;
  }

  private push(kind: TokenKind, text: string, loc: Loc, endCol: number, value?: number): void {
    this.tokens.push({ kind, text, value, loc, endCol });
  }

  private error(message: string, loc: Loc, endCol: number): void {
    this.errors.push({ message, line: loc.line, col: loc.col, endCol });
  }

  private next(): void {
    const ch = this.peek();

    if (ch === '\r') {
      this.advance();
      return;
    }
    if (ch === '\n') {
      const loc = this.loc();
      this.advance();
      this.push('Newline', '\n', loc, loc.col + 1);
      this.line++;
      this.col = 1;
      return;
    }
    if (ch === ' ' || ch === '\t') {
      this.advance();
      return;
    }
    if (ch === "'") {
      this.skipToEndOfLine();
      return;
    }
    if (ch === '"') {
      this.readString();
      return;
    }
    if (isDigit(ch)) {
      this.readNumber();
      return;
    }
    if (isIdentStart(ch)) {
      this.readIdentOrKeyword();
      return;
    }

    for (const op of TWO_CHAR_OPS) {
      if (ch === op[0] && this.peek(1) === op[1]) {
        const loc = this.loc();
        this.advance();
        this.advance();
        this.push('Op', op, loc, loc.col + 2);
        return;
      }
    }
    if (ONE_CHAR_OPS.includes(ch)) {
      const loc = this.loc();
      this.advance();
      this.push('Op', ch, loc, loc.col + 1);
      return;
    }

    const loc = this.loc();
    this.advance();
    this.error(`Unexpected character '${ch}'`, loc, loc.col + 1);
  }

  private skipToEndOfLine(): void {
    while (this.i < this.src.length && this.peek() !== '\n') this.advance();
  }

  private readString(): void {
    const loc = this.loc();
    this.advance(); // opening quote
    let value = '';
    while (true) {
      const ch = this.peek();
      if (ch === '' || ch === '\n') {
        this.error('Unterminated string', loc, this.col);
        break;
      }
      if (ch === '"') {
        if (this.peek(1) === '"') {
          value += '"';
          this.advance();
          this.advance();
          continue;
        }
        this.advance(); // closing quote
        break;
      }
      value += this.advance();
    }
    this.push('Str', value, loc, this.col);
  }

  private readNumber(): void {
    const loc = this.loc();
    let text = '';
    while (isDigit(this.peek())) text += this.advance();
    if (this.peek() === '.' && isDigit(this.peek(1))) {
      text += this.advance();
      while (isDigit(this.peek())) text += this.advance();
    }
    this.push('Num', text, loc, this.col, Number(text));
  }

  private readIdentOrKeyword(): void {
    const loc = this.loc();
    let text = '';
    while (isIdentPart(this.peek())) text += this.advance();

    if (text.toLowerCase() === 'rem') {
      this.skipToEndOfLine();
      return;
    }
    const kind: TokenKind = KEYWORDS.has(text.toLowerCase()) ? 'Keyword' : 'Ident';
    this.push(kind, text, loc, this.col);
  }
}

export function lex(source: string): { tokens: Token[]; errors: CompileError[] } {
  return new Lexer(source).run();
}
