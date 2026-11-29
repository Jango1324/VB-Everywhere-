// Checker for the parsed AST (CLAUDE.md section 6.3's checker rules), run
// after a clean parse. Walks the AST once to collect Dim scopes, once more
// to validate every control/property/variable reference.

import type { Control, Expr, Handler, Loc, Program, Ref, Stmt } from '@vbe/ir';
import type { CompileError } from './lexer';

const CHANGE_CAPABLE: Control['type'][] = ['TextBox', 'ListBox', 'CheckBox'];

const PROPERTIES: Partial<Record<Control['type'], string[]>> = {
  TextBox: ['Text', 'Visible', 'Enabled'],
  Label: ['Caption', 'Visible', 'Enabled'],
  CommandButton: ['Caption', 'Visible', 'Enabled'],
  CheckBox: ['Value', 'Visible', 'Enabled'],
  ListBox: ['ListIndex', 'Text', 'Visible', 'Enabled'],
};

// Checker errors anchor on an AST node's `loc`, which (unlike a lexer Token)
// has no stored length -- so every checker error spans exactly the name it
// is about, computed from that name's own string length.
function errorAt(message: string, loc: Loc, length: number): CompileError {
  return { message, line: loc.line, col: loc.col, endCol: loc.col + length };
}

function forEachStmt(stmts: Stmt[], visit: (s: Stmt) => void): void {
  for (const stmt of stmts) {
    visit(stmt);
    if (stmt.kind === 'If') {
      for (const branch of stmt.branches) forEachStmt(branch.body, visit);
      if (stmt.else) forEachStmt(stmt.else, visit);
    } else if (stmt.kind === 'For' || stmt.kind === 'DoWhile') {
      forEachStmt(stmt.body, visit);
    }
  }
}

export function check(program: Program, controls: Control[]): CompileError[] {
  const errors: CompileError[] = [];
  const controlById = new Map(controls.map((c) => [c.id.toLowerCase(), c]));
  const globalNames = new Set(program.globals.map((d) => d.name.toLowerCase()));
  const seenHandlers = new Set<string>();

  for (const handler of program.handlers) {
    const key = `${handler.control.toLowerCase()}_${handler.event.toLowerCase()}`;
    if (seenHandlers.has(key)) {
      errors.push(errorAt(`Duplicate handler for ${handler.control}_${handler.event}`, handler.loc, 1));
    }
    seenHandlers.add(key);

    checkHandlerTarget(handler, controlById, errors);

    const declared = new Set(globalNames);
    forEachStmt(handler.body, (s) => {
      if (s.kind === 'Dim') declared.add(s.name.toLowerCase());
    });
    forEachStmt(handler.body, (s) => checkStmt(s, declared, controlById, errors));
  }

  return errors;
}

function checkHandlerTarget(
  handler: Handler,
  controlById: Map<string, Control>,
  errors: CompileError[],
): void {
  if (handler.control === 'Form') return; // Form_Load always valid, not a real control

  const control = controlById.get(handler.control.toLowerCase());
  if (!control) {
    errors.push(errorAt(`Unknown control: ${handler.control}`, handler.loc, 1));
    return;
  }
  if (handler.event === 'Change' && !CHANGE_CAPABLE.includes(control.type)) {
    errors.push(errorAt(`${control.type} does not have a Change event`, handler.loc, 1));
  }
}

function checkStmt(
  stmt: Stmt,
  declared: Set<string>,
  controlById: Map<string, Control>,
  errors: CompileError[],
): void {
  const expr = (e: Expr) => checkExpr(e, declared, controlById, errors);

  switch (stmt.kind) {
    case 'Dim':
    case 'ExitSub':
      return;
    case 'Assign':
      checkRef(stmt.target, declared, controlById, errors);
      expr(stmt.value);
      return;
    case 'If':
      for (const branch of stmt.branches) expr(branch.cond);
      return;
    case 'For':
      checkVariable(stmt.var, stmt.loc, declared, errors);
      expr(stmt.from);
      expr(stmt.to);
      if (stmt.step) expr(stmt.step);
      return;
    case 'DoWhile':
      expr(stmt.cond);
      return;
    case 'Call':
      for (const arg of stmt.args) expr(arg);
      return;
  }
}

function checkExpr(
  expr: Expr,
  declared: Set<string>,
  controlById: Map<string, Control>,
  errors: CompileError[],
): void {
  switch (expr.kind) {
    case 'Num':
    case 'Str':
    case 'Bool':
      return;
    case 'Var':
    case 'Prop':
      checkRef(expr, declared, controlById, errors);
      return;
    case 'Binary':
      checkExpr(expr.left, declared, controlById, errors);
      checkExpr(expr.right, declared, controlById, errors);
      return;
    case 'Unary':
      checkExpr(expr.operand, declared, controlById, errors);
      return;
    case 'Fn':
      for (const arg of expr.args) checkExpr(arg, declared, controlById, errors);
      return;
  }
}

function checkRef(
  ref: Ref,
  declared: Set<string>,
  controlById: Map<string, Control>,
  errors: CompileError[],
): void {
  if (ref.kind === 'Var') {
    checkVariable(ref.name, ref.loc, declared, errors);
    return;
  }

  const control = controlById.get(ref.control.toLowerCase());
  if (!control) {
    errors.push(errorAt(`Unknown control: ${ref.control}`, ref.loc, ref.control.length));
    return;
  }
  const allowed = PROPERTIES[control.type] ?? [];
  if (!allowed.some((p) => p.toLowerCase() === ref.prop.toLowerCase())) {
    const length = ref.control.length + 1 + ref.prop.length;
    errors.push(errorAt(`${control.type} has no property '${ref.prop}'`, ref.loc, length));
  }
}

function checkVariable(name: string, loc: Loc, declared: Set<string>, errors: CompileError[]): void {
  if (!declared.has(name.toLowerCase())) {
    errors.push(errorAt(`Variable '${name}' is not declared. Add: Dim ${name} As ...`, loc, name.length));
  }
}
