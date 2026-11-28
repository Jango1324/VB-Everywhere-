import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import schema from './form.schema.json';

const ajv = new Ajv({ strict: true });
const validate = ajv.compile(schema);

function loadFixture(name: string): unknown {
  const path = fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf-8'));
}

describe('FormIR JSON schema', () => {
  it('accepts the foodbank fixture', () => {
    const ok = validate(loadFixture('foodbank.ir.json'));
    expect(validate.errors).toBeNull();
    expect(ok).toBe(true);
  });

  it('rejects a form missing required fields', () => {
    const ok = validate({ version: 1, form: { name: 'x', caption: 'x' } });
    expect(ok).toBe(false);
  });
});
