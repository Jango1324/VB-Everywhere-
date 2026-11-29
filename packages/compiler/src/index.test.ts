import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Control } from '@vbe/ir';
import { describe, expect, it } from 'vitest';
import { compile } from './index';

function readFixture(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf-8');
}

describe('compile: empty source', () => {
  it('returns an empty AST for empty or comment-only source', () => {
    expect(compile('', [])).toEqual({ ok: true, ast: { globals: [], handlers: [] } });
    expect(compile("' just a comment\n", [])).toEqual({ ok: true, ast: { globals: [], handlers: [] } });
  });
});

describe('compile: golden fixture', () => {
  it('matches the hand-written AST in packages/ir/fixtures/foodbank.ir.json', () => {
    const source = readFixture('../../ir/fixtures/foodbank.vbf');
    const fixture = JSON.parse(readFixture('../../ir/fixtures/foodbank.ir.json'));

    expect(compile(source, fixture.controls)).toEqual({ ok: true, ast: fixture.code.ast });
  });
});

describe('compile: templates', () => {
  // packages/ir/fixtures/foodbank.vbf and templates/foodbank.vbf are byte-identical,
  // so reuse the frozen fixture's control list for it. clinic.vbf and school.vbf
  // each embed their control list as a `'`-commented JSON array right under the
  // title comment -- transcribed below rather than parsed out of the comment.
  const foodbankControls: Control[] = JSON.parse(readFixture('../../ir/fixtures/foodbank.ir.json')).controls;

  const clinicControls: Control[] = [
    { id: 'txtName', type: 'TextBox', label: 'Your name', tabIndex: 1, input: 'text', required: true, pii: true },
    {
      id: 'txtDOB',
      type: 'TextBox',
      label: 'Date of birth (YYYY-MM-DD)',
      tabIndex: 2,
      input: 'text',
      required: true,
      pii: true,
    },
    {
      id: 'lstReason',
      type: 'ListBox',
      label: 'Reason for visit',
      tabIndex: 3,
      items: ['Checkup', 'Sick visit', 'Prescription', 'Other'],
      required: false,
      pii: true,
    },
    { id: 'chkFirstVisit', type: 'CheckBox', label: 'First visit?', tabIndex: 4, required: false, pii: true },
    { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 5, required: false, pii: false },
  ];

  const schoolControls: Control[] = [
    { id: 'txtStudentName', type: 'TextBox', label: 'Student name', tabIndex: 1, input: 'text', required: false, pii: true },
    { id: 'txtParentName', type: 'TextBox', label: 'Parent name', tabIndex: 2, input: 'text', required: false, pii: true },
    {
      id: 'txtPhone',
      type: 'TextBox',
      label: 'Parent phone number',
      tabIndex: 3,
      input: 'phone',
      required: false,
      pii: true,
    },
    { id: 'txtAllergies', type: 'TextBox', label: 'Allergies', tabIndex: 4, input: 'text', required: false, pii: true },
    { id: 'chkPermission', type: 'CheckBox', label: 'I give permission', tabIndex: 5, required: true, pii: true },
    { id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 6, required: false, pii: false },
  ];

  it.each([
    ['foodbank.vbf', foodbankControls],
    ['clinic.vbf', clinicControls],
    ['school.vbf', schoolControls],
  ] as const)('compiles templates/%s with ok: true', (filename, controls) => {
    const source = readFixture(`../../../templates/${filename}`);
    const result = compile(source, controls);
    expect(result.ok).toBe(true);
  });
});

describe('compile: errors', () => {
  it('reports an unterminated string (lexer)', () => {
    const result = compile('Private Sub cmdGo_Click()\n    MsgBox "oops\nEnd Sub\n', []);
    expect(result).toEqual({ ok: false, errors: [{ message: 'Unterminated string', line: 2, col: 12, endCol: 17 }] });
  });

  it('reports an unexpected character (lexer)', () => {
    const result = compile('Private Sub cmdGo_Click()\n    x = @1\nEnd Sub\n', []);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: "Unexpected character '@'", line: 2, col: 9, endCol: 10 }],
    });
  });

  it('reports a missing Then (parser)', () => {
    const result = compile('Private Sub cmdGo_Click()\n    If x = 1\n    Submit\nEnd Sub\n', []);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: 'Expected Then after the If condition', line: 2, col: 13, endCol: 14 }],
    });
  });

  it('reports a call to an unrecognized function (parser)', () => {
    const result = compile('Private Sub cmdGo_Click()\n    x = Foo(1)\nEnd Sub\n', []);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: 'Foo is not a recognized function', line: 2, col: 9, endCol: 12 }],
    });
  });

  it('reports Select Case as not supported yet (parser)', () => {
    const result = compile('Private Sub cmdGo_Click()\n    Select Case x\nEnd Sub\n', []);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: 'Select Case is not supported yet', line: 2, col: 5, endCol: 11 }],
    });
  });

  it('reports arrays as not supported yet (parser)', () => {
    const result = compile('Dim x(10) As Integer\n', []);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: 'Arrays are not supported yet', line: 1, col: 1, endCol: 4 }],
    });
  });

  const controls: Control[] = [
    { id: 'txtName', type: 'TextBox', label: 'Name', tabIndex: 1 },
    { id: 'cmdGo', type: 'CommandButton', label: 'Go', tabIndex: 2 },
  ];

  it('reports an unknown control (checker)', () => {
    const result = compile('Private Sub txtNme_Click()\nEnd Sub\n', controls);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: 'Unknown control: txtNme', line: 1, col: 1, endCol: 2 }],
    });
  });

  it('reports an unknown property for the control type (checker)', () => {
    const result = compile('Private Sub cmdGo_Click()\n    txtName.Value = "x"\nEnd Sub\n', controls);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: "TextBox has no property 'Value'", line: 2, col: 5, endCol: 18 }],
    });
  });

  it('reports a variable used without Dim (checker)', () => {
    const result = compile('Private Sub cmdGo_Click()\n    x = 1\nEnd Sub\n', controls);
    expect(result).toEqual({
      ok: false,
      errors: [{ message: "Variable 'x' is not declared. Add: Dim x As ...", line: 2, col: 5, endCol: 6 }],
    });
  });

  it('reports all 3 errors from one source in a single compile call', () => {
    const result = compile(
      [
        'Private Sub cmdGo_Click()',
        '    txtNme.Text = "hi"',
        '    txtName.Value = "x"',
        '    y = 1',
        'End Sub',
        '',
      ].join('\n'),
      controls,
    );
    expect(result).toEqual({
      ok: false,
      errors: [
        { message: 'Unknown control: txtNme', line: 2, col: 5, endCol: 11 },
        { message: "TextBox has no property 'Value'", line: 3, col: 5, endCol: 18 },
        { message: "Variable 'y' is not declared. Add: Dim y As ...", line: 4, col: 5, endCol: 6 },
      ],
    });
  });
});
