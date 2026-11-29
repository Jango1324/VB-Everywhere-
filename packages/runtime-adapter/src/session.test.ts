// Exercises the adapter against Nathaniel's real packages/runtime Engine.
// Mirrors docs/EVENTS.md sections 9 and 10, but a handler's existence always
// turns a click/change into the one 'VB rules not supported by this engine
// yet' error instead of running it (see session.ts for why).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FormIR } from '@vbe/ir';
import { describe, expect, it } from 'vitest';
import { createSession, restoreSession } from './session';

const fixturePath = fileURLToPath(new URL('../../ir/fixtures/foodbank.ir.json', import.meta.url));
const foodbank = JSON.parse(readFileSync(fixturePath, 'utf-8')) as FormIR;

describe('food bank without VB code: built-in checks run for real through his Engine', () => {
  it('walks the EVENTS.md section 10 scenario using only required/number/min/max', () => {
    const noCode: FormIR = structuredClone(foodbank);
    delete noCode.code;
    const session = createSession(noCode);
    expect(session.start()).toEqual([]);

    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })[0].type).toBe('msgbox'); // name required
    expect(session.dispatch({ type: 'change', id: 'txtName', value: 'Ana' })).toEqual([]);
    expect(session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: '25' })).toEqual([]);
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })[0].type).toBe('msgbox'); // over max 20
    expect(session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: '5' })).toEqual([]);
    expect(session.dispatch({ type: 'change', id: 'lstPickupDay', value: 'Wed' })).toEqual([]);
    expect(session.dispatch({ type: 'change', id: 'chkDelivery', value: true })).toEqual([]);
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'submit', data: { txtName: 'Ana', txtHouseholdSize: '5', lstPickupDay: 'Wed', chkDelivery: true } },
    ]);
  });

  it('a non-numeric number TextBox is never forwarded to his strict numberinput slot, but the submit check still catches it', () => {
    const noCode: FormIR = structuredClone(foodbank);
    delete noCode.code;
    const session = createSession(noCode);
    session.start();
    session.dispatch({ type: 'change', id: 'txtName', value: 'Ana' });

    // His engine would throw "Can't update number with non-number" for this --
    // the adapter must swallow that by never forwarding it, not by crashing.
    expect(session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: 'abc' })).toEqual([]);
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'msgbox', text: 'Household size must be a number' },
    ]);
  });
});

describe('VB scenarios: expected to fail (not supported by this engine)', () => {
  it('clicking cmdSubmit returns the VB-unsupported error instead of running cmdSubmit_Click', () => {
    const session = createSession(foodbank);
    session.start();
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'error', message: 'VB rules not supported by this engine yet' },
    ]);
  });

  it('Form_Load is skipped the same way', () => {
    const withLoad: FormIR = {
      ...structuredClone(foodbank),
      code: {
        source: '',
        ast: {
          globals: [],
          handlers: [{ control: 'Form', event: 'Load', loc: { line: 1, col: 1 }, body: [] }],
        } as never,
      },
    };
    const session = createSession(withLoad);
    expect(session.start()).toEqual([{ type: 'error', message: 'VB rules not supported by this engine yet' }]);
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

  it('a ListBox value outside its items is rejected (his engine does not check this itself)', () => {
    const session = createSession(foodbank);
    session.start();
    expect(session.dispatch({ type: 'change', id: 'lstPickupDay', value: 'Thu' })).toEqual([
      { type: 'error', message: 'lstPickupDay has no option "Thu"' },
    ]);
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

describe('CheckBox: no equivalent in his engine, tracked by the adapter alone', () => {
  const form: FormIR = {
    version: 1,
    form: { name: 'Consent', caption: 'Consent test' },
    controls: [
      { id: 'chkAgree', type: 'CheckBox', label: 'I agree', tabIndex: 1, required: true },
      { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 2 },
    ],
    layout: {},
  };

  it('required CheckBox blocks submit until checked', () => {
    const session = createSession(form);
    session.start();
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'msgbox', text: 'I agree is required' },
    ]);
    session.dispatch({ type: 'change', id: 'chkAgree', value: true });
    expect(session.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'submit', data: { chkAgree: true } },
    ]);
  });
});

describe('save() / restoreSession()', () => {
  it('round-trips state from the adapter, replaying the forwarded log into a fresh Engine', () => {
    const noCode: FormIR = structuredClone(foodbank);
    delete noCode.code;
    const session = createSession(noCode);
    session.start();
    session.dispatch({ type: 'change', id: 'txtName', value: 'Ana' });
    session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: '5' });
    const saved = session.save();

    const resumed = restoreSession(noCode, saved);
    expect(resumed.state()).toEqual({ txtName: 'Ana', txtHouseholdSize: '5', lstPickupDay: '', chkDelivery: false });
    expect(resumed.dispatch({ type: 'change', id: 'lstPickupDay', value: 'Wed' })).toEqual([]);
    expect(resumed.dispatch({ type: 'change', id: 'chkDelivery', value: true })).toEqual([]);
    expect(resumed.dispatch({ type: 'click', id: 'cmdSubmit' })).toEqual([
      { type: 'submit', data: { txtName: 'Ana', txtHouseholdSize: '5', lstPickupDay: 'Wed', chkDelivery: true } },
    ]);
  });
});
