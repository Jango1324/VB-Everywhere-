// Adapts Nathaniel's hand-written packages/runtime Engine to the team runtime
// contract (CLAUDE.md section 6.4, docs/CONTRACTS.md, docs/EVENTS.md).
//
// Design notes (agreed with the lead before coding):
// - We only ever call his public constructor and handleEvent(); we never read
//   or write his internal fields (pageData, page, required). The adapter is
//   the source of truth for values/state -- Engine is exercised as a
//   write-only validator, so his real type-checking still gets a say.
// - His `handleEvent({type:'submit', next})` is page navigation in his model,
//   not a form submission -- we never send that. Our own `click` built-in
//   checks (required/number/min/max/maxLength) are run entirely in the
//   adapter via @vbe/runtime-ref's runSubmitChecks.
// - VB code is never interpreted here: wherever a handler would run
//   (Form_Load / _Click / _Change), we return one 'VB rules not supported by
//   this engine yet' error effect instead of running it.

import type {
  Control,
  CreateSession,
  Effect,
  FormIR,
  Handler,
  RestoreSession,
  Session,
  UiEvent,
  Value,
} from '@vbe/ir';
import type { ControlProps } from '@vbe/runtime-ref';
import { buildState, initialControlProps, isNumericString, runSubmitChecks } from '@vbe/runtime-ref';
import { Engine } from '../../runtime/engine/engine.js';
import { buildEngineAst } from './map.ts';

const UNSUPPORTED_VB: Effect = { type: 'error', message: 'VB rules not supported by this engine yet' };

type EngineLogEntry = { id: string; value: string | number };

function tryCreateEngine(ir: FormIR): { engine: Engine | null; error: string | null } {
  try {
    return { engine: new Engine(buildEngineAst(ir)), error: null };
  } catch (err) {
    return { engine: null, error: err instanceof Error ? err.message : String(err) };
  }
}

// Forwards an already-validated value into his engine, so his own type
// checking and required-bookkeeping genuinely run. Never throws -- an
// unexpected throw from his side becomes the returned error effect.
function forwardToEngine(
  engine: Engine | null,
  log: EngineLogEntry[],
  id: string,
  value: string | number,
): Effect | null {
  if (!engine) return null;
  try {
    engine.handleEvent({ id, value });
    log.push({ id, value });
    return null;
  } catch (err) {
    return { type: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

function buildSession(
  ir: FormIR,
  engine: Engine | null,
  started: boolean,
  log: EngineLogEntry[],
  props: Map<string, ControlProps>,
): Session {
  const controlById = new Map(ir.controls.map((c) => [c.id.toLowerCase(), c]));

  function findHandler(control: string, event: Handler['event']): Handler | undefined {
    return ir.code?.ast.handlers.find(
      (h) => h.control.toLowerCase() === control.toLowerCase() && h.event === event,
    );
  }

  function dispatchChange(control: Control, value: Value): Effect[] {
    const bag = props.get(control.id.toLowerCase());
    if (!bag || (control.type !== 'TextBox' && control.type !== 'ListBox' && control.type !== 'CheckBox')) {
      return [{ type: 'error', message: `Cannot change ${control.id}` }];
    }

    let forwardError: Effect | null = null;

    if (control.type === 'CheckBox') {
      if (typeof value !== 'boolean') return [{ type: 'error', message: `${control.id} expects true or false` }];
      bag.Value = value; // no equivalent in his engine -- adapter-only.
    } else if (control.type === 'ListBox') {
      if (typeof value !== 'string') return [{ type: 'error', message: `${control.id} expects a string` }];
      const items = control.items ?? [];
      if (value !== '' && !items.includes(value)) {
        // His "list" slot never checks membership (marked @TODO in his code) --
        // we check it ourselves so the error wording matches docs/EVENTS.md.
        return [{ type: 'error', message: `${control.id} has no option "${value}"` }];
      }
      bag.Text = value;
      bag.ListIndex = value === '' ? -1 : items.indexOf(value);
      forwardError = forwardToEngine(engine, log, control.id, value);
    } else {
      // TextBox: EVENTS.md section 3 always sends a string, even for
      // input:'number'. His "numberinput" slot demands a real JS number and
      // throws otherwise, so a non-numeric/blank string is kept only in our
      // own bag.Text (never forwarded) -- the submit-time number check still
      // sees exactly what was typed.
      if (typeof value !== 'string') return [{ type: 'error', message: `${control.id} expects a string` }];
      bag.Text = value;
      if (control.input === 'number') {
        if (isNumericString(value)) {
          forwardError = forwardToEngine(engine, log, control.id, parseFloat(value));
        }
      } else {
        forwardError = forwardToEngine(engine, log, control.id, value);
      }
    }

    if (forwardError) return [forwardError];

    const handler = findHandler(control.id, 'Change');
    if (handler) return [UNSUPPORTED_VB];
    return [];
  }

  function dispatchClick(control: Control): Effect[] {
    const handler = findHandler(control.id, 'Click');
    if (handler) return [UNSUPPORTED_VB];
    if (control.type !== 'CommandButton') return [];
    return runSubmitChecks(ir, props);
  }

  return {
    start(): Effect[] {
      started = true;
      const handler = findHandler('Form', 'Load');
      return handler ? [UNSUPPORTED_VB] : [];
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
      return JSON.stringify({ started, log, props: Object.fromEntries(props) });
    },
  };
}

export const createSession: CreateSession = (ir) => {
  const { engine } = tryCreateEngine(ir);
  return buildSession(ir, engine, false, [], initialControlProps(ir));
};

export const restoreSession: RestoreSession = (ir, saved) => {
  const parsed = JSON.parse(saved) as {
    started: boolean;
    log: EngineLogEntry[];
    props: Record<string, ControlProps>;
  };
  const { engine } = tryCreateEngine(ir);
  if (engine) {
    for (const { id, value } of parsed.log) {
      try {
        engine.handleEvent({ id, value });
      } catch {
        break; // best-effort replay; the adapter's own `props` stays authoritative regardless.
      }
    }
  }
  return buildSession(ir, engine, parsed.started, [...parsed.log], new Map(Object.entries(parsed.props)));
};
