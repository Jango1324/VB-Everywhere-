# VB Everywhere — Contracts (human-readable)

Source of truth is `CLAUDE.md` section 6 and the actual types in `packages/ir/src/*`. This doc exists so teammates using ChatGPT/Codex (no CLAUDE.md context) can work without reading TypeScript. **Frozen — changes only with the lead's sign-off, and must be backward-compatible or announced.**

**Contract v1.1** (agreed with Nathaniel/Teammate 5): additions below, all optional, backward compatible with every v1 fixture and test.

## 1. Form IR (`packages/ir/src/form.ts`)

A `FormIR` is one form: its controls, their on-screen layout, and (optionally) the VB code behind it.

- **Control types:** `Label`, `TextBox`, `ListBox`, `CheckBox`, `CommandButton`, plus `Image` and `Slider` (**reserved for v2** — valid in the schema/types, but nothing in v1 does anything with them).
- Every control has: `id` (the VB name, e.g. `txtName`, unique, case-insensitive — **never** the display text) and `label` (the plain display text, spoken on the phone line) as two separate required fields, plus `type`, `tabIndex` (order on phone/kiosk).
- `TextBox` also has `input: 'text' | 'long' | 'number' | 'phone'`. (`'date'` is reserved for v2 — don't use it yet, it isn't accepted.)
- Any control can have `required: boolean`. `input: 'number'` controls can have `min`/`max: number`. `TextBox` (`text`/`long`) can have `maxLength: number`. `ListBox` has `items: string[]`.
- `pii: true` marks personal data — encrypted at rest, never logged, never sent to the AI draft endpoint.
- `style` is **reserved for v2** — accepted by the schema, ignored by everything in v1.
- VB-readable/writable control properties: `Text` (TextBox), `Caption` (Label, CommandButton), `Value` (CheckBox), `ListIndex`/`Text` (ListBox), `Visible`, `Enabled` (all).
- `form` also takes an optional `description: string` and an optional `theme`, one of the `THEMES` list (`"classic"`, `"high-contrast"`) — themes are CSS templates the **apps** ship; a `FormIR` never carries CSS itself. `form.pages` is **reserved for v2**, accepted and ignored in v1.
- `layout` gives each control's `x, y, w, h` — used by the IDE and web renderer only (not phone/kiosk).
- `code` is **optional** — a form with no VB code at all is valid (it can still be submitted; see the runtime's built-in validation below). When present, `code.source` is the raw VB text and `code.ast` is its parsed, checked AST (below).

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

### 4.1 Built-in submit validation (v1.1, implemented by Teammate 5 — not in `@vbe/ir`'s mock)

The runtime validates automatically, independent of any VB code — this is what lets a form with no `code` at all still be submitted safely. It triggers in two cases:

- a `CommandButton` is clicked and has **no** `_Click` handler, or
- VB code calls `Submit`.

In either case, before actually submitting, it checks every input control in order (`required`, then `input: 'number'`, then `min`/`max`, then `maxLength`) and stops at the **first** failure:

| Failure | `msgbox` text |
|---|---|
| `required` and empty | `<label> is required` |
| `input: 'number'` and not numeric | `<label> must be a number` |
| outside `min`/`max` | `<label> must be between <min> and <max>` |
| over `maxLength` | `<label> must be at most <maxLength> characters.` |

On the first failure it returns `{type:'msgbox', text: ...}` and does **not** submit. If every control passes, it returns the `{type:'submit', data: ...}` effect as usual. This runs even for a handler that already did its own VB validation before calling `Submit` (e.g. `foodbank.vbf`) — so `txtHouseholdSize`'s `min`/`max` are enforced by the runtime even though the fixture's own VB code only checks `IsNumeric`.

## 5. Server API (owned by Teammate 1, `apps/server`)

| Method | Path | Does |
|---|---|---|
| GET | `/health` | `{ ok, uptimeSec, db: "ok" \| "error" }` — runs a trivial `SELECT 1` against SQLite. No auth, not rate-limited (so a load balancer/uptime check always gets through). |
| POST | `/api/apps` | `FormIR` in → signs + stores → `{ appId, kioskUrl, webUrl, phoneNumber, ownerKey }` |
| PUT | `/api/apps/:appId` 🔒 | `FormIR` in → validates, replaces the stored form (keeps existing submissions) → `{ appId, kioskUrl, webUrl, phoneNumber }`; `404 { error }` if unknown, `401 { error }` without the owner key. Lets a re-Make of an already-made form keep its one `appId` across web/phone/kiosk instead of forking into three. Rate-limited: 20/min per IP. |
| GET | `/b/:appId` | Signed bundle (web + kiosk) |
| GET | `/k/:appId` | Kiosk mode: the kiosk SPA, one question per screen, big buttons, auto-reset after Thank You, submissions tagged `kiosk` |
| GET | `/a/:appId` | Web mode: the **same** kiosk SPA build, serving the same engine/signature-check/validation -- the app tells the two apart from the URL (`/a/` vs `/k/`) and renders all fields on one normal-size scrolling page with a single Submit button, no auto-reset, submissions tagged `web` |
| POST | `/voice/:appId` | Phone webhook; verifies carrier signature; one runtime step → what to say next |
| POST | `/api/apps/:appId/submissions` | Store a submission tagged `web` / `phone` / `kiosk`. Rate-limited: 30/min per IP. |
| GET | `/api/apps/:appId/submissions` 🔒 | List stored submissions, pii decrypted |
| GET | `/api/apps/:appId/stream` 🔒 | Server-sent events of new submissions |
| POST | `/api/ai/draft` | Description → VB source (the IDE must compile it before loading it) |

The IDE reads the server URL from `import.meta.env.VITE_API_URL`. "Make Web App" shows `webUrl`; "Make Kiosk" shows `kioskUrl` + a QR code.

### 5.1 Owner keys (security pack)

🔒 routes above require an **owner key**: a random 32-byte, base64url string, handed to the caller once by `POST /api/apps` as `ownerKey` in the response body. The server never stores the key itself, only `sha256(ownerKey)`, and compares it constant-time. Send it as either:

- header `X-Owner-Key: <key>` (the IDE's normal path), or
- query param `?key=<key>` (the only option for the dashboard page and its `EventSource`, which can't set headers).

No key, or the wrong key, on a 🔒 route → `401 { error }`.

**Claiming an app made before this existed:** an app's `ownerKeyHash` is `NULL` until claimed. The *first* `PUT /api/apps/:appId` on such an app needs **no** key and succeeds, generating a fresh `ownerKey` and returning it once in the response (same field as `POST`). Every PUT after that requires the key like normal. This is how the existing demo `appId` keeps working after this change ships -- the next re-Make claims it.

**Other hardening on every route:** standard security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), a 32kb JSON/form body limit (`413` over that), and a 10/min-per-IP limit on `POST /api/apps`. None of this ever logs PII or an owner key. See `docs/SECURITY.md` for the full threat model.
