# @vbe/dashboard

**Owner:** Teammate 3 (ChatGPT, browser) — placeholder only, no logic yet.

Shows submissions live (CLAUDE.md section 1 demo path: "the entry appears live on the dashboard").

Implements the client side of `GET /api/apps/:appId/stream` (server-sent events of new submissions, see `docs/CONTRACTS.md` section 5) and `GET /api/apps/:appId/submissions`. Each submission is tagged `web` / `phone` / `kiosk`. Respect `pii: true` fields from the originating `FormIR` (`@vbe/ir`) — never log or display them outside what the server already redacts.
