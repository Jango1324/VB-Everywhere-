// SQLite storage (CLAUDE.md section 6.5). Two tables: one FormIR per app,
// submissions tagged by channel. No ORM -- the schema is tiny.

import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';

export type Db = InstanceType<typeof Database>;

export function createDb(path?: string): Db {
  // In production (Docker/Railway) the repo checkout isn't writable/durable
  // across deploys -- default to a Railway-volume-friendly path instead of
  // apps/server/data.db. DB_PATH always wins when set, in either mode.
  const dbPath =
    path ??
    process.env.DB_PATH ??
    (process.env.NODE_ENV === 'production' ? '/data/vbe.db' : fileURLToPath(new URL('../data.db', import.meta.url)));
  const db = new Database(dbPath);
  if (dbPath !== ':memory:') db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS apps (
      id TEXT PRIMARY KEY,
      ir TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      ownerKeyHash TEXT
    );
    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appId TEXT NOT NULL REFERENCES apps(id),
      channel TEXT NOT NULL CHECK (channel IN ('web', 'phone', 'kiosk')),
      data TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calls (
      callSid TEXT PRIMARY KEY,
      appId TEXT NOT NULL REFERENCES apps(id),
      saved TEXT NOT NULL,
      controlIndex INTEGER NOT NULL,
      noInputCount INTEGER NOT NULL,
      reasking INTEGER NOT NULL DEFAULT 0,
      confirming INTEGER NOT NULL DEFAULT 0,
      pendingValue TEXT
    );
  `);
  try {
    db.exec('ALTER TABLE calls ADD COLUMN reasking INTEGER NOT NULL DEFAULT 0');
  } catch {
    // already has the column (a fresh CREATE TABLE just added it, or a prior run already migrated)
  }
  try {
    db.exec('ALTER TABLE calls ADD COLUMN confirming INTEGER NOT NULL DEFAULT 0');
  } catch {
    // already has the column
  }
  try {
    db.exec('ALTER TABLE calls ADD COLUMN pendingValue TEXT');
  } catch {
    // already has the column
  }
  try {
    db.exec('ALTER TABLE apps ADD COLUMN ownerKeyHash TEXT');
  } catch {
    // already has the column
  }

  return db;
}
