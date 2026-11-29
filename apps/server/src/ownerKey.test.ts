import { describe, expect, it } from 'vitest';
import { generateOwnerKey, hashOwnerKey, ownerKeyMatches } from './ownerKey.ts';

describe('generateOwnerKey', () => {
  it('returns a random base64url string, different each call', () => {
    const a = generateOwnerKey();
    const b = generateOwnerKey();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe('ownerKeyMatches', () => {
  it('matches a key against its own hash', () => {
    const key = generateOwnerKey();
    expect(ownerKeyMatches(key, hashOwnerKey(key))).toBe(true);
  });

  it('rejects a wrong key', () => {
    const key = generateOwnerKey();
    expect(ownerKeyMatches('wrong-key', hashOwnerKey(key))).toBe(false);
  });

  it('rejects when no key is given', () => {
    expect(ownerKeyMatches(undefined, hashOwnerKey('x'))).toBe(false);
  });

  it('rejects when there is no stored hash (app never claimed)', () => {
    expect(ownerKeyMatches('anything', null)).toBe(false);
  });
});
