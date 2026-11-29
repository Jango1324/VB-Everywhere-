// The ONE place that decides which Session implementation the preview runs
// on. VITE_ENGINE = "ref" (default, @vbe/runtime-ref) | "adapter"
// (@vbe/runtime-adapter) | "mock" (@vbe/ir's mock). Callers never import a
// runtime package directly.

import type { CreateSession, FormIR, RestoreSession, Session } from '@vbe/ir';
import { mock } from '@vbe/ir';
import { createSession as refCreateSession, restoreSession as refRestoreSession } from '@vbe/runtime-ref';

type EngineModule = { createSession: CreateSession; restoreSession: RestoreSession };

function engineName(): 'ref' | 'adapter' | 'mock' {
  const v = import.meta.env.VITE_ENGINE;
  return v === 'adapter' || v === 'mock' ? v : 'ref';
}

// ponytail: @vbe/runtime-adapter doesn't exist yet (no teammate owns it) ->
// upgrade: once it wraps packages/runtime behind the Session contract, add
// it as a normal dependency and drop the @vite-ignore dynamic import.
async function loadAdapter(): Promise<EngineModule> {
  // Not a string literal on purpose: @vbe/runtime-adapter doesn't exist in
  // this repo yet, and a literal specifier would fail both tsc's module
  // resolution and Vite's build-time static analysis.
  const specifier = '@vbe/runtime-adapter';
  return import(/* @vite-ignore */ specifier);
}

async function engineFor(name: ReturnType<typeof engineName>): Promise<EngineModule> {
  if (name === 'mock') return mock;
  if (name === 'adapter') return loadAdapter();
  return { createSession: refCreateSession, restoreSession: refRestoreSession };
}

export async function createEngineSession(ir: FormIR, opts?: { maxSteps?: number }): Promise<Session> {
  const engine = await engineFor(engineName());
  return engine.createSession(ir, opts);
}

export async function restoreEngineSession(ir: FormIR, saved: string): Promise<Session> {
  const engine = await engineFor(engineName());
  return engine.restoreSession(ir, saved);
}
