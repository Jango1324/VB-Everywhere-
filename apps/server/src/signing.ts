// Signs bundles served from GET /b/:appId (CLAUDE.md section 6.5) with
// Ed25519. Key comes from BUNDLE_SIGNING_KEY (base64 of a PKCS8 PEM). If
// unset, generate a dev-only key so local dev still works, and print the
// value to persist it.

import { createPrivateKey, createPublicKey, generateKeyPairSync, sign as cryptoSign, type KeyObject } from 'node:crypto';

let keys: { privateKey: KeyObject; publicKey: KeyObject } | null = null;

function loadKeys(): { privateKey: KeyObject; publicKey: KeyObject } {
  if (keys) return keys;

  const envKey = process.env.BUNDLE_SIGNING_KEY;
  if (envKey) {
    const privateKey = createPrivateKey(Buffer.from(envKey, 'base64').toString('utf8'));
    keys = { privateKey, publicKey: createPublicKey(privateKey) };
    return keys;
  }

  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  console.warn(
    '[server] BUNDLE_SIGNING_KEY not set -- generated a dev-only Ed25519 key. ' +
      'It is not persisted, so bundle signatures will not verify across restarts. ' +
      `Set this in apps/server/.env to keep one:\nBUNDLE_SIGNING_KEY=${Buffer.from(pem).toString('base64')}`,
  );
  keys = { privateKey, publicKey };
  return keys;
}

export function signBundle(json: string): { signature: string; publicKey: string } {
  const { privateKey, publicKey } = loadKeys();
  const signature = cryptoSign(null, Buffer.from(json, 'utf8'), privateKey).toString('base64');
  const publicKeyDer = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return { signature, publicKey: publicKeyDer };
}
