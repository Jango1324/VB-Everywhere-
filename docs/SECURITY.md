# Security review (pre-demo pass)

Scope: `apps/server`, `apps/kiosk`, `apps/dashboard`, `apps/ide/src/server.ts` (the API client, not a
server), and the dependency tree. `packages/runtime` is excluded — hand-written, no-AI, read-only for
everyone per `CLAUDE.md` §3.

## Assets

- **Submission data** — sign-up answers (name, household size, etc.), some marked `pii: true`.
- **Owner keys** — the one secret that unlocks a form's dashboard and lets it be re-Made.
- **Bundle signing key / PII encryption key** — server-side secrets (`BUNDLE_SIGNING_KEY`, `PII_ENCRYPTION_KEY`).
- **Twilio auth token** — lets someone forge phone-webhook calls if leaked.
- **The demo itself** — judge-facing uptime during the live call → dashboard flow.

## Attackers considered

- An anonymous internet user hitting the public API (`POST /api/apps`, submissions, bundles).
- Someone with a form's `appId` (shareable, not secret) but no owner key.
- A malicious or buggy caller to `/voice/:appId` not actually from Twilio.
- A form author embedding hostile strings in labels/items/VB source (XSS/XML-injection attempt via
  content that later renders in a browser or gets spoken back over the phone).
- Not considered in scope: a compromised teammate's machine/account, or physical access to the server.

## Mitigations already in place

- **SQL injection**: every query in `apps/server/src/*.ts` is parameterized (`better-sqlite3` `?`
  placeholders) — verified by reading every `db.prepare(...)` call site; none interpolate request data
  into SQL text.
- **XSS**: no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`dangerouslySetInnerHTML` anywhere in
  `apps/kiosk`, `apps/dashboard`, or `apps/ide`. All DOM content (form captions, labels, submitted
  values, msgbox text) goes through `textContent` or React's default (escaped) text rendering.
- **Phone line injection**: `apps/server/src/voice.ts` escapes every value placed into TwiML (`<Say>`)
  via `xmlEscape()` — labels, ListBox items, and submit-check messages can't break out of the XML.
- **Owner keys**: random 32-byte (256-bit), returned once, never stored — only `sha256(ownerKey)` is
  persisted, compared with `timingSafeEqual` (`apps/server/src/ownerKey.ts`). Brute force is infeasible
  at that key length regardless of rate limiting.
- **PII**: fields marked `pii: true` are AES-256-GCM encrypted before they reach SQLite
  (`apps/server/src/pii.ts`) and decrypted only for the owner-key-gated submissions endpoint. Never
  logged (checked every `console.*` call site in `apps/server/src`).
- **Twilio signature**: `POST /voice/:appId` verifies `X-Twilio-Signature` via the official `twilio`
  package before touching the DB or running the engine (`apps/server/src/twilioAuth.ts`). Failures log
  only a token *length*, never the token or signature value.
- **CORS**: `cors()` with defaults (reflects `Origin`, no credentials). Acceptable here because no route
  uses cookies — every 🔒 route is authenticated by an explicit header/query token, not ambient browser
  credentials, so a third-party page reflecting a request can't ride the visitor's session.
- **Error messages**: the global error handler (`apps/server/src/app.ts`) logs the real error
  server-side but only ever returns `{ error: 'internal server error' }`, a parse-failure message, or a
  body-too-large message to the client — no stack traces or internals leave the process.
- **Rate limits** (per-IP, in-memory, `apps/server/src/rateLimit.ts`):
  - `POST /api/apps` — 10/min
  - `POST /api/apps/:appId/submissions` — 30/min
  - `PUT /api/apps/:appId` — 20/min (**added by this review** — it was the one public write route with
    no limiter; see "Fixed this pass" below)
  - `GET /health` is deliberately unlimited (uptime checks must always get through).
  - `POST /voice/:appId` is deliberately unlimited — see "Known limitations".
- **Body limits**: 32kb on both JSON and urlencoded bodies; oversized bodies get `413`, not a crash.
- **Path traversal**: `/a/:appId`, `/k/:appId`, `/d/:appId` are served by `express.static` against a
  fixed `dist/` directory; `:appId` is only ever used to *match the route*, never concatenated into a
  filesystem path, and `serve-static`'s own `..`-sequence rejection is the backstop.
- **Secrets**: no `.env` file or real key/token was ever committed (`git log --all` over `.env` and a
  pickaxe search for `PHONE_AUTH_TOKEN=` found only the blank placeholder in `.env.example`'s initial
  commit). All secrets are read from `process.env`; `.env` is gitignored.
- **Trusted-input boundary for VB**: AI-drafted VB source must compile with zero errors before the IDE
  loads it (`CLAUDE.md` §6.5); the interpreter never uses `eval`/`new Function`.

## Fixed this pass

- **`PUT /api/apps/:appId` had no rate limiter** while every other public write route did. Before an
  app is claimed (no owner key needed yet), this was an unauthenticated, unbounded write. Added a
  20/min-per-IP limiter (`apps/server/src/app.ts`), matching the existing `createRateLimiter` pattern.
  Test: `apps/server/src/app.test.ts` → "429s the 21st update within a minute from the same IP".
- Confirmed `npm audit` / `npm audit --omit=dev` findings (below) are dev-only and not reachable from
  production — no code change needed there; `npm audit fix` (no `--force`) has nothing it can apply
  (every fix requires a semver-major `vitest`/`vite` bump).

## `npm audit` results

`npm audit --omit=dev` (production dependency tree, 197 packages): **0 vulnerabilities.**

