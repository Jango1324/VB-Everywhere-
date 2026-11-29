VB Everywhere
You are working with the tech lead of a 5-person hackathon team (24-hour build). The lead owns: packages/ir (contracts), packages/compiler, apps/ide, merges to main, and deploys. Read this whole file before any task. If a task would break a rule here, stop and ask. Coding style: Ponytail (section 10): full mode everywhere, lite mode in apps/ide.

1. What we are building

VB Everywhere: a VB6-style IDE where you draw one form, write VB event code, and press Make to produce:

Web app: the form runs in a browser.
Phone line: a real phone number; callers complete the same form by keypad (speech is an upgrade).
Kiosk: an old phone scans a QR code and becomes a locked, huge-type version of the form.

All three run the same VB code through the same interpreter, so validation can never differ between channels. Hackathon theme: "AFterlife: give old tech a second life" (VB6 + the touch-tone phone menu + old phones).

Judging rubric: Technical (functionality, architecture, security, scaling, UI/UX), Innovation, Presentation (live demo + Q&A), Business (problem, evidence, value).
Demo path that must never break: build a food-bank sign-up in the IDE → Make Web App → Make Phone Line → a judge calls and submits by keypad → the entry appears live on the dashboard → Make Kiosk on an old phone.

2. Team and ownership (one owner per folder)
Person	Tool	Owns
Lead (you are helping them)	Claude Code	packages/ir, packages/compiler, apps/ide, docs/, .github/, root config
Teammate 5	No AI, hand-written	packages/runtime (the interpreter)
Teammate 1	Codex	apps/server (API, phone webhooks, SQLite, signing, AI draft endpoint)
Teammate 3	ChatGPT (browser)	apps/kiosk, apps/dashboard, templates/
Teammate 4	Pitch, no code	pitch/
3. Hard rules (never break these)
Never create, edit, or delete anything in packages/runtime/. It is hand-written plain JavaScript (with a hand-maintained index.d.ts for types) by a teammate who does not use AI — AI never edits packages/runtime. You may read it. If it has a bug, write a failing test case in the chat for the lead to put in a GitHub Issue.
Contracts are frozen (packages/ir, docs/CONTRACTS.md). Change them only when the lead explicitly asks in this session. Any change must be backward-compatible or announced, because it breaks four people.
Only edit folders the lead owns (see table) unless the lead explicitly says otherwise for this task.
Never use eval, new Function, or innerHTML with user or AI content. VB code runs only through the runtime.
AI-generated VB is untrusted input. It must compile with our compiler before the IDE loads it.
No secrets in code. Read from process.env; add new names to .env.example. Never commit .env.
Small, focused changes. One feature per branch/PR, aim for under ~400 changed lines. Branch names: lead/<feature>.
Run the tests before saying you are done: npm test -w <workspace>. Never mark work done with failing tests.
4. Repo layout
vb-everywhere/
├─ CLAUDE.md  AGENTS.md (same rules, for Codex)  README.md  .env.example
├─ .github/CODEOWNERS  .github/workflows/ci.yml
├─ docs/CONTRACTS.md
├─ packages/
│  ├─ ir/         @vbe/ir: types, AST types, JSON schema, fixtures, mock runtime   (lead)
│  ├─ compiler/   @vbe/compiler: VB source → FormIR with checked AST                (lead)
│  └─ runtime/    @vbe/runtime: interpreter, HAND-WRITTEN JS + index.d.ts, DO NOT TOUCH (Teammate 5)
├─ apps/
│  ├─ ide/        React + Vite + TS, the VB6 designer                             (lead)
│  ├─ server/     Node + Express + SQLite                                          (Teammate 1)
│  ├─ kiosk/      Vite, legacy build for old phones                                (Teammate 3)
│  └─ dashboard/  submissions, live                                                (Teammate 3)
├─ templates/     foodbank.vbf, clinic.vbf, school.vbf                             (Teammate 3)
└─ pitch/                                                                          (Teammate 4)

