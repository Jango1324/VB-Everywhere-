// Recursive-descent parser for the VB v1 subset (CLAUDE.md section 6.3) ->
// the AST types from @vbe/ir. Hand-rolled: no parser libraries.
//
// Precedence, low to high: Or, And, Not, comparison, &, + -, * /, unary -.
// On a bad statement, records a friendly error and skips to the next line,
// so several errors can be reported from one source.

import type { Dim, Expr, Handler, Loc, Program, Ref, Stmt } from '@vbe/ir';
import type { CompileError, Token } from './lexer';

const VAR_TYPES = ['String', 'Integer', 'Double', 'Boolean', 'Variant'] as const;
const FN_NAMES = ['Len', 'Val', 'Trim', 'UCase', 'IsNumeric'] as const;
const COMPARISON_OPS = ['=', '<>', '<=', '>=', '<', '>'] as const;
type ComparisonOp = (typeof COMPARISON_OPS)[number];

// Reserved VB keywords with no v1 grammar production of their own -- give a
// specific error instead of a confusing generic one when they show up where
// a statement or declaration was expected.
const UNSUPPORTED_FEATURES: Record<string, string> = {
  select: 'Select Case',
  function: 'Function',
  goto: 'GoTo',
  on: 'On Error',
  with: 'With',
};

class ParseError extends Error {
  constructor(readonly error: CompileError) {
    super(error.message);
  }
}

function titleCase(word: string): string {
  return word[0].toUpperCase() + word.slice(1);
}

class Parser {
  private pos = 0;
  readonly errors: CompileError[] = [];

  constructor(private readonly tokens: Token[]) {}

  parseProgram(): Program {
    const globals: Dim[] = [];
    const handlers: Handler[] = [];

    this.skipNewlines();
    while (!this.atEOF()) {
      try {
        this.checkUnsupportedFeature();
        if (this.atKeyword('dim')) globals.push(this.parseDim());
        else if (this.atKeyword('private')) handlers.push(this.parseHandler());
        else this.fail('Expected Dim or Private Sub', this.cur());
        this.expectStmtEnd();
      } catch (e) {
        this.recover(e);
      }
      this.skipNewlines();
    }
    return { globals, handlers };
  }

  // ---- declarations -------------------------------------------------

  private parseDim(): Dim {
    const tok = this.expectKeyword('dim');
    const name = this.expectIdent().text;
    if (this.atOp('(')) this.fail('Arrays are not supported yet', tok);
    this.expectKeyword('as');
    const typeTok = this.expectIdent();
    const varType = VAR_TYPES.find((t) => t.toLowerCase() === typeTok.text.toLowerCase());
    if (!varType) {
      this.fail(`Expected a type after As (${VAR_TYPES.join(', ')})`, typeTok);
    }
    return { kind: 'Dim', name, varType, loc: tok.loc };
  }

  private parseHandler(): Handler {
    const tok = this.expectKeyword('private');
    this.checkUnsupportedFeature();
    this.expectKeyword('sub');
    const nameTok = this.expectIdent();
    const { control, event } = this.splitSubName(nameTok);
    this.expectOp('(');
    this.expectOp(')');
    this.expectStmtEnd();

    const body = this.parseStmtList(() => this.atKeywordSeq('end', 'sub'));
    this.expectKeyword('end');
    this.expectKeyword('sub');
    return { control, event, body, loc: tok.loc };
  }

  private splitSubName(tok: Token): { control: string; event: Handler['event'] } {
    const name = tok.text;
    if (name.toLowerCase() === 'form_load') return { control: 'Form', event: 'Load' };

    const idx = name.lastIndexOf('_');
    const suffix = idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
    if (idx > 0 && suffix === 'click') return { control: name.slice(0, idx), event: 'Click' };
    if (idx > 0 && suffix === 'change') return { control: name.slice(0, idx), event: 'Change' };
    this.fail('Expected _Click, _Change, or Form_Load after the sub name', tok);
  }

  // ---- statements -----------------------------------------------------

  private parseStmtList(isEnd: () => boolean): Stmt[] {
    const stmts: Stmt[] = [];
    this.skipNewlines();
    while (!this.atEOF() && !isEnd()) {
      try {
        stmts.push(this.parseStatement());
        this.expectStmtEnd();
      } catch (e) {
        this.recover(e);
      }
      this.skipNewlines();
    }
    return stmts;
  }

  private parseStatement(): Stmt {
    this.checkUnsupportedFeature();
    if (this.atKeyword('dim')) return this.parseDim();
    if (this.atKeyword('if')) return this.parseIf();
    if (this.atKeyword('for')) return this.parseFor();
    if (this.atKeyword('do')) return this.parseDoWhile();
    if (this.atKeyword('exit')) return this.parseExitSub();
    if (this.atIdent()) return this.parseIdentStatement();
    this.fail('Expected a statement', this.cur());
  }

  private parseExitSub(): Stmt {
    const tok = this.expectKeyword('exit');
    this.expectKeyword('sub');
    return { kind: 'ExitSub', loc: tok.loc };
  }

