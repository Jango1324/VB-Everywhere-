import { describe, it, expect } from 'vitest';
import { mock } from '@vbe/ir';
import type { FormIR } from '@vbe/ir';

import fixture from '../../../packages/ir/fixtures/foodbank.ir.json';

const ir = fixture as FormIR;

describe('Kiosk runtime integration', () => {
  it('loads all five food-bank controls', () => {
    expect(ir.controls).toHaveLength(5);
  });

  it('orders controls by tabIndex', () => {
    const controls = ir.controls
      .slice()
      .sort((a, b) => a.tabIndex - b.tabIndex);

    expect(controls.map((control) => control.id)).toEqual([
      'txtName',
      'txtHouseholdSize',
      'lstPickupDay',
      'chkDelivery',
      'cmdSubmit',
    ]);
  });

  it('rejects an empty name', () => {
    const session = mock.createSession(ir);
    session.start();

    const effects = session.dispatch({
      type: 'click',
      id: 'cmdSubmit',
    });

    expect(effects).toEqual([
      {
        type: 'msgbox',
        text: 'Please enter your name.',
      },
    ]);
  });

  it('rejects a whitespace-only name', () => {
    const session = mock.createSession(ir);
    session.start();

    session.dispatch({
      type: 'change',
      id: 'txtName',
      value: '   ',
    });

    const effects = session.dispatch({
      type: 'click',
      id: 'cmdSubmit',
    });

    expect(effects[0]?.type).toBe('msgbox');
  });

  it('submits completed form values', () => {
    const session = mock.createSession(ir);
    session.start();

    const answers = {
      txtName: 'Test User',
      txtHouseholdSize: '4',
      lstPickupDay: 'Wed',
      chkDelivery: true,
    };

    for (const [id, value] of Object.entries(answers)) {
      session.dispatch({
        type: 'change',
        id,
        value,
      });
    }

    const effects = session.dispatch({
      type: 'click',
      id: 'cmdSubmit',
    });

    expect(effects).toEqual([
      {
        type: 'submit',
        data: answers,
      },
    ]);
  });

  it('retains previously entered answers', () => {
    const session = mock.createSession(ir);
    session.start();

    session.dispatch({
      type: 'change',
      id: 'txtName',
      value: 'Test User',
    });

    session.dispatch({
      type: 'change',
      id: 'lstPickupDay',
      value: 'Fri',
    });

    expect(session.state().txtName).toBe('Test User');
    expect(session.state().lstPickupDay).toBe('Fri');
  });

  it('clears answers when a new session is created', () => {
    const previous = mock.createSession(ir);

    previous.dispatch({
      type: 'change',
      id: 'txtName',
      value: 'Test User',
    });

    const next = mock.createSession(ir);
    next.start();

    expect(next.state()).toEqual({
      txtName: '',
      txtHouseholdSize: '',
      lstPickupDay: '',
      chkDelivery: false,
    });
  });
});