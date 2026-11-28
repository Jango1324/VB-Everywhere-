import { mock } from '@vbe/ir';

import type {
  FormIR,
  Control,
  Session,
  Effect,
  Value,
  UiEvent,
} from '@vbe/ir';

import fixture from '../../../packages/ir/fixtures/foodbank.ir.json';

import {
  renderControl,
  renderMessage,
  renderThankYou,
  renderError,
} from './screens';

// ponytail: local fixture instead of remote bundle
// -> upgrade: fetch and verify signed server bundles.
const ir = fixture as FormIR;

const root = document.getElementById('app');

if (!root) {
  throw new Error('Kiosk root not found.');
}

const app: HTMLElement = root;

const controls = ir.controls
  .slice()
  .sort((a, b) => a.tabIndex - b.tabIndex);

interface ControlState {
  value: Value;
  caption: string;
  visible: boolean;
  enabled: boolean;
}

let session: Session;
let states: Record<string, ControlState> = {};
let currentIndex = 0;
let messages: string[] = [];
let error = '';
let submitted = false;
let resetTimer: number | undefined;

function visibleControls(): Control[] {
  return controls.filter(
    (control) => states[control.id].visible,
  );
}

function applyEffects(effects: Effect[]): void {
  for (const effect of effects) {
    switch (effect.type) {
      case 'set': {
        const control = controls.find(
          (item) =>
            item.id.toLowerCase() === effect.id.toLowerCase(),
        );

        if (!control) break;

        const state = states[control.id];

        switch (effect.prop.toLowerCase()) {
          case 'text':
          case 'value':
            state.value = effect.value;
            break;

          case 'caption':
            state.caption = String(effect.value);
            break;

          case 'listindex':
            state.value =
              control.items?.[Number(effect.value)] ?? '';
            break;

          case 'visible':
            state.visible = Boolean(effect.value);
            break;

          case 'enabled':
            state.enabled = Boolean(effect.value);
            break;
        }

        break;
      }

      case 'msgbox':
        messages.push(effect.text);
        break;

      case 'submit':
        // ponytail: acknowledge local submission only
        // -> upgrade: send to the server and await success.
        submitted = true;
        break;

      case 'error':
        error = effect.message;
        break;
    }
  }
}

function dispatch(event: UiEvent): boolean {
  if (submitted) return false;

  const hadError = error !== '';
  error = '';

  try {
    const effects = session.dispatch(event);

    if (event.type === 'change') {
      states[event.id].value = event.value;
    }

    applyEffects(effects);

    return effects.length > 0 || hadError;
  } catch {
    error = 'Something went wrong. Please try again.';
    return true;
  }
}

function render(): void {
  if (messages.length > 0) {
    renderMessage(app, messages[0], () => {
      messages.shift();
      render();
    });

    return;
  }

  if (submitted) {
    renderThankYou(app);

    if (resetTimer === undefined) {
      resetTimer = window.setTimeout(reset, 10000);
    }

    return;
  }

  const available = visibleControls();

  if (available.length === 0) {
    renderError(app, 'This form has no visible controls.');
    return;
  }

  currentIndex = Math.max(
    0,
    Math.min(currentIndex, available.length - 1),
  );

  const control = available[currentIndex];
  const state = states[control.id];

  renderControl(app, {
    title: ir.form.caption,
    control: {
      ...control,
      label: state.caption,
    },
    value: state.value,
    enabled: state.enabled,
    index: currentIndex,
    total: available.length,
    error,

    onChange(value) {
      if (!state.enabled) return;

      const changed = dispatch({
        type: 'change',
        id: control.id,
        value,
      });

      // Avoid replacing the input on every keystroke.
      if (control.type !== 'TextBox' || changed) {
        render();
      }
    },

    onBack() {
      if (currentIndex > 0) {
        currentIndex -= 1;
        error = '';
        render();
      }
    },

    onNext() {
      if (currentIndex < available.length - 1) {
        currentIndex += 1;
        error = '';
        render();
      }
    },

    onClick() {
      if (!state.enabled) return;

      dispatch({
        type: 'click',
        id: control.id,
      });

      render();
    },
  });
}

function reset(): void {
  if (resetTimer !== undefined) {
    window.clearTimeout(resetTimer);
    resetTimer = undefined;
  }

  currentIndex = 0;
  states = {};
  messages = [];
  error = '';
  submitted = false;

  for (const control of controls) {
    states[control.id] = {
      value: control.type === 'CheckBox' ? false : '',
      caption: control.label,
      visible: true,
      enabled: true,
    };
  }

  try {
    session = mock.createSession(ir);
    applyEffects(session.start());
    render();
  } catch {
    renderError(app, 'Unable to start the form.');
  }
}

reset();