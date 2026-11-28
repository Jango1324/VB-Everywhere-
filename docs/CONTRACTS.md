# VB Everywhere — Contracts (human-readable)

Source of truth is `CLAUDE.md` section 6 and the actual types in `packages/ir/src/*`. This doc exists so teammates using ChatGPT/Codex (no CLAUDE.md context) can work without reading TypeScript. **Frozen — changes only with the lead's sign-off, and must be backward-compatible or announced.**

## 1. Form IR (`packages/ir/src/form.ts`)

A `FormIR` is one form: its controls, their on-screen layout, and the VB code behind it.

- **Control types:** `Label`, `TextBox`, `ListBox`, `CheckBox`, `CommandButton`.
- Every control has: `id` (the VB name, e.g. `txtName`, unique, case-insensitive), `type`, `label` (caption — also what's spoken on the phone line), `tabIndex` (order on phone/kiosk).
- `TextBox` also has `input: 'text' | 'number' | 'phone'`.
- Any control can have `required: boolean`, and `ListBox` has `items: string[]`.
- `pii: true` marks personal data — encrypted at rest, never logged, never sent to the AI draft endpoint.
- VB-readable/writable control properties: `Text` (TextBox), `Caption` (Label, CommandButton), `Value` (CheckBox), `ListIndex`/`Text` (ListBox), `Visible`, `Enabled` (all).
- `layout` gives each control's `x, y, w, h` — used by the IDE and web renderer only (not phone/kiosk).
- `code.source` is the raw VB text; `code.ast` is its parsed, checked AST (below).

See `packages/ir/src/form.ts` for the exact TypeScript and `packages/ir/src/form.schema.json` for the JSON Schema (validate IR JSON against this if you're not using TypeScript).

## 2. AST (`packages/ir/src/ast.ts`)

Shared with Teammate 5's hand-written interpreter — **do not change without his OK.**

- Every AST node carries `loc: { line, col }` (1-based) for error underlining.
- A `Program` is `{ globals: Dim[], handlers: Handler[] }`.
- A `Handler` is one event sub: `{ control, event: 'Click' | 'Change' | 'Load', body: Stmt[] }`. `Form_Load` is written as control `"Form"`.
- `Stmt` kinds: `Dim`, `Assign`, `If` (with `branches` + optional `else`), `For`, `DoWhile`, `Call` (`MsgBox` or `Submit`), `ExitSub`.
- `Expr` kinds: `Num`, `Str`, `Bool`, `Ref` (`Var` or `Prop` — e.g. `txtName.Text`), `Binary`, `Unary`, `Fn` (`Len`, `Val`, `Trim`, `UCase`, `IsNumeric`).

See `packages/ir/fixtures/foodbank.vbf` + `foodbank.ir.json` for a worked example (VB source next to its exact AST).

## 3. VB subset v1 (what the compiler accepts)

- Case-insensitive keywords/identifiers (stored as declared).
- Comments: `'` to end of line, or `Rem`. Strings: `"..."`, with `""` as an escaped quote.
- `Dim x As Integer`, assignment `x = 1`, `txtName.Text = "Hi"`.
- `If ... Then ... ElseIf ... Then ... Else ... End If` (and single-line `If c Then stmt`).
- `For i = 1 To 10 [Step n] ... Next [i]`, `Do While cond ... Loop`, `Exit Sub`.
- Event subs: `Private Sub <control>_Click()`, `_Change()`, `Form_Load()`.
- Calls: `MsgBox "text"` / `MsgBox("text")`, `Submit`.
- `=` is equality inside expressions, assignment at the start of a statement.
- **Not supported yet** (clear error, never a crash): `Select Case`, `Function`, arrays, `GoTo`, `On Error`, `With`, classes.
- Errors are `{ message, line, col, endCol }`, worded plainly (e.g. "Expected Then after the If condition"); collect as many as possible per compile.
- The checker rejects: unknown control/property, unknown variable, a handler for an event its control type doesn't have, `Submit` outside a handler.

## 4. Runtime API (`packages/ir/src/runtime-api.ts`)

Implemented for real by Teammate 5 in `@vbe/runtime` (hand-written, don't touch). Mocked in `@vbe/ir`'s `mock/` until Gate 1 (H8).

```
createSession(ir: FormIR, opts?: { maxSteps?: number }): Session
restoreSession(ir: FormIR, saved: string): Session

Session.start()               -> Effect[]   // runs Form_Load
Session.dispatch(event)       -> Effect[]   // event = {type:'click', id} | {type:'change', id, value}
Session.state()               -> Record<string, Value>
Session.save()                -> string      // serialised state, for phone calls between webhooks

Effect = {type:'set', id, prop, value} | {type:'msgbox', text} | {type:'submit', data} | {type:'error', message}
Value  = string | number | boolean
```

UI code treats `Effect`s as the *only* output of the runtime — never reach into runtime internals.

## 5. Server API (owned by Teammate 1, `apps/server`)

| Method | Path | Does |
|---|---|---|
| POST | `/api/apps` | `FormIR` in → signs + stores → `{ appId, kioskUrl, phoneNumber }` |
| GET | `/b/:appId` | Signed bundle (web + kiosk) |
| POST | `/voice/:appId` | Phone webhook; verifies carrier signature; one runtime step → what to say next |
| POST | `/api/apps/:appId/submissions` | Store a submission tagged `web` / `phone` / `kiosk` |
| GET | `/api/apps/:appId/stream` | Server-sent events of new submissions |
| POST | `/api/ai/draft` | Description → VB source (the IDE must compile it before loading it) |

The IDE reads the server URL from `import.meta.env.VITE_API_URL`.
