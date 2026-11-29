// VB v1 interpreter (CLAUDE.md section 6.3) over the checked AST from
// @vbe/ir (section 6.2). Only ever reached with already-compiled code, so
// errors here are real runtime problems (e.g. division by zero), not syntax
// issues -- those become an `error` effect, never a thrown exception.

import type { Control, Effect, Expr, FormIR, Ref, Stmt, Value } from '@vbe/ir';
import { ExitSubSignal, StepBudgetExceeded, VbRuntimeError } from './signals.ts';
import type { ControlProps } from './state.ts';
import { defaultForType, getVar, setVar } from './vars.ts';
import { isNumericValue, toBool, toNum, toStr } from './values.ts';
import { runSubmitChecks } from './validate.ts';

export interface ExecContext {
  ir: FormIR;
  controlById: Map<string, Control>;
  globals: Record<string, Value>;
  locals: Record<string, Value>;
  props: Map<string, ControlProps>;
  effects: Effect[];
  step: () => void;
}

export function makeStepCounter(max: number): () => void {
  let n = 0;
  return () => {
    n++;
    if (n > max) throw new StepBudgetExceeded();
  };
}

export function execBlock(body: Stmt[], ctx: ExecContext): void {
  for (const stmt of body) exec(stmt, ctx);
}

function exec(stmt: Stmt, ctx: ExecContext): void {
  ctx.step();
  switch (stmt.kind) {
    case 'Dim':
      ctx.locals[stmt.name.toLowerCase()] = defaultForType(stmt.varType);
      return;
    case 'Assign': {
      const value = evalExpr(stmt.value, ctx);
      if (stmt.target.kind === 'Var') setVar(stmt.target.name, value, ctx.locals, ctx.globals);
      else setProp(stmt.target, value, ctx);
      return;
    }
    case 'If':
      for (const branch of stmt.branches) {
        if (toBool(evalExpr(branch.cond, ctx))) {
          execBlock(branch.body, ctx);
          return;
        }
      }
      if (stmt.else) execBlock(stmt.else, ctx);
      return;
    case 'For': {
      const from = toNum(evalExpr(stmt.from, ctx));
      const to = toNum(evalExpr(stmt.to, ctx));
      const step = stmt.step ? toNum(evalExpr(stmt.step, ctx)) : 1;
      for (let i = from; step >= 0 ? i <= to : i >= to; i += step) {
        ctx.step(); // covers an empty-body loop; see DoWhile below
        setVar(stmt.var, i, ctx.locals, ctx.globals);
        execBlock(stmt.body, ctx);
      }
      return;
    }
    case 'DoWhile':
      while (toBool(evalExpr(stmt.cond, ctx))) {
        ctx.step(); // an empty body never calls exec(), so the loop needs its own tick
        execBlock(stmt.body, ctx);
      }
      return;
    case 'Call':
      execCall(stmt, ctx);
      return;
    case 'ExitSub':
      throw new ExitSubSignal();
  }
}

function execCall(stmt: { name: 'MsgBox' | 'Submit'; args: Expr[] }, ctx: ExecContext): void {
  if (stmt.name === 'MsgBox') {
    const text = toStr(evalExpr(stmt.args[0], ctx));
    ctx.effects.push({ type: 'msgbox', text });
    return;
  }
  ctx.effects.push(...runSubmitChecks(ctx.ir, ctx.props));
}

function evalExpr(e: Expr, ctx: ExecContext): Value {
  switch (e.kind) {
    case 'Num':
    case 'Str':
    case 'Bool':
      return e.value;
    case 'Var':
      return getVar(e.name, ctx.locals, ctx.globals);
    case 'Prop':
      return getProp(e, ctx);
    case 'Binary':
      return evalBinary(e, ctx);
    case 'Unary': {
      const v = evalExpr(e.operand, ctx);
      return e.op === '-' ? -toNum(v) : !toBool(v);
    }
    case 'Fn':
      return evalFn(e, ctx);
  }
}

function evalBinary(
  e: { op: string; left: Expr; right: Expr; loc: { line: number } },
  ctx: ExecContext,
): Value {
  const l = evalExpr(e.left, ctx);
  const r = evalExpr(e.right, ctx);
  switch (e.op) {
    case '&':
      return toStr(l) + toStr(r);
    case '+':
      return toNum(l) + toNum(r);
    case '-':
      return toNum(l) - toNum(r);
    case '*':
      return toNum(l) * toNum(r);
    case '/': {
      const divisor = toNum(r);
      if (divisor === 0) throw new VbRuntimeError(`Division by zero (line ${e.loc.line})`);
      return toNum(l) / divisor;
    }
    case 'And':
      return toBool(l) && toBool(r);
    case 'Or':
      return toBool(l) || toBool(r);
    default:
      return compare(e.op, l, r);
  }
}

function compare(op: string, l: Value, r: Value): boolean {
  const a: number | string = isNumericValue(l) && isNumericValue(r) ? toNum(l) : toStr(l);
  const b: number | string = isNumericValue(l) && isNumericValue(r) ? toNum(r) : toStr(r);
  switch (op) {
    case '=':
      return a === b;
    case '<>':
      return a !== b;
    case '<':
      return a < b;
    case '>':
      return a > b;
    case '<=':
      return a <= b;
    case '>=':
      return a >= b;
    default:
      return false;
  }
}

function evalFn(e: { name: 'Len' | 'Val' | 'Trim' | 'UCase' | 'IsNumeric'; args: Expr[] }, ctx: ExecContext): Value {
  const arg = evalExpr(e.args[0], ctx);
  switch (e.name) {
    case 'Len':
      return toStr(arg).length;
    case 'Val':
      return toNum(arg);
    case 'Trim':
      return toStr(arg).trim();
    case 'UCase':
      return toStr(arg).toUpperCase();
    case 'IsNumeric':
      return isNumericValue(arg);
  }
}

const CANONICAL_PROPS = ['Text', 'Caption', 'Value', 'ListIndex', 'Visible', 'Enabled'];
function canonicalProp(name: string): string {
  return CANONICAL_PROPS.find((p) => p.toLowerCase() === name.toLowerCase()) ?? name;
}

function getProp(ref: { control: string; prop: string }, ctx: ExecContext): Value {
  const bag = ctx.props.get(ref.control.toLowerCase());
  if (!bag) return '';
  return bag[canonicalProp(ref.prop)] ?? '';
}

// ponytail: setting ListBox .Text or .ListIndex from VB code does not sync
// the other half of the pair (only the change-event path in session.ts
// does) -> upgrade: mirror them here too if a fixture ever needs it.
function setProp(ref: Ref & { kind: 'Prop' }, value: Value, ctx: ExecContext): void {
  const bag = ctx.props.get(ref.control.toLowerCase());
  if (!bag) return;
  const prop = canonicalProp(ref.prop);
  bag[prop] = value;
  const id = ctx.controlById.get(ref.control.toLowerCase())?.id ?? ref.control;
  ctx.effects.push({ type: 'set', id, prop, value });
}
