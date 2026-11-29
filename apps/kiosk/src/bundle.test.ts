import { afterEach, describe, expect, it, vi } from 'vitest';
import nacl from 'tweetnacl';
import { getAppId, isWebMode, verifyBundle } from './bundle';

import fixture from '../../../packages/ir/fixtures/foodbank.ir.json';

const SPKI_PREFIX = [
  0x30, 0x2a, 0x30, 0x05,
  0x06, 0x03, 0x2b, 0x65,
  0x70, 0x03, 0x21, 0x00,
];

// Deterministic test-only keys.
// Never use these keys for deployment.
const keys = nacl.sign.keyPair.fromSeed(
  new Uint8Array(32).fill(1),
);

const attackerKeys = nacl.sign.keyPair.fromSeed(
  new Uint8Array(32).fill(2),
);

function base64(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

function exportPublicKey(
  publicKey: Uint8Array,
): string {
  const der = new Uint8Array(44);

  der.set(SPKI_PREFIX, 0);
  der.set(publicKey, 12);

  return base64(der);
}

const trustedPublicKey = exportPublicKey(
  keys.publicKey,
);

function signForm(
  form: unknown,
  keyPair = keys,
) {
  const message = new TextEncoder().encode(
    JSON.stringify(form),
  );

  const signature = nacl.sign.detached(
    message,
    keyPair.secretKey,
  );

  return {
    form,
    signature: base64(signature),
    publicKey: exportPublicKey(keyPair.publicKey),
  };
}

describe('Signed kiosk bundles', () => {
  it('accepts a valid signed food-bank form', () => {
    const bundle = signForm(fixture);

    expect(
      verifyBundle(bundle, trustedPublicKey),
    ).toEqual(fixture);
  });

  it('accepts a form without optional VB code', () => {
    const form = {
      version: 1,
      form: {
        name: 'Form1',
        caption: 'Form1',
      },
      controls: [],
      layout: {},
    };

    expect(
      verifyBundle(
        signForm(form),
        trustedPublicKey,
      ),
    ).toEqual(form);
  });

  it('accepts correctly signed Unicode text', () => {
    const form = {
      ...fixture,
      form: {
        ...fixture.form,
        caption: 'Bienvenue — Қазақша',
      },
    };

    expect(
      verifyBundle(
        signForm(form),
        trustedPublicKey,
      ),
    ).toEqual(form);
  });

  it('rejects a tampered form', () => {
    const bundle = signForm(fixture);

    const tampered = {
      ...bundle,
      form: {
        ...fixture,
        form: {
          ...fixture.form,
          caption: 'Modified form',
        },
      },
    };

    expect(() =>
      verifyBundle(tampered, trustedPublicKey),
    ).toThrow('Bundle signature verification failed.');
  });

  it('rejects a bundle signed by an untrusted key', () => {
    const bundle = signForm(
      fixture,
      attackerKeys,
    );

    expect(() =>
      verifyBundle(bundle, trustedPublicKey),
    ).toThrow('Untrusted bundle signing key.');
  });

  it('rejects a missing trusted key', () => {
    expect(() =>
      verifyBundle(signForm(fixture), ''),
    ).toThrow('Trusted signing key is not configured.');
  });

  it('rejects a malformed signature', () => {
    const bundle = {
      ...signForm(fixture),
      signature: 'AAAA',
    };

    expect(() =>
      verifyBundle(bundle, trustedPublicKey),
    ).toThrow('Invalid signature length.');
  });

  it('rejects incomplete bundles', () => {
    expect(() =>
      verifyBundle(
        { form: fixture },
        trustedPublicKey,
      ),
    ).toThrow('Incomplete signed bundle.');
  });

  it('rejects an invalid FormIR version', () => {
    const invalid = {
      ...fixture,
      version: 99,
    };

    expect(() =>
      verifyBundle(
        signForm(invalid),
        trustedPublicKey,
      ),
    ).toThrow('Invalid FormIR.');
  });

  it('rejects malformed controls', () => {
    const invalid = {
      ...fixture,
      controls: [{}],
    };

    expect(() =>
      verifyBundle(
        signForm(invalid),
        trustedPublicKey,
      ),
    ).toThrow('Invalid form control.');
  });

  it('rejects malformed optional VB code', () => {
    const invalid = {
      ...fixture,
      code: {
        source: '',
        ast: null,
      },
    };

    expect(() =>
      verifyBundle(
        signForm(invalid),
        trustedPublicKey,
      ),
    ).toThrow('Invalid VB code.');
  });

  it('rejects an invalid bundle object', () => {
    expect(() =>
      verifyBundle(null, trustedPublicKey),
    ).toThrow('Invalid signed bundle.');
  });
});

function stubPathname(pathname: string): void {
  vi.stubGlobal('window', { location: { pathname } });
}

describe('getAppId / isWebMode (web vs. kiosk mode from the URL)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the appId from a kiosk URL', () => {
    stubPathname('/k/food-bank-123');
    expect(getAppId()).toBe('food-bank-123');
    expect(isWebMode()).toBe(false);
  });

  it('reads the same appId from a web URL', () => {
    stubPathname('/a/food-bank-123');
    expect(getAppId()).toBe('food-bank-123');
    expect(isWebMode()).toBe(true);
  });

  it('rejects a malformed kiosk/web URL', () => {
    stubPathname('/k/');
    expect(() => getAppId()).toThrow('Invalid kiosk application URL.');
  });

  it('returns null for an unrelated path', () => {
    stubPathname('/');
    expect(getAppId()).toBeNull();
    expect(isWebMode()).toBe(false);
  });
});
