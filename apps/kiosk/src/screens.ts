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
    screen.appendChild(banner);
  }

  screen.appendChild(
    element('h2', control.label, 'question'),
  );

  const content = element('div', '', 'content');

  switch (control.type) {
    case 'TextBox': {
      const input = element('input', '', 'text-input');

      input.type = control.input === 'phone'
        ? 'tel'
        : 'text';

      if (control.input === 'number') {
        input.setAttribute('inputmode', 'decimal');
      }

      input.value = String(value);
      input.disabled = !enabled;
      input.required = Boolean(control.required);

      input.setAttribute('aria-label', control.label);
      input.setAttribute('autocomplete', 'off');

      input.addEventListener('input', () => {
        options.onChange(input.value);
      });

      content.appendChild(input);
      break;
    }

    case 'ListBox': {
      for (const item of control.items ?? []) {
        const selected = value === item;

        const choice = button(
          item,
          () => options.onChange(item),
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
          () => options.onChange(answer),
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

    case 'CommandButton':
      content.appendChild(
        button(
          control.label,
          options.onClick,
          'primary',
          !enabled,
        ),
      );
      break;

    case 'Label':
      break;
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

  root.appendChild(banner);
}