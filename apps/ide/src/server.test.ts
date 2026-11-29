import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormIR } from '@vbe/ir';
import { makeApp } from './server';

const ir: FormIR = { version: 1, form: { name: 'Food Bank', caption: 'Food Bank' }, controls: [], layout: {} };

afterEach(() => {
  vi.unstubAllGlobals();
  delete (import.meta.env as Record<string, unknown>).VITE_FAKE_SERVER;
  delete (import.meta.env as Record<string, unknown>).VITE_API_URL;
});

describe('makeApp', () => {
  it('posts the FormIR to VITE_API_URL and returns the parsed result', async () => {
    import.meta.env.VITE_API_URL = 'http://example.test';
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ appId: 'a1', kioskUrl: 'http://example.test/k/a1', webUrl: 'http://example.test/a/a1', phoneNumber: null }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeApp(ir);

    expect(fetchMock).toHaveBeenCalledWith('http://example.test/api/apps', expect.objectContaining({ method: 'POST' }));
    expect(result).toEqual({ appId: 'a1', kioskUrl: 'http://example.test/k/a1', webUrl: 'http://example.test/a/a1', phoneNumber: null });
  });

  it('throws the server-provided error message on a non-ok response', async () => {
    import.meta.env.VITE_API_URL = 'http://example.test';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Form name is required.' }), { status: 400 })));

    await expect(makeApp(ir)).rejects.toThrow('Form name is required.');
  });

  it('throws a friendly message when the server cannot be reached', async () => {
    import.meta.env.VITE_API_URL = 'http://example.test';
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));

    await expect(makeApp(ir)).rejects.toThrow('Could not reach the server');
  });

  it('PUTs to the existing appId when one is given', async () => {
    import.meta.env.VITE_API_URL = 'http://example.test';
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ appId: 'a1', kioskUrl: 'http://example.test/k/a1', webUrl: 'http://example.test/a/a1', phoneNumber: null }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeApp(ir, 'a1');

    expect(fetchMock).toHaveBeenCalledWith('http://example.test/api/apps/a1', expect.objectContaining({ method: 'PUT' }));
    expect(result).toEqual({ appId: 'a1', kioskUrl: 'http://example.test/k/a1', webUrl: 'http://example.test/a/a1', phoneNumber: null });
  });

  it('falls back to POST when the given appId 404s (server db was reset)', async () => {
    import.meta.env.VITE_API_URL = 'http://example.test';
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'PUT') return new Response(JSON.stringify({ error: 'app not found' }), { status: 404 });
      return new Response(JSON.stringify({ appId: 'a2', kioskUrl: 'http://example.test/b/a2', phoneNumber: null }), { status: 201 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeApp(ir, 'stale-id');

    expect(fetchMock).toHaveBeenCalledWith('http://example.test/api/apps/stale-id', expect.objectContaining({ method: 'PUT' }));
    expect(fetchMock).toHaveBeenCalledWith('http://example.test/api/apps', expect.objectContaining({ method: 'POST' }));
    expect(result.appId).toBe('a2');
  });

  it('routes to the fake server when VITE_FAKE_SERVER is set, without calling fetch', async () => {
    import.meta.env.VITE_FAKE_SERVER = 'true';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await makeApp(ir);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.appId).toContain('food-bank');
  });
});
