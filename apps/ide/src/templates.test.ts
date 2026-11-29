import { describe, expect, it } from 'vitest';
import { compile } from '@vbe/compiler';
import { TEMPLATES, loadTemplate } from './templates';

describe('TEMPLATES', () => {
  it('lists clinic, school and foodbank with human captions', () => {
    expect(TEMPLATES.map((t) => t.key)).toEqual(['clinic', 'school', 'foodbank']);
    expect(TEMPLATES.map((t) => t.caption)).toEqual([
      'Clinic check-in',
      'School field-trip permission',
      'Food Bank Sign-Up',
    ]);
  });
});

describe('loadTemplate', () => {
  it.each(['clinic', 'school', 'foodbank'] as const)('loads %s as a FormIR with a unique control list', (key) => {
    const result = loadTemplate(key);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.ir.version).toBe(1);
    expect(result.ir.controls.length).toBeGreaterThan(0);

    const ids = result.ir.controls.map((c) => c.id.toLowerCase());
    expect(new Set(ids).size).toBe(ids.length);

    for (const control of result.ir.controls) {
      expect(result.ir.layout[control.id]).toBeDefined();
    }
  });

  it('produces code that compiles against its own control list', () => {
    for (const key of ['clinic', 'school', 'foodbank'] as const) {
      const result = loadTemplate(key);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.ir.code).toBeDefined();
      if (!result.ir.code) continue;

      expect(compile(result.ir.code.source, result.ir.controls)).toEqual({ ok: true, ast: result.ir.code.ast });
    }
  });

  it('gives clinic and school a CommandButton named cmdSubmit', () => {
    for (const key of ['clinic', 'school'] as const) {
      const result = loadTemplate(key);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.ir.controls.some((c) => c.id === 'cmdSubmit' && c.type === 'CommandButton')).toBe(true);
    }
  });
});
