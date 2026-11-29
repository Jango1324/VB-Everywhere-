# AGENTS.md — VB Everywhere (for Codex and any other coding agent)

Same rules as `CLAUDE.md`, condensed. Read before touching anything. If a task
would break a rule here, stop and ask the lead instead of guessing.

## Hard rules (never break these)

1. Never create, edit, or delete anything in `packages/runtime/`. Hand-written
   plain JavaScript (with a hand-maintained `index.d.ts` for types) by a
   teammate who uses no AI — AI never edits `packages/runtime`. You may read
   it. Found a bug? Write a failing test case in chat for the lead to file
   as a GitHub Issue.
2. Contracts are frozen (`packages/ir`, `docs/CONTRACTS.md`). Change them
   only when the lead explicitly asks in-session. Any change must be
   backward-compatible or announced — it breaks four other people's work.
3. Only edit folders you own (see layout below) unless the lead explicitly
   says otherwise for this task.
4. Never use `eval`, `new Function`, or `innerHTML` with user or AI content.
   VB code runs only through the runtime.
5. AI-generated VB is untrusted input — it must compile with `@vbe/compiler`
   before the IDE loads it.
6. No secrets in code. Read from `process.env`; add new names to
   `.env.example`. Never commit `.env`.
7. Small, focused changes: one feature per branch/PR, aim under ~400 changed
   lines. Branch names: `<you>/<feature>`.
8. Run tests before saying you're done: `npm test -w <workspace>`. Never
   report work as done with failing tests.

## Repo layout (one owner per folder)

```
packages/ir/         @vbe/ir — IR types, AST, schema, fixtures, mock runtime   (lead)
packages/compiler/   @vbe/compiler — VB source -> FormIR with checked AST     (lead)
packages/runtime/    @vbe/runtime — interpreter, HAND-WRITTEN JS + .d.ts, DO NOT TOUCH (Teammate 5)
apps/ide/            React + Vite + TS, the VB6 designer                     (lead)
apps/server/         Node + Express + SQLite                                 (Teammate 1)
apps/kiosk/          Vite, legacy build for old phones                       (Teammate 3)
apps/dashboard/      submissions, live                                       (Teammate 3)
templates/           foodbank.vbf, clinic.vbf, school.vbf                    (Teammate 3)
docs/, .github/, root config                                                 (lead)
```

## Ponytail (team-wide coding style)

Everyone runs the Ponytail plugin: the smallest change that fully solves the
task. If it isn't loaded this session, follow these rules anyway.

**Modes by folder** — `packages/ir`, `packages/compiler`, `apps/server`,
`apps/kiosk`, `apps/dashboard` → **full** (lean, readable, judges will read
it). `apps/ide` → **lite** (the VB6 look is 20% of the score; keep requested
visual polish). Switch with `/ponytail full` or `/ponytail lite` when you
move between folders.

**Rules:**
- Climb the ladder before writing code: reuse code already in the repo →
  language/runtime built-ins → an existing dependency → only then new code.
  A new dependency needs a one-line reason in the PR.
- No unrequested abstractions, config options, or "future-proofing" (YAGNI).
- Never cut: validation, error handling, security checks (signatures,
  sandbox, step budget, PII handling), accessibility, tests for logic, or
  anything explicitly requested (including VB6 visual polish).
- Every deliberate shortcut gets a comment:
  `// ponytail: <what was skipped> -> upgrade: <how to do it properly>`.
- End each reply with what was skipped or not checked, and any risk.

**Precedence:** the hard rules above and the frozen contracts always win.
"Smallest change" never means editing another owner's folder or bending a
contract.
