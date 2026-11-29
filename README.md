# VB Everywhere

[![CI](https://github.com/Jango1324/VB-Everywhere-/actions/workflows/ci.yml/badge.svg)](https://github.com/Jango1324/VB-Everywhere-/actions/workflows/ci.yml)

**Draw a VB6 form, write VB event code, press Make — the same code runs as a web app, a real phone line, and a kiosk on an old phone.** One interpreter, so validation can never differ between channels.

Old phones and old form-filling (paper sign-up sheets, phone-tree menus) lock out anyone without a smartphone or reliable data — exactly the people food banks, clinics, and schools most need to reach. VB Everywhere lets a non-developer build one sign-up form in a VB6-style IDE and ship it everywhere at once, including a literal rotary/keypad phone. Built for the "AFterlife: give old tech a second life" hackathon theme.

## What it does

1. **Draw the form** in the IDE — Toolbox, canvas, Properties panel, VB6 chrome.
2. **Write the event code** (`cmdSubmit_Click`, `txtName_Change`, …) in a real VB subset, compiled and checked live.
3. **Press Make** and get three channels backed by the same `FormIR` + AST:
   - **Web App** — `/a/:appId`, a normal scrolling page, one Submit button.
   - **Phone Line** — a real number via Twilio; callers answer by keypad (DTMF), reading `label`s and walking `tabIndex` order.
   - **Kiosk** — `/k/:appId`, one question per screen, huge type, QR code so an old phone can scan in and fill it out locked-down.
4. Every submission — web, phone, or kiosk — lands in one **live dashboard** (`/d/:appId`) over Server-Sent Events, with CSV export and per-channel filtering, unlocked with the owner key returned once at Make time.

**Live:** https://vb-everywhere-production.up.railway.app/ide · **Call:** (888) 641-7266

## Architecture

```mermaid
flowchart LR
    IDE["apps/ide<br/>VB6 designer"] -->|VB source| Compiler["packages/compiler<br/>check()"]
    Compiler -->|FormIR + AST| Server["apps/server<br/>Express + SQLite"]

    subgraph Engines["one interpreter, two builds"]
        Adapter["@vbe/runtime-adapter<br/>wraps Nathaniel's hand-written engine"]
        Ref["@vbe/runtime-ref<br/>reference interpreter"]
    end

    Server --> Engines
    Engines -->|effects| Web["Web /a/:appId"]
    Engines -->|effects| Kiosk["Kiosk /k/:appId"]
    Engines -->|effects| Voice["Phone webhook /voice/:appId"]

    Twilio["Twilio"] <--> Voice
    Server -->|submissions| SQLite[("SQLite")]
    SQLite -->|SSE| Dashboard["apps/dashboard<br/>/d/:appId"]
```

- **Contracts** (`packages/ir`, `docs/CONTRACTS.md`, `docs/EVENTS.md`) are frozen and shared across all five people on the team: the `FormIR`/`Control` shape, the checked `Program`/`Stmt`/`Expr` AST, and the `Session`/`Effect`/`UiEvent` runtime API. Every channel talks to the engine only through `start()` / `dispatch(event)` → `Effect[]` — never its internals — which is what guarantees web, phone, and kiosk validate identically.
- **Two engines, one contract**: `@vbe/runtime-ref` is a from-scratch reference implementation of the `Session` API (used to unblock the IDE before the hand-written engine existed, and as a cross-check); `@vbe/runtime-adapter` wraps Teammate 5's hand-written, no-AI `packages/runtime` interpreter behind the exact same API. The IDE, server, and kiosk can run against either without caring which.

## Security model

- **Signed bundles**: `GET /b/:appId` (and the web/kiosk SPA it serves) is signed Ed25519; the server re-validates on every request rather than trusting a cached signature.
- **PII at rest**: any control marked `pii: true` is encrypted AES-256-GCM before it touches SQLite, and is never logged or sent to the AI draft endpoint.
- **Phone webhook integrity**: `POST /voice/:appId` verifies the Twilio request signature before acting on it (toggle-off only via an explicit dev-only flag, never in a real deploy).
- **Owner keys**: a random 32-byte key returned once by `POST /api/apps`; the server stores only its SHA-256 hash and compares it constant-time (`timingSafeEqual`) on every 🔒 route.
- **Rate limits**: 10/min/IP on `POST /api/apps`, 20/min/IP on `PUT /api/apps/:appId`, 30/min/IP on submissions.
- **Hardening on every route**: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` headers, and a 32kb body limit (`413` over that).
- Untrusted input is never executed as code: AI-drafted VB must compile with zero errors before the IDE will load it, and the interpreter never uses `eval`/`new Function`/`innerHTML` on user or AI content.
- Full threat model, `npm audit` results, and known limitations: `docs/SECURITY.md`.

## Performance & scaling

From `docs/PERFORMANCE.md` — 50 connections, 15s, real Express app + temp-file SQLite, autocannon:

| Metric | Value |
|---|---|
| Requests/sec (avg) | 690 |
| Latency p50 / p99 | 74 ms / 142 ms |
| Errors / timeouts | 0 / 0 |
| Submissions dropped | 0 |

Lighthouse on the web form: **Performance 97 · Accessibility 100 · Best Practices 96**.

Scaling past one hackathon box (see `docs/PERFORMANCE.md`): Postgres instead of single-writer SQLite, Redis pub/sub so `GET /api/apps/:appId/stream` fans out across instances instead of just the one that stored the submission, and then multiple stateless `apps/server` instances behind a load balancer. The phone channel scales with Twilio, independent of our server.

## Accessibility

- **Kiosk**: huge type, one question per screen, auto-reset after Thank You, `aria-live` regions for status/errors.
- **Keyboard**: every IDE menu and the kiosk/web flow is keyboard-reachable with visible focus.
- **High-contrast theme** (`THEMES`) is a CSS template the apps ship — a `FormIR` never carries its own styling.
- **Phone line** covers people with no screen at all; failed validation is spoken back and re-asked from the first failing question, same wording as the on-screen `msgbox`.

## Run it locally

```bash
npm install                      # from repo root
cp .env.example apps/server/.env # fill in secrets as they become available
npm test                         # all workspaces
npm run build                    # all workspaces
npm run dev -w @vbe/ide          # IDE on the Vite dev server
```

One-click demo launcher (needs `apps/server/.env` with `PUBLIC_BASE_URL` set to a reserved ngrok URL, and `ngrok` on `PATH`):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-demo.ps1
```

Builds `apps/kiosk` and `apps/dashboard`, opens ngrok, the server, and the IDE each in their own window, then opens the IDE, dashboard, and ngrok inspector in the browser. Flags: `-AppId <id>` (or `DEMO_APP_ID` in `.env`), `-IdePort <port>` (default `5177`), `-NoIde`.

## Tests

```bash
npm test                         # all workspaces
npm test -w @vbe/compiler        # one workspace
node scripts/load-test.mjs       # in-process load test, see docs/PERFORMANCE.md
node scripts/fake-call.mjs       # simulate a Twilio call against /voice/:appId locally
```

## Repo map

```
packages/ir/            FormIR + AST types, JSON schema, fixtures, mock runtime     (lead)
packages/compiler/       VB source → checked FormIR + AST                           (lead)
packages/runtime-ref/    reference interpreter behind the Session API               (lead)
packages/runtime-adapter/ adapts Teammate 5's engine to the same Session API        (lead)
packages/runtime/        hand-written interpreter, no AI — DO NOT EDIT              (Teammate 5)
apps/ide/                React + Vite, the VB6 designer                             (lead)
apps/server/             Node + Express + SQLite, webhooks, signing                  (Teammate 1)
apps/kiosk/              kiosk + web SPA (same build, /k/ vs /a/)                    (Teammate 3)
apps/dashboard/          live submissions, /d/:appId                                (Teammate 3)
templates/               foodbank.vbf, clinic.vbf, school.vbf                       (Teammate 3)
pitch/                                                                              (Teammate 4)
docs/                    CONTRACTS.md, EVENTS.md, PERFORMANCE.md, SECURITY.md         (lead)
```

See `CLAUDE.md` / `AGENTS.md` for the full ownership and contribution rules.

## Team & roles

| Person | Tool | Owns |
|---|---|---|
| Lead | Claude Code | `packages/ir`, `packages/compiler`, `apps/ide`, `docs/`, `.github/`, root config, merges & deploys |
| Teammate 5 (Nathaniel) | none — hand-written | `packages/runtime` |
| Teammate 1 | Codex | `apps/server` |
| Teammate 3 | ChatGPT | `apps/kiosk`, `apps/dashboard`, `templates/` |
| Teammate 4 | none — pitch | `pitch/` |

## How we used AI

`packages/runtime` — the interpreter at the center of the "validation never differs between channels" claim — is entirely hand-written by Nathaniel with no AI, specifically so the team has one component nobody can claim an AI silently got wrong. Everything else was AI-assisted (Claude Code, Codex, ChatGPT) against contracts the team agreed on up front (`docs/CONTRACTS.md`, `docs/EVENTS.md`), with human code review and tests on every PR, and a hard rule that AI-generated VB (the `/api/ai/draft` helper) must compile with zero errors before the IDE will ever load it.

## Limitations & what's next

- VB subset only (`docs/CONTRACTS.md` §6.3) — no `Select Case`, `Function`, arrays, `GoTo`, `On Error`, `With`, or classes yet.
- Single process, single SQLite file — see **Performance & scaling** above for the upgrade path.
- Hosting is a reserved ngrok tunnel for the demo, not a real deployment.
- Phone line is voice/DTMF only — no SMS yet.
- Phone prompts are English only; more languages are straightforward given `label`s are already separate from control `id`s.
- AI form drafting (`/api/ai/draft`) covers description → VB source; a drag-and-drop "describe the whole form" flow is future work.