  private parseIdentStatement(): Stmt {
    const nameTok = this.advance();

    if (this.atOp('.')) {
      this.advance();
      const propTok = this.expectIdent();
      const target: Ref = { kind: 'Prop', control: nameTok.text, prop: propTok.text, loc: nameTok.loc };
      if (!this.atOp('=')) this.fail(`Expected = after ${nameTok.text}.${propTok.text}`, this.cur());
      this.advance();
      return { kind: 'Assign', target, value: this.parseExpr(), loc: nameTok.loc };
    }

    if (this.atOp('=')) {
      this.advance();
      const target: Ref = { kind: 'Var', name: nameTok.text, loc: nameTok.loc };
      return { kind: 'Assign', target, value: this.parseExpr(), loc: nameTok.loc };
    }

    const lower = nameTok.text.toLowerCase();
    if (lower === 'msgbox') {
      let args: Expr[];
      if (this.atOp('(')) {
        this.advance();
        args = [this.parseExpr()];
        this.expectOp(')');
      } else {
        args = [this.parseExpr()];
      }
      return { kind: 'Call', name: 'MsgBox', args, loc: nameTok.loc };
    }
    if (lower === 'submit') {
      return { kind: 'Call', name: 'Submit', args: [], loc: nameTok.loc };
    }
    if (this.atOp('(')) this.fail('Arrays are not supported yet', nameTok);
    this.fail(`${nameTok.text} is not a valid statement here`, nameTok);
  }

  private parseIf(): Stmt {
    const tok = this.expectKeyword('if');
    const cond = this.parseExpr();
    this.expectKeyword('then', 'Expected Then after the If condition');

    if (!this.atNewline() && !this.atEOF()) {
      const stmt = this.parseStatement();
      return { kind: 'If', branches: [{ cond, body: [stmt] }], loc: tok.loc };
    }
    this.expectStmtEnd();

    const isBranchEnd = () => this.atKeyword('elseif') || this.atKeyword('else') || this.atKeywordSeq('end', 'if');
    const branches = [{ cond, body: this.parseStmtList(isBranchEnd) }];

    while (this.atKeyword('elseif')) {
      this.advance();
      const elseIfCond = this.parseExpr();
      this.expectKeyword('then', 'Expected Then after the ElseIf condition');
      this.expectStmtEnd();
      branches.push({ cond: elseIfCond, body: this.parseStmtList(isBranchEnd) });
    }

    let elseBody: Stmt[] | undefined;
    if (this.atKeyword('else')) {
      this.advance();
      this.expectStmtEnd();
      elseBody = this.parseStmtList(() => this.atKeywordSeq('end', 'if'));
    }

    this.expectKeyword('end');
    this.expectKeyword('if');
    return { kind: 'If', branches, else: elseBody, loc: tok.loc };
  }

  private parseFor(): Stmt {
    const tok = this.expectKeyword('for');
    const varName = this.expectIdent().text;
    this.expectOp('=');
    const from = this.parseExpr();
    this.expectKeyword('to');
    const to = this.parseExpr();
    let step: Expr | undefined;
    if (this.atKeyword('step')) {
      this.advance();
      step = this.parseExpr();
    }
    this.expectStmtEnd();

    const body = this.parseStmtList(() => this.atKeyword('next'));
    this.expectKeyword('next');
    if (this.atIdent()) this.advance(); // optional loop variable after Next

    return { kind: 'For', var: varName, from, to, step, body, loc: tok.loc };
  }

  private parseDoWhile(): Stmt {
    const tok = this.expectKeyword('do');
    this.expectKeyword('while');
    const cond = this.parseExpr();
    this.expectStmtEnd();

    const body = this.parseStmtList(() => this.atKeyword('loop'));
    this.expectKeyword('loop');
    return { kind: 'DoWhile', cond, body, loc: tok.loc };
  }

  // ---- expressions, precedence low to high -----------------------------

