// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import type { Control } from '@vbe/ir';
import { renderControl, renderMessage, renderWebForm } from './screens';

const noop = () => {};

const textBox: Control = {
  id: 'txtName',
  type: 'TextBox',
  label: 'Name',
  tabIndex: 0,
  input: 'text',
};

const listBox: Control = {
  id: 'lstPickupDay',
  type: 'ListBox',
  label: 'Pickup day',
  tabIndex: 1,
  items: ['Mon', 'Wed'],
};

describe('kiosk accessibility: per-question screen (renderControl)', () => {
  it('gives a TextBox a real <label for> wired to the <input id>', () => {
    const root = document.createElement('div');
    renderControl(root, {
      title: 'Food Bank', control: textBox, value: '', enabled: true,
      index: 0, total: 2, error: '',
      onChange: noop, onBack: noop, onNext: noop, onClick: noop,
    });

    const label = root.querySelector('label.question') as HTMLLabelElement;
    const input = root.querySelector('input.text-input') as HTMLInputElement;

    expect(label.htmlFor).toBe(input.id);
    expect(input.id).not.toBe('');
  });

  it('groups a ListBox under its question via aria-labelledby (no native input to label)', () => {
    const root = document.createElement('div');
    renderControl(root, {
      title: 'Food Bank', control: listBox, value: '', enabled: true,
      index: 1, total: 2, error: '',
      onChange: noop, onBack: noop, onNext: noop, onClick: noop,
    });

    const heading = root.querySelector('h2.question') as HTMLHeadingElement;
    const group = root.querySelector('.content') as HTMLDivElement;

    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.id).not.toBe('');
  });

  it('announces an error banner assertively', () => {
    const root = document.createElement('div');
    renderControl(root, {
      title: 'Food Bank', control: textBox, value: '', enabled: true,
      index: 0, total: 2, error: 'Name is required',
      onChange: noop, onBack: noop, onNext: noop, onClick: noop,
    });

    const banner = root.querySelector('.error-banner') as HTMLElement;
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.getAttribute('aria-live')).toBe('assertive');
  });
});

describe('kiosk accessibility: MsgBox dialog (renderMessage)', () => {
  it('is an assertive live region and moves focus to its OK button', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);

    renderMessage(root, 'Household size must be between 1 and 20', noop);

    const dialog = root.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog.getAttribute('aria-live')).toBe('assertive');
    expect(document.activeElement?.textContent).toBe('OK');

    root.remove();
  });
});

describe('web mode accessibility (renderWebForm)', () => {
  it('wires a TextBox field label to its input and keeps the message banner assertive', () => {
    const root = document.createElement('div');
    renderWebForm(root, {
      title: 'Food Bank',
      fields: [{ control: textBox, value: '', enabled: true }],
      submit: null,
      error: '',
      message: 'Welcome',
      onChange: vi.fn(),
      onSubmit: noop,
      onDismissMessage: noop,
    });

    const label = root.querySelector('label.web-field-label') as HTMLLabelElement;
    const input = root.querySelector('input.text-input') as HTMLInputElement;
    expect(label.htmlFor).toBe(input.id);

    const message = root.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(message.getAttribute('aria-live')).toBe('assertive');
  });
});
