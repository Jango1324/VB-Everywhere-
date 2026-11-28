// AST for the VB v1 subset (CLAUDE.md section 6.2).
// Shared with Teammate 5's hand-written interpreter (packages/runtime) — change
// the shape of these types only with his OK, since it breaks his code too.
//
// Every node carries `loc` so the IDE can underline errors and so the
// compiler's golden tests can assert exact source positions.

export interface Loc {
  line: number;
  col: number;
}

export interface Program {
  globals: Dim[];
  handlers: Handler[];
}

// Form_Load -> control "Form"
export interface Handler {
  control: string;
  event: 'Click' | 'Change' | 'Load';
  body: Stmt[];
  loc: Loc;
}

export interface Dim {
  kind: 'Dim';
  name: string;
  varType: 'String' | 'Integer' | 'Double' | 'Boolean' | 'Variant';
  loc: Loc;
}

export type Stmt =
  | Dim
  | { kind: 'Assign'; target: Ref; value: Expr; loc: Loc }
  | { kind: 'If'; branches: { cond: Expr; body: Stmt[] }[]; else?: Stmt[]; loc: Loc }
  | { kind: 'For'; var: string; from: Expr; to: Expr; step?: Expr; body: Stmt[]; loc: Loc }
  | { kind: 'DoWhile'; cond: Expr; body: Stmt[]; loc: Loc }
  | { kind: 'Call'; name: 'MsgBox' | 'Submit'; args: Expr[]; loc: Loc }
  | { kind: 'ExitSub'; loc: Loc };

export type Ref =
  | { kind: 'Var'; name: string; loc: Loc }
  | { kind: 'Prop'; control: string; prop: string; loc: Loc };

export type Expr =
  | { kind: 'Num'; value: number; loc: Loc }
  | { kind: 'Str'; value: string; loc: Loc }
  | { kind: 'Bool'; value: boolean; loc: Loc }
  | Ref
  | {
      kind: 'Binary';
      op: '+' | '-' | '*' | '/' | '&' | '=' | '<>' | '<' | '>' | '<=' | '>=' | 'And' | 'Or';
      left: Expr;
      right: Expr;
      loc: Loc;
    }
  | { kind: 'Unary'; op: '-' | 'Not'; operand: Expr; loc: Loc }
  | { kind: 'Fn'; name: 'Len' | 'Val' | 'Trim' | 'UCase' | 'IsNumeric'; args: Expr[]; loc: Loc };
