// Encrypts control values marked pii:true before they reach SQLite
// (CLAUDE.md section 6.1: "encrypted at rest, never logged"). AES-256-GCM,
// key from PII_ENCRYPTION_KEY (base64, 32 bytes). If unset, generate a
// dev-only key so local dev still works.
//
// shortcut: the dev key lives only in memory for this process -- restarting
// the server makes previously stored PII fields undecryptable. Upgrade: set
// PII_ENCRYPTION_KEY in apps/server/.env before a real deploy.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

let devKey: Buffer | null = null;

function getKey(): Buffer {
  const envKey = process.env.PII_ENCRYPTION_KEY;
  if (envKey) return Buffer.from(envKey, 'base64');

  if (!devKey) {
    devKey = randomBytes(32);
    console.warn(
      '[server] PII_ENCRYPTION_KEY not set -- generated a dev-only key. ' +
        'It is not persisted, so PII fields stored before a restart become unreadable. ' +
        `Set this in apps/server/.env to keep one:\nPII_ENCRYPTION_KEY=${devKey.toString('base64')}`,
    );
  }
  return devKey;
}

export function encryptPii(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

export function decryptPii(encoded: string): string {
  const raw = Buffer.from(encoded, 'base64');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
