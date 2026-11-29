# Fixture: foodbank

`foodbank.vbf` (VB source) and `foodbank.ir.json` (its `FormIR`, hand-built to
match) are a matched pair used by `@vbe/ir`'s tests, the mock runtime, and the
IDE's web preview until the real compiler and runtime exist (Gate 1, H8).

`foodbank.ir.json` is **hand-written**, not compiler output — if you change
one file, update the other, and re-run `npm test -w @vbe/ir`.

## Form

| Field | Value | Why |
|---|---|---|
| `form.name` | `"FoodBankSignup"` | internal name |
| `form.caption` | `"Food Bank Sign-Up"` | title bar / phone greeting |
| `form.description` | `"Sign up for a weekly food bank pickup."` | v1.1 optional field, included here to exercise it |

## Controls

| `id` | `type` | `label` | notes |
|---|---|---|---|
| `txtName` | `TextBox` | "Your name" | `input: 'text'`, `required: true`, **`pii: true`** — a person's name is personal data per `form.ts`: encrypted at rest, never logged, never sent to the AI draft endpoint |
| `txtHouseholdSize` | `TextBox` | "Household size" | `input: 'number'`, `required: true`, `min: 1`, `max: 20` (v1.1). Not `pii` — a headcount isn't personal data on its own |
| `lstPickupDay` | `ListBox` | "Preferred pickup day" | `items: ["Mon","Wed","Fri"]`, per the keypad menu on the phone line |
| `chkDelivery` | `CheckBox` | "Need home delivery?" | |
| `cmdSubmit` | `CommandButton` | "Submit" | triggers the `_Click` handler below |

`tabIndex` is 1–5 in the order above (phone/kiosk read order). `layout` is a
plain top-to-bottom stack (`x:20`, `y` increasing by ~56px) — the exact pixel
values aren't meaningful, just non-overlapping.

## Code

`code.source` is the literal contents of `foodbank.vbf`:

```vb
' Food bank sign-up

Private Sub cmdSubmit_Click()
    If Len(Trim(txtName.Text)) = 0 Then
        MsgBox "Please enter your name."
        Exit Sub
    End If

    If Not IsNumeric(txtHouseholdSize.Text) Then
        MsgBox "Household size must be a number."
        Exit Sub
    End If

    Submit
End Sub
```

Validation order matters and is deliberate: name is checked before household
size, so a blank name always produces the same `MsgBox` regardless of what
else is wrong — this is also the exact behaviour the mock runtime
(`src/mock/mock-runtime.ts`) hard-codes.

Note: since `txtHouseholdSize` now carries `min: 1, max: 20` (v1.1), the real
runtime's built-in submit validation (docs/CONTRACTS.md §4.1) enforces that
range automatically when `Submit` runs — even though this fixture's own VB
code only checks `IsNumeric`, not range. The mock runtime does **not**
implement this (it still only checks that `txtName` is non-empty); that's
intentional until Gate 1 — see the `// ponytail:` comment in
`src/mock/mock-runtime.ts`.

### AST (`code.ast`)

`code.ast` is a `Program` (see `ast.ts`) built by hand to match the source
above, node by node:

- One `Handler`: `{ control: 'cmdSubmit', event: 'Click' }`.
- Its `body` is three statements, in source order:
  1. `If Len(Trim(txtName.Text)) = 0 Then MsgBox ...: Exit Sub` — an `If` with
     one branch; `cond` is `Len(Trim(Prop(txtName.Text))) = 0`, a `Binary '='`
     whose `left` is nested `Fn` calls (`Len` wrapping `Trim` wrapping the
     `Prop` ref) and whose `right` is `Num 0`.
  2. The same pattern for household size, but `cond` is
     `Not IsNumeric(Prop(txtHouseholdSize.Text))` — a `Unary 'Not'` wrapping
     an `Fn 'IsNumeric'`.
  3. `Submit` — a bare `Call` with no args.

**`loc` convention used here** (not specified elsewhere, so documented once
so it stays consistent across fixtures): every node's `loc` points at its own
first token, 1-indexed `{line, col}`. For a `Binary`/`Unary` expression that
means the operator's node reuses the location of its leftmost operand/
operand, not the operator symbol itself — e.g. `Binary '='`'s `loc` equals
its `left` (`Len(...)`)'s `loc`, and `Unary 'Not'`'s `loc` is the `Not`
keyword's own position (since `Not` *is* its first token).

These positions were computed by hand (counting characters in `foodbank.vbf`),
**not** verified by running a real tokenizer — treat them as plausible, not
golden. If a tokenizer disagrees once the real compiler exists, trust the
tokenizer and fix this file.

## Validating a new fixture against the contract

Use `form.schema.json` (same directory's parent, `../src/form.schema.json`)
to structurally check any new `FormIR` JSON you hand-write, the same way
`src/form.schema.test.ts` checks this one:

```ts
import Ajv from 'ajv';
import schema from '@vbe/ir/src/form.schema.json';
const ok = new Ajv({ strict: true }).compile(schema)(yourFormIR);
```

It will catch shape mistakes (missing `loc`, wrong `kind`, extra properties)
but not semantic ones (e.g. a handler for a control that doesn't exist) —
that's the compiler's job once it exists.
