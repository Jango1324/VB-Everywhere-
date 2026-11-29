// Owner keys (security pack, docs/CONTRACTS.md section 5). A random 32-byte
// base64url string handed to the IDE once; only its SHA-256 hash is stored,
// so the server never holds anything that unlocks an app's dashboard/PUT.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

export function generateOwnerKey(): string {
  return randomBytes(32).toString('base64url');
}

export function hashOwnerKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

// Constant-time: a plain `===` on the hash strings would leak how many
// leading hex characters matched via response timing.
export function ownerKeyMatches(key: string | undefined, storedHash: string | null | undefined): boolean {
  if (!key || !storedHash) return false;
  const a = Buffer.from(hashOwnerKey(key), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// Header wins over the query param (header is the normal path; ?key= exists
// only for the dashboard page and its EventSource, which can't set headers).
export function ownerKeyFromRequest(req: Request): string | undefined {
  const header = req.header('x-owner-key');
  if (header) return header;
  const fromQuery = req.query.key;
  return typeof fromQuery === 'string' ? fromQuery : undefined;
}