`npm audit` (full tree, 623 packages including dev): 6 findings, all inside the `vitest`/`vite`/`esbuild`
toolchain (test runner + dev server only — not shipped, not reachable in production):

| Package | Severity | Via | Reachable in prod? | Fix |
|---|---|---|---|---|
| `tinypool` | Critical | Prototype pollution → RCE in worker `run()` options | No — only used by `vitest`'s worker pool during `npm test` | Requires `vitest@5.1.2` (semver-major) |
| `vitest` | Critical | `@vitest/mocker`, `tinypool`, `vite`, `vite-node` | No — test runner only | `vitest@5.1.2` (major) |
| `vite` | High | Several (optimized-deps path traversal, dev-server CORS, Windows `launch-editor` issues, `esbuild`) | No — these are dev-server/editor-launch bugs; `vite dev`/`vite build` isn't what serves the demo (the built `dist/` is served by Express) | `vite@8.4.0` (major) |
| `@vitest/mocker` | Moderate | Path traversal / code injection via manual mock registration | No — test-time only | `vitest@5.1.2` (major) |
| `esbuild` | Moderate | Dev server will respond to any site's request | No — only when `vite`'s dev server is running locally, which no judge or caller ever reaches | `vite@8.4.0` (major) |
| `vite-node` | Moderate | Depends on vulnerable `vite` | No — `vitest` internal | `vitest@5.1.2` (major) |

`npm audit fix` (no `--force`) applies nothing here — every available fix is a semver-major bump
(confirmed via `npm audit fix --dry-run`), which `--force` would need and which risks breaking the test
suite/build the night before a demo. Recommended post-demo: upgrade `vitest` to 5.x and `vite` to 8.x in
one isolated PR, then re-run the full suite.

## Known limitations (Medium/Low, accepted for this demo)

- **Owner key via `?key=` query string** (dashboard/EventSource only — it can't set headers): the raw
  key can land in browser history and in any proxy/CDN access log in front of the server. Mitigated by:
  `Referrer-Policy: no-referrer` (stops it leaking via `Referer` to any third-party resource on the
  page), and the dashboard immediately moves it to `sessionStorage` and scrubs it from the address bar
  on load (`apps/dashboard/src/main.ts: resolveOwnerKey`). No access-log middleware (e.g. morgan) is
  installed, so the app's own process never writes it to a log; a reverse proxy placed in front of it
  (ngrok, etc.) is outside this app's control. Upgrade path: a short-lived signed token instead of the
  raw key, or `EventSource` with a cookie-based session if that's ever added.
- **`POST /voice/:appId` is not rate-limited.** Twilio's webhook requests to this route all arrive from
  Twilio's own IP ranges, shared across every call from every customer in a region — a per-IP limiter
  here would risk throttling unrelated legitimate calls, not an attacker. The route is instead protected
  by the Twilio HMAC signature check, which rejects a forged request before it touches the DB or the
  engine. Residual risk: if `PHONE_AUTH_TOKEN` itself leaked, signature checking alone wouldn't stop a
  flood — standard secret-rotation practice applies, same as for any other credential in `.env`.
- **`PHONE_SKIP_SIGNATURE=1` fully disables Twilio signature verification.** It's for local dev / `scripts/fake-call.mjs` only, documented as "never set this in a real deploy" in both the code comment and `.env.example`. There is no runtime guard that refuses to start if this is set alongside a production-looking `PUBLIC_BASE_URL` — accepted for now since it is operator error, not a remote attacker path, but worth a startup check if this goes past the hackathon.
- **CORS is wide open (`cors()` default)**: any website can call the public endpoints from a visitor's
  browser. Acceptable because nothing here relies on ambient cookie auth (see above), but it does mean
  `POST /api/apps` (rate-limited 10/min/IP) can be triggered cross-origin. If `/api/apps` creation is
  ever restricted to the IDE's own origin, tighten this with an explicit `origin` allow-list.
- **In-memory, single-process rate limiting** (`apps/server/src/rateLimit.ts`, documented in its own
  `shortcut:` comment): counters reset on restart and don't share across multiple server instances. Fine
  for the one-process hackathon deploy; upgrade to a shared store (Redis) before scaling horizontally —
  already called out in `docs/PERFORMANCE.md`'s scaling section.
- **Dev-only signing/encryption keys auto-generate if unset** (`signing.ts`, `pii.ts`): convenient for
  local dev (prints the generated value once so it can be pinned in `.env`), but means a restart without
  `BUNDLE_SIGNING_KEY`/`PII_ENCRYPTION_KEY` set invalidates old signatures / makes old PII undecryptable.
  Both `.env.example` entries and the startup warning already flag this — just make sure both are set in
  `apps/server/.env` before the live demo, not generated on the fly.
- **`npm audit` toolchain findings** (above) — dev/test-only, tracked for a post-demo major-version bump
  rather than fixed under time pressure tonight.

## Not re-checked this pass

- `packages/runtime` (hand-written, out of scope per `CLAUDE.md` §3 — never edited or reviewed for
  changes by AI; any suspected bug there goes to a GitHub issue, not a fix here).
- `apps/ide`'s React component tree beyond `server.ts` (out of scope per this review's instructions) —
  no `dangerouslySetInnerHTML` was found there in a repo-wide grep, but a full pass wasn't done.
- `/api/ai/draft` — referenced in `docs/CONTRACTS.md` §5 but not yet implemented in `apps/server/src`;
  review it before it ships (the contract already requires the IDE to compile-check its output before
  loading, per `CLAUDE.md` §6.5 — make sure the server side never executes it directly either).
