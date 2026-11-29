import { describe, expect, it } from 'vitest';
import type { FormIR } from '@vbe/ir';
import { fakeMakeApp } from './fakeServer';

function formWithName(name: string): FormIR {
  return { version: 1, form: { name, caption: name }, controls: [], layout: {} };
}

describe('fakeMakeApp', () => {
  it('returns an appId derived from the form name and a kioskUrl built from it', async () => {
    const result = await fakeMakeApp(formWithName('Food Bank'));
    expect(result.appId).toContain('food-bank');
    expect(result.kioskUrl).toContain(result.appId);
  });

  it('rejects a blank form name like a real validation error would', async () => {
    await expect(fakeMakeApp(formWithName('   '))).rejects.toThrow('Form name is required.');
  });
});
