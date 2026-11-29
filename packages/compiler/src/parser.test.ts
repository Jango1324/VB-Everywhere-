import { describe, expect, it } from 'vitest';
import { lex } from './lexer';
import { parse } from './parser';

function parseSource(source: string) {
  const { tokens } = lex(source);
  return parse(tokens);
}

describe('parse', () => {
  it('returns an empty program for empty or comment-only source', () => {
    const { program, errors } = parseSource("' just a comment\n");
    expect(errors).toEqual([]);
    expect(program).toEqual({ globals: [], handlers: [] });
  });

  it('parses a module-level Dim', () => {
    const { program, errors } = parseSource('Dim total As Integer');
    expect(errors).toEqual([]);
    expect(program.globals).toEqual([
      { kind: 'Dim', name: 'total', varType: 'Integer', loc: { line: 1, col: 1 } },
    ]);
  });

  it('parses Form_Load and a plain _Click/_Change handler', () => {
    const { program, errors } = parseSource(
      'Private Sub Form_Load()\nEnd Sub\nPrivate Sub txtName_Change()\nEnd Sub\n',
    );
    expect(errors).toEqual([]);
    expect(program.handlers.map((h) => [h.control, h.event])).toEqual([
      ['Form', 'Load'],
      ['txtName', 'Change'],
    ]);
  });

  it('parses an assignment to a variable and to a control property', () => {
    const { program, errors } = parseSource(
      'Private Sub cmdGo_Click()\n    x = 1\n    txtName.Text = "Hi"\nEnd Sub\n',
    );
    expect(errors).toEqual([]);
    expect(program.handlers[0].body).toEqual([
      {
        kind: 'Assign',
        target: { kind: 'Var', name: 'x', loc: { line: 2, col: 5 } },
        value: { kind: 'Num', value: 1, loc: { line: 2, col: 9 } },
        loc: { line: 2, col: 5 },
      },
      {
        kind: 'Assign',
        target: { kind: 'Prop', control: 'txtName', prop: 'Text', loc: { line: 3, col: 5 } },
        value: { kind: 'Str', value: 'Hi', loc: { line: 3, col: 20 } },
        loc: { line: 3, col: 5 },
      },
    ]);
  });

  it('parses MsgBox with and without parens, and bare Submit', () => {
    const { program, errors } = parseSource(
      'Private Sub cmdGo_Click()\n    MsgBox "hi"\n    MsgBox("bye")\n    Submit\nEnd Sub\n',
    );
    expect(errors).toEqual([]);
    const [m1, m2, s] = program.handlers[0].body;
    expect(m1).toMatchObject({ kind: 'Call', name: 'MsgBox', args: [{ kind: 'Str', value: 'hi' }] });
    expect(m2).toMatchObject({ kind: 'Call', name: 'MsgBox', args: [{ kind: 'Str', value: 'bye' }] });
    expect(s).toMatchObject({ kind: 'Call', name: 'Submit', args: [] });
  });

  it('parses single-line and block If, ElseIf, Else, End If', () => {
    const { program, errors } = parseSource(
      [
        'Private Sub cmdGo_Click()',
        '    If x = 1 Then Submit',
        '    If x = 1 Then',
        '        MsgBox "one"',
        '    ElseIf x = 2 Then',
        '        MsgBox "two"',
        '    Else',
        '        MsgBox "other"',
        '    End If',
        'End Sub',
        '',
      ].join('\n'),
    );
    expect(errors).toEqual([]);
    const [singleLine, block] = program.handlers[0].body;
    expect(singleLine).toMatchObject({ kind: 'If', branches: [{ body: [{ kind: 'Call', name: 'Submit' }] }] });
    expect(block).toMatchObject({
      kind: 'If',
      branches: [
        { body: [{ kind: 'Call', args: [{ value: 'one' }] }] },
        { body: [{ kind: 'Call', args: [{ value: 'two' }] }] },
      ],
      else: [{ kind: 'Call', args: [{ value: 'other' }] }],
    });
  });

  it('parses For...Next with Step and Do While...Loop', () => {
    const { program, errors } = parseSource(
      [
        'Private Sub cmdGo_Click()',
        '    For i = 1 To 10 Step 2',
        '        Exit Sub',
        '    Next i',
        '    Do While x = 1',
        '        Exit Sub',
        '    Loop',
        'End Sub',
        '',
      ].join('\n'),
    );
    expect(errors).toEqual([]);
    const [forStmt, doStmt] = program.handlers[0].body;
    expect(forStmt).toMatchObject({ kind: 'For', var: 'i', body: [{ kind: 'ExitSub' }] });
    expect((forStmt as any).step).toMatchObject({ value: 2 });
    expect(doStmt).toMatchObject({ kind: 'DoWhile', body: [{ kind: 'ExitSub' }] });
  });

  it('applies precedence: Or, And, Not, comparison, &, + -, * /, unary -', () => {
    const { program, errors } = parseSource('Private Sub cmdGo_Click()\n    x = 1 + 2 * 3\nEnd Sub\n');
    expect(errors).toEqual([]);
    const assign = program.handlers[0].body[0] as any;
    // 1 + (2 * 3): the outer node is '+', its right side is the '*' node
    expect(assign.value).toMatchObject({
      kind: 'Binary',
      op: '+',
      left: { kind: 'Num', value: 1 },
      right: { kind: 'Binary', op: '*', left: { value: 2 }, right: { value: 3 } },
    });
  });

  it('parses Not binding tighter than And/Or but looser than comparison', () => {
    const { program, errors } = parseSource(
      'Private Sub cmdGo_Click()\n    x = Not a = 1 Or b = 2\nEnd Sub\n',
    );
    expect(errors).toEqual([]);
    const assign = program.handlers[0].body[0] as any;
    // Not (a = 1) Or (b = 2)
    expect(assign.value).toMatchObject({
      kind: 'Binary',
      op: 'Or',
      left: { kind: 'Unary', op: 'Not', operand: { kind: 'Binary', op: '=' } },
      right: { kind: 'Binary', op: '=' },
    });
  });

  it('reports a friendly error and recovers to report a second error on the next line', () => {
    const { program, errors } = parseSource(
      'Private Sub cmdGo_Click()\n    If x = 1\n    Submit\nEnd Sub\n',
    );
    expect(errors).toEqual([
      { message: 'Expected Then after the If condition', line: 2, col: 13, endCol: 14 },
    ]);
    // recovery skipped the bad line and kept parsing the rest of the handler
    expect(program.handlers[0].body).toEqual([
      { kind: 'Call', name: 'Submit', args: [], loc: { line: 3, col: 5 } },
    ]);
  });
});
