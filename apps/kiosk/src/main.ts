import { createSession } from '@vbe/runtime-ref';

import type {
  FormIR,
  Control,
  Session,
  Effect,
  Value,
  UiEvent,
} from '@vbe/ir';

import fixture from '../../../packages/ir/fixtures/foodbank.ir.json';

import { getAppId, loadBundle } from './bundle';

import {
  renderControl,
  renderMessage,
  renderThankYou,
  renderError,
} from './screens';

const root = document.getElementById('app');

if (!root) {
  throw new Error('Kiosk root not found.');
}

const app: HTMLElement = root;

let ir: FormIR;
let appId: string | null = null;
let controls: Control[] = [];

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
let submitting = false;
let resetTimer: number | undefined;

function isInput(control: Control): boolean {
  return (
    control.type === 'TextBox' ||
    control.type === 'ListBox' ||
    control.type === 'CheckBox'
  );
}

function visibleControls(): Control[] {
  return controls.filter(
    (control) => states[control.id].visible,
  );
}

async function submit(
  data: Record<string, Value>,
): Promise<void> {
  if (submitting || submitted) return;

  if (!appId) {
    // ponytail: local fixture demo has no server appId.
    submitted = true;
    render();
    return;
  }

  submitting = true;
  error = '';
  render();

  try {
    const response = await fetch(
      `/api/apps/${encodeURIComponent(appId)}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          channel: 'kiosk',
          data,
        }),
      },
    );

    if (!response.ok) {
      error =
        `Submission rejected (${response.status}). ` +
        'Please check your answers.';
    } else {
      submitted = true;
    }
  } catch {
    error =
      'Unable to confirm submission. ' +
      'Check with staff before trying again.';
  } finally {
    submitting = false;
    render();
  }
}

function applyEffects(effects: Effect[]): void {
  for (const effect of effects) {
    switch (effect.type) {
      case 'set': {
        const control = controls.find(
          (item) =>
            item.id.toLowerCase() ===
            effect.id.toLowerCase(),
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
        void submit(effect.data);
        break;

      case 'error':
        error = effect.message;
        break;
    }
  }
}

function dispatch(event: UiEvent): boolean {
  if (submitted || submitting) return false;

  error = '';

  try {
    const effects = session.dispatch(event);

    applyEffects(effects);

    return !effects.some(
      (effect) =>
        effect.type === 'error' ||
        effect.type === 'msgbox' ||
        effect.type === 'submit',
    );
  } catch {
    error = 'Something went wrong. Please try again.';
    return false;
  }
}

function commitAnswer(control: Control): boolean {
  if (!isInput(control)) return true;

  const state = states[control.id];

  if (!state.enabled) return true;

  // EVENTS.md section 3:
  // TextBox and ListBox send strings.
  // CheckBox sends a boolean.
  const value =
    control.type === 'CheckBox'
      ? Boolean(state.value)
      : String(state.value);

  return dispatch({
    type: 'change',
    id: control.id,
    value,
  });
}

function render(): void {
  if (submitting) {
    app.textContent = '';

    const message = document.createElement('p');
    message.textContent = 'Submitting your answers...';
    message.setAttribute('role', 'status');

    app.appendChild(message);
    return;
  }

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
    title: appId
      ? ir.form.caption
      : `${ir.form.caption} (Demo)`,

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
      if (!state.enabled || submitting) return;
      if (!isInput(control)) return;

      // Store the draft locally. The engine receives
      // the change event when Next is pressed.
      state.value =
        control.type === 'CheckBox'
          ? Boolean(value)
          : String(value);

      error = '';

      // Preserve keyboard focus while typing.
      if (control.type !== 'TextBox') {
        render();
      }
    },

    onBack() {
      if (submitting) return;

      if (currentIndex > 0) {
        currentIndex -= 1;
        error = '';
        render();
      }
    },

    onNext() {
      if (submitting) return;

      // EVENTS.md section 8:
      // commit the answer before advancing.
      if (!commitAnswer(control)) {
        render();
        return;
      }

      if (submitting || submitted) {
        render();
        return;
      }

      // VB effects may have changed control visibility.
      const updated = visibleControls();

      const next = updated.findIndex(
        (item) => controls.indexOf(item) >
          controls.indexOf(control),
      );

      if (next !== -1) {
        currentIndex = next;
      }

      render();
    },

    onClick() {
      if (!state.enabled || submitting) return;
      if (control.type !== 'CommandButton') return;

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
  submitting = false;

  for (const control of controls) {
    states[control.id] = {
      value: control.type === 'CheckBox' ? false : '',
      caption: control.label,
      visible: true,
      enabled: true,
    };
  }

  try {
    // Use the same real VB engine as the IDE preview.
    session = createSession(ir);

    // Form_Load runs exactly once per kiosk visit.
    applyEffects(session.start());

    render();
  } catch {
    renderError(app, 'Unable to start the form.');
  }
}

async function initialize(): Promise<void> {
  app.textContent = 'Loading form...';

  try {
    appId = getAppId();

    if (appId) {
      ir = await loadBundle(appId);
    } else if (window.location.pathname === '/') {
      ir = fixture as FormIR;
    } else {
      throw new Error('Invalid kiosk URL.');
    }

    const sorted = ir.controls
      .slice()
      .sort((a, b) => a.tabIndex - b.tabIndex);

    const submitButton = sorted.find(
      (control) => control.type === 'CommandButton',
    );

    // Kiosk presents questions first, followed by the
    // first CommandButton, as required by EVENTS.md.
    controls = sorted.filter(
      (control) => control.type !== 'CommandButton',
    );

    if (submitButton) {
      controls.push(submitButton);
    }

    reset();
  } catch (cause) {
    renderError(
      app,
      cause instanceof Error
        ? cause.message
        : 'Unable to load the form.',
    );
  }
}

void initialize();