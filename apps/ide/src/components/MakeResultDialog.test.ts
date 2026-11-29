import { describe, expect, it } from 'vitest';
import { isLocalHost } from './MakeResultDialog';

describe('isLocalHost', () => {
  it('flags localhost URLs', () => {
    expect(isLocalHost('http://localhost:5173/b/food-bank')).toBe(true);
  });

  it('flags 127.0.0.1 URLs', () => {
    expect(isLocalHost('http://127.0.0.1:5173/b/food-bank')).toBe(true);
  });

  it('does not flag a public host', () => {
    expect(isLocalHost('https://vbe.example.com/b/food-bank')).toBe(false);
  });

  it('treats an unparseable URL as not local', () => {
    expect(isLocalHost('not a url')).toBe(false);
  });
});
