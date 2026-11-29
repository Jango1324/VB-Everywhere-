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

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function decodeBase64(value: string): Uint8Array {
  const decoded = atob(value);
  const bytes = new Uint8Array(decoded.length);

  for (let i = 0; i < decoded.length; i++) {
    bytes[i] = decoded.charCodeAt(i);
  }

  return bytes;
}

function encodeUtf8(value: string): Uint8Array {
  // ponytail: avoid requiring TextEncoder on older Android.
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

function validateForm(value: unknown): FormIR {
  // ponytail: basic client-side checks only.
  // Full schema validation remains on the trusted server.

  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !isRecord(value.form) ||
    typeof value.form.name !== 'string' ||
    typeof value.form.caption !== 'string' ||
    !Array.isArray(value.controls) ||
    !isRecord(value.layout)
  ) {
    throw new Error('Invalid FormIR.');
  }

  for (const control of value.controls) {
    if (
      !isRecord(control) ||
      typeof control.id !== 'string' ||
      typeof control.type !== 'string' ||
      typeof control.label !== 'string' ||
      typeof control.tabIndex !== 'number' ||
      !Number.isInteger(control.tabIndex)
    ) {
      throw new Error('Invalid form control.');
    }
  }

  // VB code is optional according to the frozen schema.
  if (value.code !== undefined) {
    if (
      !isRecord(value.code) ||
      typeof value.code.source !== 'string' ||
      !isRecord(value.code.ast) ||
      !Array.isArray(value.code.ast.globals) ||
      !Array.isArray(value.code.ast.handlers)
    ) {
      throw new Error('Invalid VB code.');
    }
  }

  return value as unknown as FormIR;
}

// /k/:appId (kiosk mode) and /a/:appId (web mode) serve the identical build --
// the two apps/server static routes point at the same dist/ -- so appId
// parsing is shared and only isWebMode() below tells the modes apart.
export function getAppId(): string | null {
  const match = window.location.pathname.match(
    /^\/[ka]\/([a-zA-Z0-9-]+)\/?$/,
  );

  if (match) {
    return match[1];
  }

  if (/^\/[ka]\//.test(window.location.pathname)) {
    throw new Error('Invalid kiosk application URL.');
  }

  return null;
}

export function isWebMode(): boolean {
  return window.location.pathname.startsWith('/a/');
}

export function verifyBundle(
  value: unknown,
  trustedPublicKey: string,
): FormIR {
  if (!isRecord(value)) {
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

  const trustedKey = trustedPublicKey.trim();

  if (!trustedKey) {
    throw new Error('Trusted signing key is not configured.');
  }

  if (bundle.publicKey !== trustedKey) {
    throw new Error('Untrusted bundle signing key.');
  }

  const publicKey = extractPublicKey(trustedKey);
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

  return validateForm(bundle.form);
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