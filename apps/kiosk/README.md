# @vbe/kiosk

**Owner:** Teammate 3 (ChatGPT, browser) — placeholder only, no logic yet.

A legacy-build, locked, huge-type version of the form for old phones that scan a QR code (CLAUDE.md section 1 / 7).

Implements the client side of `GET /b/:appId` (signed bundle, see `docs/CONTRACTS.md` section 5) and renders a `FormIR` by driving a `Session` from `@vbe/ir`'s runtime API (mock until Gate 1, then the real `@vbe/runtime`) — same contract the IDE preview uses, just a different skin. Do not reach into runtime internals; treat `Effect`s as the only output.
