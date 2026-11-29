import type { Control } from '@vbe/ir';
import { describe, expect, it } from 'vitest';
import { check } from './checker';
import { lex } from './lexer';
import { parse } from './parser';

const controls: Control[] = [
  { id: 'txtName', type: 'TextBox', label: 'Name', tabIndex: 1 },
  { id: 'lstDay', type: 'ListBox', label: 'Day', tabIndex: 2, items: ['Mon'] },
  { id: 'chkYes', type: 'CheckBox', label: 'Yes', tabIndex: 3 },
  { id: 'cmdGo', type: 'CommandButton', label: 'Go', tabIndex: 4 },
];

function checkSource(source: string) {
  const { tokens } = lex(source);
  const { program, errors: parseErrors } = parse(tokens);
  expect(parseErrors).toEqual([]);
  return check(program, controls);
}

describe('check', () => {
  it('passes clean code with no errors', () => {
    expect(
      checkSource('Private Sub cmdGo_Click()\n    txtName.Text = "hi"\n    Submit\nEnd Sub\n'),
    ).toEqual([]);
  });

  it('flags an unknown control referenced as a handler target', () => {
    const errors = checkSource('Private Sub txtNme_Click()\nEnd Sub\n');
    expect(errors).toEqual([{ message: 'Unknown control: txtNme', line: 1, col: 1, endCol: 2 }]);
  });

  it('flags an unknown control in a property reference', () => {
    const errors = checkSource('Private Sub cmdGo_Click()\n    txtNme.Text = "x"\nEnd Sub\n');
    expect(errors).toEqual([{ message: 'Unknown control: txtNme', line: 2, col: 5, endCol: 11 }]);
  });

  it('flags an unknown property for the control type', () => {
    const errors = checkSource('Private Sub cmdGo_Click()\n    txtName.Value = "x"\nEnd Sub\n');
    expect(errors).toEqual([
      { message: "TextBox has no property 'Value'", line: 2, col: 5, endCol: 18 },
    ]);
  });

  it('flags a variable used without Dim', () => {
    const errors = checkSource('Private Sub cmdGo_Click()\n    x = 1\nEnd Sub\n');
    expect(errors).toEqual([
      { message: "Variable 'x' is not declared. Add: Dim x As ...", line: 2, col: 5, endCol: 6 },
    ]);
  });

  it('accepts a variable declared with a module-level Dim', () => {
    expect(checkSource('Dim total As Integer\nPrivate Sub cmdGo_Click()\n    total = 1\nEnd Sub\n')).toEqual(
      [],
    );
  });

  it('flags a Change handler on a control type that has no Change event', () => {
    const errors = checkSource('Private Sub cmdGo_Change()\nEnd Sub\n');
    expect(errors).toEqual([
      { message: 'CommandButton does not have a Change event', line: 1, col: 1, endCol: 2 },
    ]);
  });

  it('allows a Click handler on any control type', () => {
    expect(checkSource('Private Sub lstDay_Click()\nEnd Sub\n')).toEqual([]);
  });

  it('flags duplicate handlers for the same control and event', () => {
    const errors = checkSource(
      'Private Sub cmdGo_Click()\nEnd Sub\nPrivate Sub cmdGo_Click()\nEnd Sub\n',
    );
    expect(errors).toEqual([
      { message: 'Duplicate handler for cmdGo_Click', line: 3, col: 1, endCol: 2 },
    ]);
  });

  it('allows Form_Load without requiring a matching control', () => {
    expect(checkSource('Private Sub Form_Load()\nEnd Sub\n')).toEqual([]);
  });
});
