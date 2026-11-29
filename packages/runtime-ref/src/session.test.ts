// Golden-path tests mirror docs/EVENTS.md section 10 (the food-bank worked
// example) and section 9 (error cases). Everything here is also exercised
// by `node scripts/try-engine.mjs` with ENGINE=ref against the real fixture.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FormIR } from '@vbe/ir';
import { describe, expect, it } from 'vitest';
import { createSession, restoreSession } from './session';

const fixturePath = fileURLToPath(new URL('../../ir/fixtures/foodbank.ir.json', import.meta.url));
const foodbank = JSON.parse(readFileSync(fixturePath, 'utf-8')) as FormIR;

describe('EVENTS.md section 10 worked example', () => {
  it('walks the full food-bank scenario', () => {
    const session = createSession(foodbank);
    expect(session.start()).toEqual([]);

    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'msgbox', text: 'Please enter your name.' },
    ]);

    expect(session.dispatch({ type: 'change', id: 'txtName', value: 'Ana' })).toEqual([]);
    expect(session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: 'abc' })).toEqual([]);
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'msgbox', text: 'Household size must be a number.' },
    ]);

    expect(session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: '3' })).toEqual([]);
    expect(session.dispatch({ type: 'change', id: 'lstPickupDay', value: 'Wed' })).toEqual([]);
    expect(session.dispatch({ type: 'change', id: 'chkDelivery', value: true })).toEqual([]);
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'submit', data: { txtName: 'Ana', txtHouseholdSize: '3', lstPickupDay: 'Wed', chkDelivery: true } },
    ]);

    expect(session.dispatch({ type: 'change', id: 'lstPickupDay', value: 'Thu' })).toEqual([
      { type: 'error', message: 'lstPickupDay has no option "Thu"' },
    ]);
  });

  it("built-in checks alone enforce required/number/min/max when there's no VB code", () => {
    const noCode: FormIR = structuredClone(foodbank);
    delete noCode.code;
    const session = createSession(noCode);
    session.start();

    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })[0].type).toBe('msgbox'); // name required
    session.dispatch({ type: 'change', id: 'txtName', value: 'Ana' });
    session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: '25' });
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })[0].type).toBe('msgbox'); // over max 20
    session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: '5' });
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })[0].type).toBe('submit');
  });

  it('built-in checks match docs/CONTRACTS.md section 4.1 wording exactly, including maxLength', () => {
    const form: FormIR = {
      version: 1,
      form: { name: 'Notes', caption: 'Notes test' },
      controls: [
        { id: 'txtNotes', type: 'TextBox', label: 'Notes', tabIndex: 1, input: 'text', maxLength: 5 },
        { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 2 },
      ],
      layout: {},
    };
    const session = createSession(form);
    session.start();
    session.dispatch({ type: 'change', id: 'txtNotes', value: 'too long' });
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'msgbox', text: 'Notes must be at most 5 characters.' },
    ]);
  });
});

describe('EVENTS.md section 9 error cases', () => {
  it('never crashes; always returns an error effect', () => {
    const session = createSession(foodbank);
    session.start();

    expect(session.dispatch({ type: 'change', id: 'txtNme', value: 'x' })).toEqual([
      { type: 'error', message: 'Unknown control: txtNme' },
    ]);
    expect(session.dispatch({ type: 'change', id: 'cmdSubmit', value: 'x' })).toEqual([
      { type: 'error', message: 'Cannot change cmdSubmit' },
    ]);
    expect(session.dispatch({ type: 'change', id: 'chkDelivery', value: 'yes' })).toEqual([
      { type: 'error', message: 'chkDelivery expects true or false' },
    ]);
    // capitals don't matter for the control id
    expect(session.dispatch({ type: 'change', id: 'TXTNAME', value: 'Bo' })).toEqual([]);
  });

  it('dispatch before start() errors but leaves the session usable', () => {
    const session = createSession(foodbank);
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'error', message: 'session not started' },
    ]);
    session.start();
    expect(session.dispatch({ type: 'change', id: 'txtName', value: 'Ana' })).toEqual([]);
  });
});

describe('step budget', () => {
  it('stops an endless Do While loop instead of hanging', () => {
    const loopForm: FormIR = {
      version: 1,
      form: { name: 'Loop', caption: 'Endless loop test' },
      controls: [{ id: 'cmdGo', type: 'CommandButton', label: 'Go', tabIndex: 1 }],
      layout: {},
      code: {
        source: 'Private Sub cmdGo_Click()\n    Do While True\n    Loop\nEnd Sub\n',
        ast: {
          globals: [],
          handlers: [
            {
              control: 'cmdGo',
              event: 'Click',
              loc: { line: 1, col: 1 },
              body: [
                {
                  kind: 'DoWhile',
                  loc: { line: 2, col: 5 },
                  cond: { kind: 'Bool', value: true, loc: { line: 2, col: 14 } },
                  body: [],
                },
              ],
            },
          ],
        },
      },
    };
    const session = createSession(loopForm, { maxSteps: 1000 });
    session.start();
    expect(session.dispatch({ type: 'click', id: 'cmdGo' })).toEqual([
      { type: 'error', message: 'step budget exceeded' },
    ]);
  });
});