  private parseExpr(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.atKeyword('or')) {
      this.advance();
      left = { kind: 'Binary', op: 'Or', left, right: this.parseAnd(), loc: left.loc };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.atKeyword('and')) {
      this.advance();
      left = { kind: 'Binary', op: 'And', left, right: this.parseNot(), loc: left.loc };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.atKeyword('not')) {
      const tok = this.advance();
      return { kind: 'Unary', op: 'Not', operand: this.parseNot(), loc: tok.loc };
    }
    return this.parseComparison();
  }

  private parseComparison(): Expr {
    let left = this.parseConcat();
    while (this.atOp(...COMPARISON_OPS)) {
      const op = this.advance().text as ComparisonOp;
      left = { kind: 'Binary', op, left, right: this.parseConcat(), loc: left.loc };
    }
    return left;
  }

  private parseConcat(): Expr {
    let left = this.parseAdd();
    while (this.atOp('&')) {
      this.advance();
      left = { kind: 'Binary', op: '&', left, right: this.parseAdd(), loc: left.loc };
    }
    return left;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.atOp('+', '-')) {
      const op = this.advance().text as '+' | '-';
      left = { kind: 'Binary', op, left, right: this.parseMul(), loc: left.loc };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnaryMinus();
    while (this.atOp('*', '/')) {
      const op = this.advance().text as '*' | '/';
      left = { kind: 'Binary', op, left, right: this.parseUnaryMinus(), loc: left.loc };
    }
    return left;
  }

  private parseUnaryMinus(): Expr {
    if (this.atOp('-')) {
      const tok = this.advance();
      return { kind: 'Unary', op: '-', operand: this.parseUnaryMinus(), loc: tok.loc };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    if (this.atNum()) {
      const tok = this.advance();
      return { kind: 'Num', value: tok.value!, loc: tok.loc };
    }
    if (this.atStr()) {
      const tok = this.advance();
      return { kind: 'Str', value: tok.text, loc: tok.loc };
    }
    if (this.atKeyword('true')) {
      const tok = this.advance();
      return { kind: 'Bool', value: true, loc: tok.loc };
    }
    if (this.atKeyword('false')) {
      const tok = this.advance();
      return { kind: 'Bool', value: false, loc: tok.loc };
    }
    if (this.atOp('(')) {
      this.advance();
      const expr = this.parseExpr();
      this.expectOp(')');
      return expr;
    }
    if (this.atIdent()) {
      const nameTok = this.advance();
      if (this.atOp('(')) {
        this.advance();
        const fnName = FN_NAMES.find((n) => n.toLowerCase() === nameTok.text.toLowerCase());
        if (!fnName) this.fail(`${nameTok.text} is not a recognized function`, nameTok);
        const args: Expr[] = [];
        if (!this.atOp(')')) {
          args.push(this.parseExpr());
          while (this.atOp(',')) {
            this.advance();
            args.push(this.parseExpr());
          }
        }
        this.expectOp(')');
        return { kind: 'Fn', name: fnName, args, loc: nameTok.loc };
      }
      if (this.atOp('.')) {
        this.advance();
        const propTok = this.expectIdent();
        return { kind: 'Prop', control: nameTok.text, prop: propTok.text, loc: nameTok.loc };
      }
      return { kind: 'Var', name: nameTok.text, loc: nameTok.loc };
    }
    this.fail('Expected an expression', this.cur());
  }

  // ---- token helpers ----------------------------------------------------

  private cur(): Token {
    return this.tokens[this.pos];
  }

  private advance(): Token {
    const tok = this.cur();
    this.pos = Math.min(this.pos + 1, this.tokens.length - 1);
    return tok;
  }

  private atEOF(): boolean {
    return this.cur().kind === 'EOF';
  }

  private atNewline(): boolean {
    return this.cur().kind === 'Newline';
  }

  private atIdent(): boolean {
    return this.cur().kind === 'Ident';
  }

  private atNum(): boolean {
    return this.cur().kind === 'Num';
  }

  private atStr(): boolean {
    return this.cur().kind === 'Str';
  }

  private atKeyword(word: string): boolean {
    const tok = this.cur();
    return tok.kind === 'Keyword' && tok.text.toLowerCase() === word;
  }

  private atKeywordSeq(word: string, next: string): boolean {
    if (!this.atKeyword(word)) return false;
    const peek = this.tokens[Math.min(this.pos + 1, this.tokens.length - 1)];
    return peek.kind === 'Keyword' && peek.text.toLowerCase() === next;
  }

  private atOp(...ops: string[]): boolean {
    const tok = this.cur();
    return tok.kind === 'Op' && ops.includes(tok.text);
  }

  private skipNewlines(): void {
    while (this.atNewline()) this.advance();
  }

  private expectStmtEnd(): void {
    if (this.atNewline()) {
      this.advance();
      return;
    }
    if (this.atEOF()) return;
    this.fail('Expected end of statement', this.cur());
  }

  private expectKeyword(word: string, message = `Expected ${titleCase(word)}`): Token {
    if (this.atKeyword(word)) return this.advance();
    this.fail(message, this.cur());
  }

  private expectOp(op: string, message = `Expected '${op}'`): Token {
    if (this.atOp(op)) return this.advance();
    this.fail(message, this.cur());
  }

  private expectIdent(message = 'Expected an identifier'): Token {
    if (this.atIdent()) return this.advance();
    this.fail(message, this.cur());
  }

  private checkUnsupportedFeature(): void {
    const tok = this.cur();
    if (tok.kind !== 'Ident') return;
    const feature = UNSUPPORTED_FEATURES[tok.text.toLowerCase()];
    if (feature) this.fail(`${feature} is not supported yet`, tok);
  }

  private fail(message: string, tok: Token): never {
    throw new ParseError({ message, line: tok.loc.line, col: tok.loc.col, endCol: tok.endCol });
  }

  private recover(e: unknown): void {
    if (!(e instanceof ParseError)) throw e;
    this.errors.push(e.error);
    while (!this.atEOF() && !this.atNewline()) this.advance();
    if (this.atNewline()) this.advance();
  }
}

export function parse(tokens: Token[]): { program: Program; errors: CompileError[] } {
  const parser = new Parser(tokens);
  const program = parser.parseProgram();
  return { program, errors: parser.errors };
}
