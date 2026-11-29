import type { Control, Value } from '@vbe/ir';

interface ScreenOptions {
  title: string;
  control: Control;
  value: Value;
  enabled: boolean;
  index: number;
  total: number;
  error: string;
  onChange: (value: Value) => void;
  onBack: () => void;
  onNext: () => void;
  onClick: () => void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function button(
  text: string,
  action: () => void,
  className = '',
  disabled = false,
): HTMLButtonElement {
  const node = element('button', text, className);
  node.type = 'button';
  node.disabled = disabled;
  node.addEventListener('click', action);
  return node;
}

// DOM ids for a control's input element and its question/label text, shared
// between the kiosk one-question screen and the web one-page form so a real
// <label for> (TextBox) or an aria-labelledby group (ListBox/CheckBox) always
// points at the right element.
function inputDomId(control: Control): string {
  return `field-${control.id}`;
}

function questionDomId(control: Control): string {
  return `question-${control.id}`;
}

// Shared by the kiosk one-question screen and the web one-page form so a
// TextBox/ListBox/CheckBox renders and behaves identically in both modes
// (CLAUDE.md section 1: one engine, one validation, every channel).
function renderInputContent(
  control: Control,
  value: Value,
  enabled: boolean,
  onChange: (value: Value) => void,
): HTMLDivElement {
  const content = element('div', '', 'content');

  // ListBox/CheckBox have no single native input to attach a <label for> to
  // -- group the buttons and point the group's accessible name at the
  // question text instead (the correct pattern for a button-group control).
  if (control.type === 'ListBox' || control.type === 'CheckBox') {
    content.setAttribute('role', 'group');
    content.setAttribute('aria-labelledby', questionDomId(control));
  }

  switch (control.type) {
    case 'TextBox': {
      const input = element('input', '', 'text-input');

      input.id = inputDomId(control);
      input.type = control.input === 'phone'
        ? 'tel'
        : 'text';

      if (control.input === 'number') {
        input.setAttribute('inputmode', 'decimal');
      }

      input.value = String(value);
      input.disabled = !enabled;
      input.required = Boolean(control.required);

      input.setAttribute('autocomplete', 'off');

      input.addEventListener('input', () => {
        onChange(input.value);
      });

      content.appendChild(input);
      break;
    }

    case 'ListBox': {
      for (const item of control.items ?? []) {
        const selected = value === item;

        const choice = button(
          item,
          () => onChange(item),
          selected ? 'choice selected' : 'choice',
          !enabled,
        );

        choice.setAttribute(
          'aria-pressed',
          String(selected),
        );

        content.appendChild(choice);
      }
      break;
    }

    case 'CheckBox': {
      for (const answer of [true, false]) {
        const selected = value === answer;

        const choice = button(
          answer ? 'Yes' : 'No',
          () => onChange(answer),
          selected ? 'choice selected' : 'choice',
          !enabled,
        );

        choice.setAttribute(
          'aria-pressed',
          String(selected),
        );

        content.appendChild(choice);
      }
      break;
    }
  }

  return content;
}

export function renderControl(
  root: HTMLElement,
  options: ScreenOptions,
): void {
  root.textContent = '';

  const {
    control,
    value,
    enabled,
    index,
    total,
  } = options;

  const screen = element('section', '', 'screen');

  screen.appendChild(
    element('h1', options.title, 'form-title'),
  );

  screen.appendChild(
    element(
      'p',
      `Step ${index + 1} of ${total}`,
      'progress',
    ),
  );

  if (options.error) {
    const banner = element(
      'p',
      options.error,
      'error-banner',
    );
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'assertive');
    screen.appendChild(banner);
  }

  // TextBox gets a real <label for>; other control types have no single
  // native input to attach one to, so they keep a plain heading (the
  // ListBox/CheckBox button group above points its aria-labelledby here instead).
  const question = control.type === 'TextBox'
    ? element('label', control.label, 'question')
    : element('h2', control.label, 'question');
  question.id = questionDomId(control);
  if (control.type === 'TextBox') {
    (question as HTMLLabelElement).htmlFor = inputDomId(control);
  }
  screen.appendChild(question);

  const content =
    control.type === 'CommandButton' || control.type === 'Label'
      ? element('div', '', 'content')
      : renderInputContent(control, value, enabled, options.onChange);

