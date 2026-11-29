# @vbe/server

**Owner:** Teammate 1 (Codex). Node + Express + `better-sqlite3`, implementing the Server API contract from `docs/CONTRACTS.md` section 5 (CLAUDE.md section 6.5).

Implemented so far: `POST /api/apps`, `GET /b/:appId`, `POST /api/apps/:appId/submissions`, `GET /api/apps/:appId/submissions`, `GET /api/apps/:appId/stream`. `POST /voice/:appId` (phone webhook) and `POST /api/ai/draft` are not built yet.

## Run

```bash
npm install                # from repo root, once
npm run dev -w @vbe/server # starts on http://localhost:8787 (or $PORT)
```

Loads `apps/server/.env` if present (never commit it; see root `.env.example`).

## Notes

- FormIR bodies to `POST /api/apps` are validated against `@vbe/ir`'s frozen JSON schema; invalid shapes get a `400 { error }`.
- `GET /b/:appId` signs the stored FormIR with Ed25519 (`BUNDLE_SIGNING_KEY`). If unset, a dev-only key is generated at startup and logged (not persisted across restarts).
- Submission `data` is re-validated server-side with `@vbe/runtime-ref`'s `runSubmitChecks` -- the same required/number/min/max/maxLength rules the engine runs on submit -- so the server never trusts the browser.
- Control values marked `pii: true` are encrypted (AES-256-GCM, `PII_ENCRYPTION_KEY`) before they reach SQLite, and decrypted again for the two `GET` endpoints. Same dev-key fallback/caveat as the signing key.
- `npm test -w @vbe/server` runs the Vitest + Supertest suite against an in-memory database.
