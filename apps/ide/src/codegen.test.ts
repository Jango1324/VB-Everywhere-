import { describe, expect, it } from 'vitest';
import { appendStub, compileErrorMessage, defaultEventFor, findHandlerLine, proceduresFor } from './codegen';

describe('defaultEventFor', () => {
  it.each([
    ['CommandButton', 'Click'],
    ['TextBox', 'Change'],
    ['CheckBox', 'Click'],
    ['ListBox', 'Click'],
    ['Label', 'Click'],
  ] as const)('defaults %s to %s', (type, event) => {
    expect(defaultEventFor(type)).toBe(event);
  });
});

describe('proceduresFor', () => {
  it('offers Click and Change for TextBox/ListBox/CheckBox', () => {
    expect(proceduresFor('TextBox')).toEqual(['Click', 'Change']);
    expect(proceduresFor('ListBox')).toEqual(['Click', 'Change']);
    expect(proceduresFor('CheckBox')).toEqual(['Click', 'Change']);
  });

  it('offers only Click for CommandButton and Label', () => {
    expect(proceduresFor('CommandButton')).toEqual(['Click']);
    expect(proceduresFor('Label')).toEqual(['Click']);
  });
});

describe('findHandlerLine', () => {
  it('finds an existing handler, case-insensitively', () => {
    const source = "' comment\nPrivate Sub CMDSUBMIT_Click()\n    Submit\nEnd Sub\n";
    expect(findHandlerLine(source, 'cmdSubmit', 'Click')).toBe(1);
  });

  it('returns null when the handler is missing', () => {
    expect(findHandlerLine('Private Sub cmdOther_Click()\nEnd Sub\n', 'cmdSubmit', 'Click')).toBeNull();
  });
});

describe('appendStub', () => {
  it('creates a stub per control type in an otherwise empty module', () => {
    for (const [object, event] of [
      ['cmdSubmit', 'Click'],
      ['txtName', 'Change'],
      ['chkDelivery', 'Click'],
      ['lstPickupDay', 'Click'],
    ] as const) {
      const { source, cursorLine } = appendStub('', object, event);
      expect(source).toBe(`Private Sub ${object}_${event}()\n    \nEnd Sub\n`);
      expect(source.split('\n')[cursorLine]).toBe('    ');
    }
  });

  it('separates a new stub from existing code with a blank line', () => {
    const existing = 'Private Sub cmdOther_Click()\nEnd Sub\n';
    const { source, cursorLine } = appendStub(existing, 'cmdSubmit', 'Click');

    expect(source).toBe('Private Sub cmdOther_Click()\nEnd Sub\n\nPrivate Sub cmdSubmit_Click()\n    \nEnd Sub\n');
    expect(source.split('\n')[cursorLine]).toBe('    ');
    expect(findHandlerLine(source, 'cmdSubmit', 'Click')).not.toBeNull();
  });
});

describe('compileErrorMessage', () => {
  it('returns null when there are no errors', () => {
    expect(compileErrorMessage([])).toBeNull();
  });

  it('formats the first error as a VB6-style MsgBox line', () => {
    expect(
      compileErrorMessage([
        { message: 'Expected Then after the If condition', line: 3, col: 5, endCol: 7 },
        { message: 'Unknown control: foo', line: 9, col: 1, endCol: 4 },
      ]),
    ).toBe('Compile error in line 3: Expected Then after the If condition');
  });
});
