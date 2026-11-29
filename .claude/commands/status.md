---
description: Read-only team status report against the Gate 1 checklist (all branches, PRs, tests)
---

You are producing a **read-only status report** for the VB Everywhere hackathon team. Read CLAUDE.md first.

## Hard rules for this task
- **Do not modify, create, delete, commit, push, merge or switch branches.** Read only. Do not run `npm install`.
- Never touch `packages/runtime` (reading it is fine).
- Inspect other people's branches **without checking them out**: use `git show origin/<branch>:<path>`, `git ls-tree -r --name-only origin/<branch> <dir>`, `git log`, and `git diff --stat origin/main...origin/<branch>`.
- If a command fails (for example `gh` not logged in, or a workspace with no tests), say so in the report and continue.

## Step 1: Gather facts
1. `git fetch --all --prune`
2. For every remote branch (`git branch -r`): last commit date, author and message (`git log -1 --format="%ci | %an | %s" origin/<branch>`), and how many commits it is ahead of / behind `origin/main` (`git rev-list --left-right --count origin/main...origin/<branch>`).
3. `gh pr list --state all --limit 30 --json number,title,headRefName,state,isDraft,mergedAt,author,statusCheckRollup` (if `gh` works).
4. On the current checkout of `main` (do not switch; if the current branch is not main, use `git show origin/main:...` for file checks and skip tests): run `npm test --workspaces --if-present` and record pass/fail per workspace.
5. Check which files exist on `origin/main` **and** on each person's branches (see checklist).

## Step 2: Evaluate against the Gate 1 checklist
Mark each item **Done** (merged to main and tests pass), **In review** (open PR), **In progress** (commits on a branch, not merged), **Not started** (no branch commits / no files), or **Blocked** (failing tests, or waiting on something). Give one line of evidence for each (file, commit, PR number or test result).

| ID | Owner | Item | Evidence to look for |
|---|---|---|---|
| S1 | Z | Monorepo + contracts v1 | `packages/ir/src/form.ts`, `ast.ts`, `runtime-api.ts`, fixtures on main |
| S1b | Z | Contract v1.1 + events contract | `docs/CONTRACTS.md` mentions min/max/maxLength; `docs/EVENTS.md` on main |
| S4 | Z | CODEOWNERS has real usernames | `.github/CODEOWNERS` without placeholders like @LEAD / @TEAMMATE5 |
| Z1–Z4 | Z | Compiler | `packages/compiler/src/lexer.ts`, `parser.ts`, `checker.ts`; golden test vs `foodbank.ir.json`; templates compile |
| Z5–Z6 | Z | IDE stage A+B: VB6 shell, toolbox, canvas, properties, drag/move/resize, undo | components in `apps/ide/src` (toolbox, canvas/designer, properties); branch `z/ide-shell` |
| Z7–Z8 | Z | IDE stage C+D: code window, compile-on-change, F5 preview using a Session | code window + preview components; branch `z/ide-code-preview` |
| T1 | Z | Try-engine harness | `scripts/try-engine.mjs` |
| N1 | Nathaniel | Runtime package exists | `packages/runtime/package.json` named `@vbe/runtime`, `src/index.js`, `src/index.d.ts` |
| N2 | Nathaniel | Interpreter core | expression/statement evaluation in `packages/runtime/src`; runtime tests |
| N3 | Nathaniel | start/dispatch, effects, step budget, built-in checks | `createSession`, `dispatch`, step budget, required/min/max checks; tests (if `scripts/try-engine.mjs` exists on main and the runtime is on main, run `node scripts/try-engine.mjs` and report pass/fail counts) |
| M2 | Michael (or Z covering) | Server skeleton: POST /api/apps, GET /b/:appId, submissions, tests | `apps/server/src`, routes, tests; branch `michael/server-skeleton` |
| M3–M4 | Michael (or Z covering) | Phone webhook: POST /voice/:appId, signature check, keypad flow, tests | branch `michael/voice-webhook` |
| X2 | Max | Templates | `templates/clinic.vbf`, `school.vbf`, `foodbank.vbf` |
| X3–X4 | Max | Kiosk app on the mock | `apps/kiosk/src`, legacy build in `vite.config` |
| X5 | Max | Dashboard (pulled forward) | `apps/dashboard/src`; branch `max/dashboard` |
| L1–L2 | Lucio | Quotes + slide outline | anything in `pitch/` (otherwise "not visible in repo, ask Lucio") |
| G1 | Z | Gate 1 integration: IDE preview on the real compiler + runtime | branch `z/gate1-integration`; preview imports `@vbe/runtime` |

## Step 3: Report (keep it short and scannable)
1. **One-line headline:** overall Gate 1 readiness (for example "Gate 1: 9/18 done, 3 in review, main risk: runtime not merged").
2. **Per-person table:** Person | Done | In review | In progress | Not started | Next step (one line each).
3. **Checklist table:** ID | Item | Status | Evidence.
4. **Branches:** each remote branch with last commit time, ahead/behind main, and whether it has an open PR. Flag branches with **no commits for over 2 hours** and branches that are **far behind main** (they need `git merge main`).
5. **Tests on main:** pass/fail per workspace.
6. **Top 3 risks for Gate 1**, and the **3 most useful next actions for Z** (the lead), in priority order.

Plain English. No changes to the repo.