describe('VB interpreter features beyond the foodbank fixture', () => {
  function program(body: unknown) {
    return {
      globals: [],
      handlers: [{ control: 'cmdGo', event: 'Click' as const, loc: { line: 1, col: 1 }, body }],
    };
  }

  it('runs For loops and Assign, emitting a set effect per VB-side property write', () => {
    const form: FormIR = {
      version: 1,
      form: { name: 'Sum', caption: 'Sum test' },
      controls: [
        { id: 'lblTotal', type: 'Label', label: '', tabIndex: 1 },
        { id: 'cmdGo', type: 'CommandButton', label: 'Go', tabIndex: 2 },
      ],
      layout: {},
      code: {
        source: '',
        ast: program([
          { kind: 'Dim', name: 'total', varType: 'Integer', loc: { line: 1, col: 1 } },
          {
            kind: 'For',
            var: 'i',
            from: { kind: 'Num', value: 1, loc: { line: 1, col: 1 } },
            to: { kind: 'Num', value: 3, loc: { line: 1, col: 1 } },
            loc: { line: 1, col: 1 },
            body: [
              {
                kind: 'Assign',
                loc: { line: 1, col: 1 },
                target: { kind: 'Var', name: 'total', loc: { line: 1, col: 1 } },
                value: {
                  kind: 'Binary',
                  op: '+',
                  loc: { line: 1, col: 1 },
                  left: { kind: 'Var', name: 'total', loc: { line: 1, col: 1 } },
                  right: { kind: 'Var', name: 'i', loc: { line: 1, col: 1 } },
                },
              },
            ],
          },
          {
            kind: 'Assign',
            loc: { line: 1, col: 1 },
            target: { kind: 'Prop', control: 'lblTotal', prop: 'Caption', loc: { line: 1, col: 1 } },
            value: { kind: 'Var', name: 'total', loc: { line: 1, col: 1 } },
          },
        ]) as never,
      },
    };
    const session = createSession(form);
    session.start();
    expect(session.dispatch({ type: 'click', id: 'cmdGo' })).toEqual([
      { type: 'set', id: 'lblTotal', prop: 'Caption', value: 6 },
    ]);
  });

  it('division by zero becomes an error effect, not a crash', () => {
    const form: FormIR = {
      version: 1,
      form: { name: 'Div', caption: 'Div test' },
      controls: [{ id: 'cmdGo', type: 'CommandButton', label: 'Go', tabIndex: 1 }],
      layout: {},
      code: {
        source: '',
        ast: program([
          {
            kind: 'Assign',
            loc: { line: 7, col: 1 },
            target: { kind: 'Var', name: 'x', loc: { line: 7, col: 1 } },
            value: {
              kind: 'Binary',
              op: '/',
              loc: { line: 7, col: 1 },
              left: { kind: 'Num', value: 1, loc: { line: 7, col: 1 } },
              right: { kind: 'Num', value: 0, loc: { line: 7, col: 1 } },
            },
          },
        ]) as never,
      },
    };
    const session = createSession(form);
    session.start();
    expect(session.dispatch({ type: 'click', id: 'cmdGo' })).toEqual([
      { type: 'error', message: 'Division by zero (line 7)' },
    ]);
  });
});

describe('save() / restoreSession()', () => {
  it('round-trips control state and module-level globals', () => {
    const form: FormIR = {
      ...structuredClone(foodbank),
      code: {
        source: '',
        ast: {
          globals: [{ kind: 'Dim', name: 'visits', varType: 'Integer', loc: { line: 1, col: 1 } }],
          handlers: [
            {
              control: 'cmdSubmit',
              event: 'Click',
              loc: { line: 1, col: 1 },
              body: [
                {
                  kind: 'Assign',
                  loc: { line: 1, col: 1 },
                  target: { kind: 'Var', name: 'visits', loc: { line: 1, col: 1 } },
                  value: {
                    kind: 'Binary',
                    op: '+',
                    loc: { line: 1, col: 1 },
                    left: { kind: 'Var', name: 'visits', loc: { line: 1, col: 1 } },
                    right: { kind: 'Num', value: 1, loc: { line: 1, col: 1 } },
                  },
                },
              ],
            },
          ],
        } as never,
      },
    };

    const session = createSession(form);
    session.start();
    session.dispatch({ type: 'change', id: 'txtName', value: 'Ana' });
    session.dispatch({ type: 'click', id: 'cmdSubmit' }); // visits: 0 -> 1
    const saved = session.save();

    const resumed = restoreSession(form, saved);
    expect(resumed.state().txtName).toBe('Ana');
    resumed.dispatch({ type: 'click', id: 'cmdSubmit' }); // visits: 1 -> 2, proves the global persisted
    const again = restoreSession(form, resumed.save());
    expect(JSON.parse(again.save()).globals.visits).toBe(2);
  });
});
