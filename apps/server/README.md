# @vbe/server

**Owner:** Teammate 1 (Codex) — placeholder only, no logic yet.

Implements the Server API contract from `docs/CONTRACTS.md` section 5 (CLAUDE.md section 6.5): Node + Express + SQLite, serving `/api/apps`, `/b/:appId`, `/voice/:appId`, `/api/apps/:appId/submissions`, `/api/apps/:appId/stream`, and `/api/ai/draft`.

Consumes `@vbe/ir` (`FormIR`) as its input/storage shape — that contract is frozen; see `docs/CONTRACTS.md`.

Secrets come from `process.env` (`PHONE_ACCOUNT_SID`, `PHONE_AUTH_TOKEN`, `BUNDLE_SIGNING_KEY`, `AI_API_KEY`) per the root `.env.example`. Never commit `.env`.
