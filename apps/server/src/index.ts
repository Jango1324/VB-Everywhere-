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

const db = createDb();
const app = createApp(db);
const port = Number(process.env.PORT) || 8787;

app.listen(port, () => {
  console.log(`@vbe/server listening on http://localhost:${port}`);
});
