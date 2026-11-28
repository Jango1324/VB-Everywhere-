# VB Everywhere

Draw one VB6-style form, write VB event code, press Make: the same code runs as a web app, a real phone line (keypad), and a kiosk QR flow on an old phone — one interpreter, so validation never differs between channels.

Built for the "AFterlife: give old tech a second life" hackathon theme (VB6 + touch-tone phone menus + old phones).

## Run it

```bash
npm install                      # from repo root
cp .env.example .env             # fill in secrets as they become available
npm test                         # all workspaces
npm run build                    # all workspaces
npm run dev -w @vbe/ide          # IDE on the Vite dev server
```

Contracts are frozen in `packages/ir` and documented in `docs/CONTRACTS.md` — see `CLAUDE.md` / `AGENTS.md` for the full rules before editing anything.
