// Validates incoming FormIR against the frozen JSON schema in @vbe/ir
// (docs/CONTRACTS.md section 1 / CLAUDE.md section 6.1). Imported by relative
// path, not the package specifier -- @vbe/ir's package.json only exports its
// "." entry (the TS types), not this JSON file.

import Ajv from 'ajv';
import formSchema from '../../../packages/ir/src/form.schema.json';

const ajv = new Ajv({ strict: true });
const validate = ajv.compile(formSchema);

export type ValidateFormResult = { valid: true } | { valid: false; error: string };

export function validateFormIR(body: unknown): ValidateFormResult {
  if (validate(body)) return { valid: true };
  return { valid: false, error: ajv.errorsText(validate.errors, { separator: '; ' }) };
}
