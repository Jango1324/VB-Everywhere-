import { describe, expect, it } from 'vitest';
import type { FormIR } from '@vbe/ir';
import { fakeMakeApp } from './fakeServer';

function formWithName(name: string): FormIR {
  return { version: 1, form: { name, caption: name }, controls: [], layout: {} };
}

describe('fakeMakeApp', () => {
  it('returns an appId derived from the form name and kioskUrl/webUrl built from it', async () => {
    const result = await fakeMakeApp(formWithName('Food Bank'));
    expect(result.appId).toContain('food-bank');
    expect(result.kioskUrl).toContain(result.appId);
    expect(result.webUrl).toContain(result.appId);
  });

  it('rejects a blank form name like a real validation error would', async () => {
    await expect(fakeMakeApp(formWithName('   '))).rejects.toThrow('Form name is required.');
  });

  it('reuses a given appId instead of making a new one', async () => {
    const result = await fakeMakeApp(formWithName('Food Bank'), 'existing-app-id');
    expect(result.appId).toBe('existing-app-id');
    expect(result.kioskUrl).toContain('existing-app-id');
  });
});