  if (control.type === 'CommandButton') {
    content.appendChild(
      button(
        control.label,
        options.onClick,
        'primary',
        !enabled,
      ),
    );
  }

  screen.appendChild(content);

  const navigation = element('nav', '', 'navigation');

  navigation.appendChild(
    button(
      'Back',
      options.onBack,
      'secondary',
      index === 0,
    ),
  );

  navigation.appendChild(
    button(
      'Next',
      options.onNext,
      'primary',
      index === total - 1,
    ),
  );

  screen.appendChild(navigation);
  root.appendChild(screen);
}

export function renderMessage(
  root: HTMLElement,
  message: string,
  onOK: () => void,
): void {
  root.textContent = '';

  const screen = element('section', '', 'screen message');

  screen.setAttribute('role', 'alertdialog');
  screen.setAttribute('aria-label', 'Form message');
  screen.setAttribute('aria-live', 'assertive');

  screen.appendChild(
    element('h1', message, 'question'),
  );

  const ok = button('OK', onOK, 'primary');

  screen.appendChild(ok);
  root.appendChild(screen);
  ok.focus();
}

export function renderThankYou(root: HTMLElement): void {
  root.textContent = '';

  const screen = element('section', '', 'screen success');
  screen.setAttribute('role', 'status');

  screen.appendChild(element('h1', 'Thank you!'));

  screen.appendChild(
    element('p', 'Your form has been submitted.'),
  );

  screen.appendChild(
    element('p', 'Restarting in 10 seconds...'),
  );

  root.appendChild(screen);
}

export function renderError(
  root: HTMLElement,
  message: string,
): void {
  root.textContent = '';

  const banner = element('p', message, 'error-banner');
  banner.setAttribute('role', 'alert');
  banner.setAttribute('aria-live', 'assertive');

  root.appendChild(banner);
}

interface WebField {
  control: Control;
  value: Value;
  enabled: boolean;
}

interface WebFormOptions {
  title: string;
  fields: WebField[];
  submit: { control: Control; enabled: boolean } | null;
  error: string;
  message: string | null;
  onChange: (control: Control, value: Value) => void;
  onSubmit: () => void;
  onDismissMessage: () => void;
}

// Web mode (/a/:appId): every field on one normal-size scrolling page with a
// single Submit button, instead of the kiosk's one-question-per-screen wizard.
export function renderWebForm(
  root: HTMLElement,
  options: WebFormOptions,
): void {
  root.textContent = '';

  const page = element('section', '', 'screen web-page');

  page.appendChild(
    element('h1', options.title, 'form-title'),
  );

  if (options.message) {
    const banner = element('div', '', 'web-message');
    banner.setAttribute('role', 'alertdialog');
    banner.setAttribute('aria-label', 'Form message');
    banner.setAttribute('aria-live', 'assertive');

    banner.appendChild(element('p', options.message));
    banner.appendChild(
      button('OK', options.onDismissMessage, 'secondary'),
    );

    page.appendChild(banner);
  }

  if (options.error) {
    const banner = element(
      'p',
      options.error,
      'error-banner',
    );
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'assertive');
    page.appendChild(banner);
  }

  for (const field of options.fields) {
    const { control, value, enabled } = field;
    const row = element('div', '', 'web-field');

    if (control.type === 'Label') {
      row.appendChild(
        element('p', control.label, 'web-label'),
      );
    } else {
      const fieldLabel = element('label', control.label, 'web-field-label');
      fieldLabel.id = questionDomId(control);
      if (control.type === 'TextBox') {
        fieldLabel.htmlFor = inputDomId(control);
      }
      row.appendChild(fieldLabel);
      row.appendChild(
        renderInputContent(control, value, enabled, (next) =>
          options.onChange(control, next),
        ),
      );
    }

    page.appendChild(row);
  }

  if (options.submit) {
    page.appendChild(
      button(
        options.submit.control.label,
        options.onSubmit,
        'primary web-submit',
        !options.submit.enabled,
      ),
    );
  }

  root.appendChild(page);
}

export function renderWebThankYou(root: HTMLElement): void {
  root.textContent = '';

  const screen = element('section', '', 'screen web-page web-thankyou');
  screen.setAttribute('role', 'status');

  screen.appendChild(element('h1', "Thanks, you're signed up"));

  root.appendChild(screen);
}