Stack: npm workspaces, TypeScript strict, Vitest, Node 20+. Package scope @vbe/*.

5. Commands
bash
npm install                      # from repo root
npm test                         # all workspaces
npm test -w @vbe/compiler        # one workspace
npm run dev -w @vbe/ide          # IDE on Vite dev server
npm run build                    # all workspaces

(Keep this section in sync with the real package.json scripts.)

6. Contracts (v1.1 — v1.1 additions agreed with Nathaniel/Teammate 5; all optional, backward compatible with every v1 fixture and test)
6.1 Form IR (packages/ir/src/form.ts)
ts
export type ControlType =
  | 'Label' | 'TextBox' | 'ListBox' | 'CheckBox' | 'CommandButton'
  | 'Image' | 'Slider';   // v2, accepted by the schema but ignored by everything in v1

export const THEMES = ['classic', 'high-contrast'] as const;
export type ThemeName = (typeof THEMES)[number];

export interface Control {
  id: string;                 // VB name, e.g. "txtName"; unique, case-insensitive. Never the display text.
  type: ControlType;
  label: string;              // Caption / prompt; spoken on the phone line. Plain display text, distinct from id.
  tabIndex: number;           // order on phone + kiosk
  input?: 'text' | 'long' | 'number' | 'phone';   // TextBox only. "date" reserved for v2, not valid yet.
  required?: boolean;
  min?: number;                // input:'number' only
  max?: number;                // input:'number' only
  maxLength?: number;          // TextBox only (text/long)
  items?: string[];           // ListBox only
  pii?: boolean;               // personal data: encrypted at rest, never logged, never sent to AI
  style?: unknown;             // v2, accepted by the schema but ignored by everything in v1
}

export interface FormIR {
  version: 1;
  form: {
    name: string;
    caption: string;
    description?: string;
    theme?: ThemeName;        // CSS template the apps ship; forms never carry CSS
    pages?: unknown;          // v2, accepted by the schema but ignored by everything in v1
  };
  controls: Control[];
  layout: Record<string, { x: number; y: number; w: number; h: number }>;  // IDE/web only
  code?: { source: string; ast: Program };   // optional: a form with no VB code is valid
}

Control properties readable/writable from VB: Text (TextBox), Caption (Label, CommandButton), Value (CheckBox, Boolean), ListIndex and Text (ListBox), Visible, Enabled (all).

6.2 AST (packages/ir/src/ast.ts): shared with Teammate 5, change only with his OK

Every node has loc: { line: number; col: number }.

ts
export interface Program { globals: Dim[]; handlers: Handler[] }
export interface Handler { control: string; event: 'Click' | 'Change' | 'Load'; body: Stmt[] }  // Form_Load → control "Form"

export type Stmt =
  | { kind: 'Dim'; name: string; varType: 'String' | 'Integer' | 'Double' | 'Boolean' | 'Variant' }
  | { kind: 'Assign'; target: Ref; value: Expr }
  | { kind: 'If'; branches: { cond: Expr; body: Stmt[] }[]; else?: Stmt[] }
  | { kind: 'For'; var: string; from: Expr; to: Expr; step?: Expr; body: Stmt[] }
  | { kind: 'DoWhile'; cond: Expr; body: Stmt[] }
  | { kind: 'Call'; name: 'MsgBox' | 'Submit'; args: Expr[] }
  | { kind: 'ExitSub' };

export type Ref = { kind: 'Var'; name: string } | { kind: 'Prop'; control: string; prop: string };

export type Expr =
  | { kind: 'Num'; value: number }
  | { kind: 'Str'; value: string }
  | { kind: 'Bool'; value: boolean }
  | Ref
  | { kind: 'Binary'; op: '+' | '-' | '*' | '/' | '&' | '=' | '<>' | '<' | '>' | '<=' | '>=' | 'And' | 'Or'; left: Expr; right: Expr }
  | { kind: 'Unary'; op: '-' | 'Not'; operand: Expr }
  | { kind: 'Fn'; name: 'Len' | 'Val' | 'Trim' | 'UCase' | 'IsNumeric'; args: Expr[] };
6.3 VB subset v1 (what the compiler accepts)
Keywords and identifiers are case-insensitive (store identifiers as declared).
Comments: ' to end of line and Rem. Strings: "..." with "" as an escaped quote.
Dim x As Integer (module-level or in a Sub), assignment x = 1, txtName.Text = "Hi".
If ... Then ... ElseIf ... Then ... Else ... End If (also single-line If c Then stmt).
For i = 1 To 10 [Step n] ... Next [i], Do While cond ... Loop, Exit Sub.
Event subs: Private Sub <control>_Click(), _Change(), Form_Load().
Calls: MsgBox "text" or MsgBox("text"), Submit.
= is equality inside expressions and assignment at statement start.
Not in v1 (give a clear "not supported yet" error, never crash): Select Case, Function, arrays, GoTo, On Error, With, classes.
Errors: { message, line, col, endCol }, friendly wording ("Expected Then after the If condition"). Collect multiple errors where possible.
Checker: unknown control or property, unknown variable, handler for an event the control type does not have, Submit outside a handler.
6.4 Runtime API (implemented by Teammate 5 in @vbe/runtime; mocked in @vbe/ir/mock until Gate 1)
ts
createSession(ir: FormIR, opts?: { maxSteps?: number }): Session
restoreSession(ir: FormIR, saved: string): Session

interface Session {
  start(): Effect[];                 // runs Form_Load
  dispatch(e: UiEvent): Effect[];    // click / change
  state(): Record<string, Value>;    // current control values
  save(): string;                    // serialised state (phone calls between webhooks)
}

type Value = string | number | boolean;
type UiEvent = { type: 'click'; id: string } | { type: 'change'; id: string; value: Value };
type Effect =
  | { type: 'set'; id: string; prop: string; value: Value }
  | { type: 'msgbox'; text: string }
  | { type: 'submit'; data: Record<string, Value> }
  | { type: 'error'; message: string };     // includes "step budget exceeded"

UI code must treat effects as the only output of the runtime. Never reach into runtime internals.

6.4.1 Built-in submit validation (v1.1, implemented by Teammate 5, not mocked by @vbe/ir)
On a click of a CommandButton with no handler, or when VB code calls Submit: first check required, input number, min, max and maxLength on every input control, in that order, stopping at the first failure. Failure returns a msgbox effect ("<label> is required" / "<label> must be a number" / "<label> must be between <min> and <max>") and does not submit. Otherwise returns the submit effect. This runs even when the handler already did its own VB validation before calling Submit.

6.5 Server API (owned by Teammate 1)
Method	Path	Does
POST	/api/apps	FormIR in → signs + stores → { appId, kioskUrl, phoneNumber }
GET	/b/:appId	Signed bundle (web + kiosk)
POST	/voice/:appId	Phone webhook; verifies carrier signature; one runtime step → what to say next
POST	/api/apps/:appId/submissions	Store submission tagged web / phone / kiosk
GET	/api/apps/:appId/stream	Server-sent events of new submissions
POST	/api/ai/draft	Description → VB source (the IDE must compile it before loading)

The IDE reads the server URL from import.meta.env.VITE_API_URL.

7. The IDE (apps/ide): what "good" looks like
Looks like VB6 (this is 20% of our score): grey 3D chrome (#c0c0c0, bevelled borders), title bars in navy gradient, a Toolbox on the left (5 controls), a form canvas with a dotted grid, a Properties window on the right, a Project/Make menu bar on top. Use a pixel/system font stack (e.g. "MS Sans Serif", Tahoma, sans-serif). No component library that fights the retro look.
Single source of truth: the editor state is a FormIR (+ VB source text). Every panel reads/writes it. Undo/redo = snapshots of it.
Drag from the Toolbox to place; drag to move; handles to resize; snap to an 8px grid.
Double-click a control → opens the code window at Private Sub <id>_Click(), creating the stub if missing (_Change for TextBox/ListBox).
Code window: monospace editor with VB keyword highlighting; compile on change (debounced 300ms); errors underlined with tooltip.
F5 / Run → web preview panel driven by a Session (mock until Gate 1), applying effects to rendered controls; msgbox shows a VB-style dialog.
Make menu: Make Web App / Make Phone Line / Make Kiosk → POST /api/apps → "Compiling…" progress animation → result dialog (URL, phone number, QR code for kiosk).
AI helper panel: text box → /api/ai/draft → compile → load only if 0 errors; otherwise show the errors (this is a security talking point).
Accessibility basics: keyboard reachable menus, visible focus.
8. Schedule and gates (hours from kickoff, H0)
H0–H1: repo, contracts, fixtures, mock runtime. Teammate 5 picks JS or C++ (C++ → WebAssembly behind the same API).
H8, Gate 1: a form built in the IDE runs in the web preview on the real compiler + runtime.
H14, Gate 2: a real phone call creates a real submission.
H18, Freeze: bug fixes only. Tag demo-v1.
Cut order if late: SMS → speech input → AI helper → kiosk polish. Never cut the phone call.
9. How to work in this repo (instructions for Claude)
For anything bigger than one file: plan first (list files you will touch and tests you will add), then implement.
Use the fixtures in packages/ir/fixtures/ and the mock runtime until the lead says the real runtime is ready.
Write Vitest tests next to the code (*.test.ts). Compiler: golden tests (source → AST JSON) + error tests.
Prefer boring, readable code over clever code. Judges will read it.
When done, report: what changed, how to test it, anything that touches a contract or another owner's folder.
If something is ambiguous and it affects a contract or another teammate, ask instead of guessing.
Commit messages: imperative, specific ("Add ListBox keypad prompts to IR fixture"), no AI attribution boilerplate needed.
10. Ponytail (team-wide coding style)

Every AI user on the team runs the Ponytail plugin (github.com/DietrichGebert/ponytail): the smallest change that fully solves the task. If the plugin is not loaded in this session, follow these rules anyway:

Modes by folder

Folder	Mode	Why
packages/ir, packages/compiler, apps/server, apps/kiosk, apps/dashboard	full	Lean, readable logic judges can read
apps/ide	lite	The VB6 look is 20% of our score; keep requested visual polish

Switch with /ponytail full or /ponytail lite when you move between folders.

Rules (summary)

Before writing code, climb the ladder: reuse code already in the repo → TypeScript/Node/browser built-ins → an existing dependency → only then new code. A new dependency needs a one-line reason in the PR.
No unrequested abstractions, config options, or "future-proofing" (YAGNI). One implementation, not a framework.
Never cut: validation, error handling, security checks (signatures, sandbox, step budget, PII handling), accessibility, tests for logic, or anything the lead or CLAUDE.md explicitly asks for (including VB6 visual polish).
Every deliberate shortcut gets a comment: // ponytail: <what was skipped> → upgrade: <how to do it properly>.
End each reply with what was skipped or not checked, and any risk.

Precedence: CLAUDE.md hard rules (section 3) and the contracts (section 6) override Ponytail. "Smallest change" never means editing another owner's folder or bending a contract.

Commands: /ponytail-review before opening a PR · /ponytail-audit on a whole package when it feels bloated · /ponytail-debt at freeze (H18) to collect every ponytail: comment into docs/DEBT.md (we keep the comments; the list shows judges we know our trade-offs).