/// <reference types="vite/client" />

import nacl from 'tweetnacl';
import type { FormIR } from '@vbe/ir';

interface SignedBundle {
  form: FormIR;
  signature: string;
  publicKey: string;
}

const ED25519_SPKI_PREFIX = [
  0x30, 0x2a, 0x30, 0x05,
  0x06, 0x03, 0x2b, 0x65,
  0x70, 0x03, 0x21, 0x00,
];

function decodeBase64(value: string): Uint8Array {
  const decoded = window.atob(value);
  const bytes = new Uint8Array(decoded.length);

  for (let i = 0; i < decoded.length; i++) {
    bytes[i] = decoded.charCodeAt(i);
  }

  return bytes;
}

function encodeUtf8(value: string): Uint8Array {
  // ponytail: avoid requiring TextEncoder on older Android
  // browsers -> upgrade: use TextEncoder when supported.
  const encoded = encodeURIComponent(value);
  const bytes: number[] = [];

  for (let i = 0; i < encoded.length; i++) {
    if (encoded[i] === '%') {
      bytes.push(
        parseInt(encoded.slice(i + 1, i + 3), 16),
      );

      i += 2;
    } else {
      bytes.push(encoded.charCodeAt(i));
    }
  }

  return new Uint8Array(bytes);
}

function extractPublicKey(
  publicKey: string,
): Uint8Array {
  const der = decodeBase64(publicKey);

  if (der.length !== 44) {
    throw new Error('Invalid public key length.');
  }

  for (let i = 0; i < ED25519_SPKI_PREFIX.length; i++) {
    if (der[i] !== ED25519_SPKI_PREFIX[i]) {
      throw new Error('Invalid Ed25519 public key.');
    }
  }

  return der.slice(12);
}

export function getAppId(): string | null {
  const match = window.location.pathname.match(
    /^\/k\/([a-zA-Z0-9-]+)\/?$/,
  );

  if (match) {
    return match[1];
  }

  if (window.location.pathname.indexOf('/k/') === 0) {
    throw new Error('Invalid kiosk application URL.');
  }

  return null;
}

export function verifyBundle(
  value: unknown,
  trustedPublicKey: string,
): FormIR {
  if (
    typeof value !== 'object' ||
    value === null
  ) {
    throw new Error('Invalid signed bundle.');
  }

  const bundle = value as Partial<SignedBundle>;

  if (
    !bundle.form ||
    typeof bundle.signature !== 'string' ||
    typeof bundle.publicKey !== 'string'
  ) {
    throw new Error('Incomplete signed bundle.');
  }

  if (!trustedPublicKey.trim()) {
    throw new Error('Trusted signing key is not configured.');
  }

  if (bundle.publicKey !== trustedPublicKey.trim()) {
    throw new Error('Untrusted bundle signing key.');
  }

  const publicKey = extractPublicKey(
    trustedPublicKey.trim(),
  );

  const signature = decodeBase64(bundle.signature);

  if (signature.length !== 64) {
    throw new Error('Invalid signature length.');
  }

  const message = encodeUtf8(
    JSON.stringify(bundle.form),
  );

  const valid = nacl.sign.detached.verify(
    message,
    signature,
    publicKey,
  );

  if (!valid) {
    throw new Error('Bundle signature verification failed.');
  }

  const form = bundle.form;

  // ponytail: rely on the trusted server's full schema
  // validation, with basic client-side structural checks.
  // -> upgrade: share the complete FormIR schema validator.
  if (
    form.version !== 1 ||
    !form.form ||
    typeof form.form.caption !== 'string' ||
    !Array.isArray(form.controls) ||
    !form.code ||
    !form.code.ast
  ) {
    throw new Error('Invalid FormIR.');
  }

  return form;
}

export async function loadBundle(
  appId: string,
): Promise<FormIR> {
  const trustedPublicKey =
    import.meta.env.VITE_BUNDLE_PUBLIC_KEY;

  if (
    typeof trustedPublicKey !== 'string' ||
    !trustedPublicKey.trim()
  ) {
    throw new Error('Trusted signing key is not configured.');
  }

  const response = await fetch(
    `/b/${encodeURIComponent(appId)}`,
    { cache: 'no-store' },
  );

  if (!response.ok) {
    throw new Error(
      `Unable to load form (${response.status}).`,
    );
  }

  const bundle: unknown = await response.json();

  return verifyBundle(bundle, trustedPublicKey);
}