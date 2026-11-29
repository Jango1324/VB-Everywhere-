import type { Control, FormIR } from '@vbe/ir';
import { compile, type CompileError } from '@vbe/compiler';
import { foodbankFixture } from './fixtures';
import clinicVbf from '../../../templates/clinic.vbf?raw';
import schoolVbf from '../../../templates/school.vbf?raw';

export type TemplateKey = 'clinic' | 'school' | 'foodbank';
export type TemplateResult = { ok: true; ir: FormIR } | { ok: false; errors: string[] };

// clinic.vbf and school.vbf embed their control list as a `'`-commented JSON
// array right under the title comment (see packages/compiler/src/index.test.ts,
// which compiles these files unmodified -- the JSON block is itself legal VB
// comments, so it is kept as-is in code.source instead of stripped out).
function extractControls(raw: string): Control[] | null {
  const lines = raw.split('\n');
  const strip = (line: string) => line.replace(/^'\s?/, '').trim();
  const start = lines.findIndex((line) => strip(line) === '[');
  if (start === -1) return null;
  const end = lines.findIndex((line, i) => i > start && strip(line) === ']');
  if (end === -1) return null;
  return JSON.parse(lines.slice(start, end + 1).map((line) => line.replace(/^'\s?/, '')).join('\n')) as Control[];
}

function captionOf(raw: string): string {
  return (raw.split('\n', 1)[0] ?? '').replace(/^'\s*/, '').trim() || 'Untitled';
}

function nameFor(caption: string): string {
  const words = caption.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Form1';
}

function layoutFor(controls: Control[]): FormIR['layout'] {
  const layout: FormIR['layout'] = {};
  let y = 20;
  for (const c of [...controls].sort((a, b) => a.tabIndex - b.tabIndex)) {
    const h = c.type === 'ListBox' ? 60 : c.type === 'CommandButton' ? 28 : 24;
    const w = c.type === 'CommandButton' ? 100 : 240;
    layout[c.id] = { x: 20, y, w, h };
    y += h + 16;
  }
  return layout;
}

function fromVbf(raw: string): TemplateResult {
  const controls = extractControls(raw);
  if (!controls) return { ok: false, errors: ['Template is missing its control list.'] };

  const compiled = compile(raw, controls);
  if (!compiled.ok) {
    return { ok: false, errors: compiled.errors.map((e: CompileError) => `Line ${e.line}, Col ${e.col}: ${e.message}`) };
  }

  const caption = captionOf(raw);
  return {
    ok: true,
    ir: {
      version: 1,
      form: { name: nameFor(caption), caption },
      controls,
      layout: layoutFor(controls),
      code: { source: raw, ast: compiled.ast },
    },
  };
}

export const TEMPLATES: { key: TemplateKey; caption: string }[] = [
  { key: 'clinic', caption: captionOf(clinicVbf) },
  { key: 'school', caption: captionOf(schoolVbf) },
  // foodbank.vbf has no embedded control list -- it's byte-identical to
  // packages/ir/fixtures/foodbank.vbf, so reuse the already-verified fixture.
  { key: 'foodbank', caption: foodbankFixture.form.caption },
];

export function loadTemplate(key: TemplateKey): TemplateResult {
  switch (key) {
    case 'clinic':
      return fromVbf(clinicVbf);
    case 'school':
      return fromVbf(schoolVbf);
    case 'foodbank':
      return { ok: true, ir: foodbankFixture };
  }
}
