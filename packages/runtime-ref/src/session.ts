// Session lifecycle and event dispatch (docs/EVENTS.md sections 4 and 7).

import type { Control, CreateSession, Effect, FormIR, Handler, RestoreSession, Session, UiEvent, Value } from '@vbe/ir';
import { execBlock, makeStepCounter } from './interpreter.ts';
import type { ExecContext } from './interpreter.ts';
import { ExitSubSignal, StepBudgetExceeded, VbRuntimeError } from './signals.ts';
import type { ControlProps } from './state.ts';
import { buildState, initialControlProps, initialGlobals } from './state.ts';
import { collectLocalDims } from './vars.ts';
import { runSubmitChecks } from './validate.ts';

const DEFAULT_MAX_STEPS = 10_000;

function buildSession(
  ir: FormIR,
  globals: Record<string, Value>,
  props: Map<string, ControlProps>,
  maxSteps: number,
  started: boolean,
): Session {
  const controlById = new Map(ir.controls.map((c) => [c.id.toLowerCase(), c]));

  function findHandler(control: string, event: Handler['event']): Handler | undefined {
    return ir.code?.ast.handlers.find(
      (h) => h.control.toLowerCase() === control.toLowerCase() && h.event === event,
    );
  }

  function runHandler(handler: Handler | undefined): Effect[] {
    if (!handler) return [];
    const effects: Effect[] = [];
    const locals: Record<string, Value> = {};
    collectLocalDims(handler.body, locals);
    const ctx: ExecContext = {
      ir,
      controlById,
      globals,
      locals,
      props,
      effects,
      step: makeStepCounter(maxSteps),
    };
    try {
      execBlock(handler.body, ctx);
    } catch (err) {
      if (err instanceof ExitSubSignal) {
        // normal early exit, nothing to report
      } else if (err instanceof StepBudgetExceeded) {
        effects.push({ type: 'error', message: 'step budget exceeded' });
      } else if (err instanceof VbRuntimeError) {
        effects.push({ type: 'error', message: err.message });
      } else {
        effects.push({ type: 'error', message: err instanceof Error ? err.message : String(err) });
      }
    }
    return effects;
  }

  function dispatchChange(control: Control, value: Value): Effect[] {
    const bag = props.get(control.id.toLowerCase());
    if (!bag || (control.type !== 'TextBox' && control.type !== 'ListBox' && control.type !== 'CheckBox')) {
      return [{ type: 'error', message: `Cannot change ${control.id}` }];
    }

    if (control.type === 'CheckBox') {
      if (typeof value !== 'boolean') return [{ type: 'error', message: `${control.id} expects true or false` }];
      bag.Value = value;
    } else if (control.type === 'ListBox') {
      if (typeof value !== 'string') return [{ type: 'error', message: `${control.id} expects a string` }];
      const items = control.items ?? [];
      if (value !== '' && !items.includes(value)) {
        return [{ type: 'error', message: `${control.id} has no option "${value}"` }];
      }
      bag.Text = value;
      bag.ListIndex = value === '' ? -1 : items.indexOf(value);
    } else {
      if (typeof value !== 'string') return [{ type: 'error', message: `${control.id} expects a string` }];
      bag.Text = value;
    }

    return runHandler(findHandler(control.id, 'Change'));
  }

  function dispatchClick(control: Control): Effect[] {
    const handler = findHandler(control.id, 'Click');
    if (handler) return runHandler(handler);
    if (control.type === 'CommandButton') return runSubmitChecks(ir, props);
    return [];
  }

  return {
    start(): Effect[] {
      started = true;
      return runHandler(findHandler('Form', 'Load'));
    },
    dispatch(e: UiEvent): Effect[] {
      if (!started) return [{ type: 'error', message: 'session not started' }];
      const control = controlById.get(e.id.toLowerCase());
      if (!control) return [{ type: 'error', message: `Unknown control: ${e.id}` }];
      return e.type === 'change' ? dispatchChange(control, e.value) : dispatchClick(control);
    },
    state(): Record<string, Value> {
      return buildState(ir, props);
    },
    save(): string {
      return JSON.stringify({ globals, props: Object.fromEntries(props), started });
    },
  };
}

export const createSession: CreateSession = (ir, opts) =>
  buildSession(ir, initialGlobals(ir), initialControlProps(ir), opts?.maxSteps ?? DEFAULT_MAX_STEPS, false);

export const restoreSession: RestoreSession = (ir, saved) => {
  const parsed = JSON.parse(saved) as {
    globals: Record<string, Value>;
    props: Record<string, ControlProps>;
    started?: boolean;
  };
  // A restored session continues a call already in progress (EVENTS.md 7.6) --
  // start() ran once on the original session, so dispatch must work right away.
  return buildSession(
    ir,
    parsed.globals,
    new Map(Object.entries(parsed.props)),
    DEFAULT_MAX_STEPS,
    parsed.started ?? true,
  );
};
