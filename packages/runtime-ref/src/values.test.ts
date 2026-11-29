import { describe, expect, it } from 'vitest';
import { isNumericString, toBool, toNum, toStr } from './values';

describe('values', () => {
  it('isNumericString accepts ints, decimals, signs; rejects blank/garbage', () => {
    expect(isNumericString('3')).toBe(true);
    expect(isNumericString('-3.5')).toBe(true);
    expect(isNumericString('  7  ')).toBe(true);
    expect(isNumericString('')).toBe(false);
    expect(isNumericString('abc')).toBe(false);
  });

  it('toNum parses a leading numeric prefix like VB Val(), else 0', () => {
    expect(toNum('42')).toBe(42);
    expect(toNum('3abc')).toBe(3);
    expect(toNum('abc')).toBe(0);
    expect(toNum(true)).toBe(1);
  });

  it('toStr renders booleans the VB way', () => {
    expect(toStr(true)).toBe('True');
    expect(toStr(false)).toBe('False');
    expect(toStr(3)).toBe('3');
  });

  it('toBool treats non-empty strings and non-zero numbers as true', () => {
    expect(toBool('')).toBe(false);
    expect(toBool('x')).toBe(true);
    expect(toBool(0)).toBe(false);
    expect(toBool(1)).toBe(true);
  });
});
