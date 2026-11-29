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

## Run the demo

One-click launcher for the judge demo path (CLAUDE.md section 1). Needs `apps/server/.env` with `PUBLIC_BASE_URL` set to a reserved ngrok URL, and `ngrok` on `PATH` (or installed via `winget install ngrok.ngrok`):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-demo.ps1
```

It builds `apps/kiosk` and `apps/dashboard`, opens ngrok, the server, and the IDE each in their own window, waits for the server to answer, then opens the IDE, the dashboard, and the ngrok inspector (`127.0.0.1:4040`) in the browser. Pass `-AppId <id>` to skip the prompt (or set `DEMO_APP_ID` in `apps/server/.env`), `-IdePort <port>` to change the IDE's port (default `5177`), or `-NoIde` to skip the IDE window.
