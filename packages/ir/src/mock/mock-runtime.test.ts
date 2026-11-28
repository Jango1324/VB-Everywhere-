import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { FormIR } from '../form';
import { createSession, restoreSession } from './mock-runtime';

const fixturePath = fileURLToPath(new URL('../../fixtures/foodbank.ir.json', import.meta.url));
const foodbank = JSON.parse(readFileSync(fixturePath, 'utf-8')) as unknown as FormIR;

describe('mock runtime (foodbank fixture)', () => {
  it('start() returns no effects', () => {
    const session = createSession(foodbank);
    expect(session.start()).toEqual([]);
  });

  it('change updates state and returns no effects', () => {
    const session = createSession(foodbank);
    const effects = session.dispatch({ type: 'change', id: 'txtName', value: 'Ada' });
    expect(effects).toEqual([]);
    expect(session.state().txtName).toBe('Ada');
  });

  it('submits with state() when name is set', () => {
    const session = createSession(foodbank);
    session.dispatch({ type: 'change', id: 'txtName', value: 'Ada' });
    session.dispatch({ type: 'change', id: 'txtHouseholdSize', value: '3' });

    const effects = session.dispatch({ type: 'click', id: 'cmdSubmit' });

    expect(effects).toEqual([{ type: 'submit', data: session.state() }]);
  });

  it('shows a msgbox when name is empty', () => {
    const session = createSession(foodbank);
    const effects = session.dispatch({ type: 'click', id: 'cmdSubmit' });

    expect(effects).toEqual([{ type: 'msgbox', text: 'Please enter your name.' }]);
  });

  it('save() / restoreSession() round-trip state', () => {
    const session = createSession(foodbank);
    session.dispatch({ type: 'change', id: 'txtName', value: 'Grace' });

    const restored = restoreSession(foodbank, session.save());

    expect(restored.state()).toEqual(session.state());
  });
});
