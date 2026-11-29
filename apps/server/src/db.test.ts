import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDb } from './db.ts';

let dir: string | undefined;

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('createDb migrations', () => {
  it('adds confirming and pendingValue to a calls table that predates them', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'vbe-db-'));
    const dbPath = path.join(dir, `${randomUUID()}.db`);

    // Simulate a database file created before the confirm-readback feature
    // (and its two new columns) existed.
    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE apps (id TEXT PRIMARY KEY, ir TEXT NOT NULL, createdAt TEXT NOT NULL);
      CREATE TABLE submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        appId TEXT NOT NULL,
        channel TEXT NOT NULL,
        data TEXT NOT NULL,
        createdAt TEXT NOT NULL
      );
      CREATE TABLE calls (
        callSid TEXT PRIMARY KEY,
        appId TEXT NOT NULL,
        saved TEXT NOT NULL,
        controlIndex INTEGER NOT NULL,
        noInputCount INTEGER NOT NULL,
        reasking INTEGER NOT NULL DEFAULT 0
      );
    `);
    legacy.prepare(`INSERT INTO apps (id, ir, createdAt) VALUES ('app1', '{}', 'now')`).run();
    legacy.close();

    const db = createDb(dbPath);

    // The column didn't exist a moment ago -- this would throw if createDb
    // hadn't migrated the existing file.
    db.prepare(
      `INSERT INTO calls (callSid, appId, saved, controlIndex, noInputCount, reasking, confirming, pendingValue)
       VALUES ('CA1', 'app1', '{}', 0, 0, 0, 1, 'Ana')`,
    ).run();

    const row = db.prepare('SELECT confirming, pendingValue FROM calls WHERE callSid = ?').get('CA1');
    expect(row).toEqual({ confirming: 1, pendingValue: 'Ana' });

    db.close();
  });

  it('is safe to run twice on the same already-migrated file', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'vbe-db-'));
    const dbPath = path.join(dir, `${randomUUID()}.db`);

    createDb(dbPath).close();
    expect(() => createDb(dbPath).close()).not.toThrow();
  });
});
