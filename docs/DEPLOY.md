# Deploying (Railway)

One image, built from the root `Dockerfile`: `@vbe/server` (`apps/server`)
serves the API, the phone webhook, and the already-built `apps/ide`,
`apps/kiosk` and `apps/dashboard` static bundles (`apps/server/src/app.ts`
mounts their `dist/` folders under `/ide`, `/k/:appId`/`/a/:appId`, and
`/d/:appId`). The IDE's API calls are relative in a production build
(`apps/ide/src/server.ts`), so they resolve to this same server with no
`VITE_API_URL` needed.

## Required variables

Set these as Railway service variables (see `.env.example` for the full
list and what each one does).

- **`NODE_ENV=production`** -- switches three things in `apps/server`:
  `PUBLIC_BASE_URL`/`BUNDLE_SIGNING_KEY`/`PII_ENCRYPTION_KEY` become
  required (the process exits with a clear error at startup if any are
  missing, instead of silently falling back to a dev-only in-memory key or
  `localhost`), and the `DB_PATH` default changes to `/data/vbe.db`.
- **`VITE_BUNDLE_PUBLIC_KEY`** -- build-time only. `apps/kiosk` is a static
  Vite bundle; it inlines this Ed25519 public key at build time to verify
  signed form bundles (`apps/kiosk/src/bundle.ts`). It must be the public
  half of `BUNDLE_SIGNING_KEY`, and it is **not** read from
  `apps/kiosk/.env` in the Docker build -- that file is gitignored, so it
  never reaches Railway's build context. Use the same value you have in
  `apps/kiosk/.env` locally. Railway passes service variables as Docker
  build args automatically when an `ARG` of the same name exists in the
  `Dockerfile` (it does here); if this is missing or empty, the build fails
  fast with a clear error instead of shipping a kiosk that can't verify
  bundles.
- **`BUNDLE_SIGNING_KEY`** -- runtime, used by `apps/server` to sign
  bundles. Its public key is what you put in `VITE_BUNDLE_PUBLIC_KEY` above.
  Required when `NODE_ENV=production`. Never commit either value.
- **`PII_ENCRYPTION_KEY`** -- runtime, encrypts `pii:true` control values at
  rest (`apps/server/src/pii.ts`). Required when `NODE_ENV=production`.
- **`PUBLIC_BASE_URL`** -- the app's own public URL (Railway's generated
  domain, or a custom one), used to build the kiosk/web links `POST
  /api/apps` hands back and to verify the Twilio webhook signature. Required
  when `NODE_ENV=production`.
- **`TRUST_PROXY=1`** -- Railway puts exactly one reverse proxy hop in front
  of the container, which sets `X-Forwarded-For` correctly. This makes
  `apps/server`'s per-IP rate limits (`apps/server/src/rateLimit.ts`) key off
  the real caller's IP instead of the proxy's. Without it every caller
  behind Railway's edge would share one rate-limit bucket.

Everything else in `.env.example` (`PORT`, `PHONE_ACCOUNT_SID`,
`PHONE_AUTH_TOKEN`, `AI_API_KEY`, ...) is read at runtime by `apps/server`,
so it just needs to be set as a normal Railway variable -- no rebuild
required to change them.

## Notes

- `PORT` is set by Railway automatically; `apps/server` already reads
  `process.env.PORT` (`apps/server/src/index.ts`).
- SQLite defaults to `/data/vbe.db` when `NODE_ENV=production` (set `DB_PATH`
  to override). Add a Railway volume mounted at `/data` if submissions need
  to survive a redeploy; otherwise each deploy starts with an empty database.
