// Entry point: load apps/server/.env (optional), start the HTTP server.

import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { createDb } from './db.ts';

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch {
  // no .env file -- fine when real env vars are set another way
}

const db = createDb();
const app = createApp(db);
const port = Number(process.env.PORT) || 8787;

app.listen(port, () => {
  console.log(`@vbe/server listening on http://localhost:${port}`);
});
