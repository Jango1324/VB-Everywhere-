import type { FormIR } from '@vbe/ir';
import foodbankJson from '../../../packages/ir/fixtures/foodbank.ir.json';

// JSON imports type as plain string/number literals, not our unions -- cast
// through the fixture's known shape instead of re-validating it here.
export const foodbankFixture = foodbankJson as unknown as FormIR;

export function withoutCode(ir: FormIR): FormIR {
  const { code: _code, ...rest } = ir;
  return rest;
}
