// Entry point: load apps/server/.env (optional), start the HTTP server.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { createDb } from './db.ts';

try {
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  // process.loadEnvFile() never overrides a var already in process.env, so a
  // stale value exported earlier in the dev shell (e.g. an old ngrok URL or
  // Twilio token) would silently shadow the correct .env forever. .env is the
  // source of truth here (CLAUDE.md section 3), so parse it ourselves and set
  // every key unconditionally.
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const match = /^\s*([\w.-]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) process.env[match[1]] = match[2];
  }
} catch {
  // no .env file -- fine when real env vars are set another way
}

// A missing key here wouldn't crash -- signing.ts/pii.ts fall back to a
// dev-only in-memory key with just a console.warn -- so in production that
// silently breaks bundle signatures/PII across every restart instead of
// failing the deploy. PUBLIC_BASE_URL defaulting to localhost would also
// quietly hand out broken kiosk/phone URLs. Fail fast instead.
if (process.env.NODE_ENV === 'production') {
  const required = ['PUBLIC_BASE_URL', 'BUNDLE_SIGNING_KEY', 'PII_ENCRYPTION_KEY'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    console.error(`[server] missing required production env var(s): ${missing.join(', ')}. Set them before deploying -- see docs/DEPLOY.md.`);
    process.exit(1);
  }
}

const db = createDb();
const app = createApp(db);
const port = Number(process.env.PORT) || 8787;

app.listen(port, () => {
  console.log(`@vbe/server listening on http://localhost:${port}`);
});
