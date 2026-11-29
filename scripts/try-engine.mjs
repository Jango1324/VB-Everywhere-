#!/usr/bin/env node
// scripts/try-engine.mjs
// A tiny "try it" harness for Nathaniel's engine (packages/runtime).
// It only CALLS the engine from outside; it never changes engine code.
//
// Run from the repo root:
//   node scripts/try-engine.mjs                          -> built-in checks from docs/EVENTS.md section 10
//   node scripts/try-engine.mjs my-form.ir.json          -> start() + print effects for another form
//   node scripts/try-engine.mjs my-form.ir.json steps.json
//
// ENGINE=ref node scripts/try-engine.mjs  -> run the same scenarios against
// @vbe/runtime-ref (the reference implementation) instead of @vbe/runtime.
//
// ENGINE=adapter node scripts/try-engine.mjs -> run against @vbe/runtime-adapter,
// which adapts Nathaniel's real packages/runtime Engine to this contract. VB
// scenarios are expected to fail there (it doesn't interpret VB code).
//
// steps.json format (an array):
//   [ { "event": { "type": "change", "id": "txtName", "value": "Ana" } },
//     { "event": { "type": "click", "id": "cmdSubmit" }, "expectTypes": ["submit"] } ]
//   "expect"      = exact list of effects (deep compare)
//   "expectTypes" = just the effect types in order, e.g. ["msgbox"] (use when wording may differ)

import { readFileSync } from 'node:fs';
import { isDeepStrictEqual, inspect } from 'node:util';

// ---------- load the engine ----------
let runtime;
if (process.env.ENGINE === 'ref') {
  runtime = await import('@vbe/runtime-ref');
} else if (process.env.ENGINE === 'adapter') {
  runtime = await import('@vbe/runtime-adapter');
} else {
  try {
    runtime = await import('@vbe/runtime');
  } catch {
    runtime = await import(new URL('../packages/runtime/src/index.js', import.meta.url));
  }
}
const { createSession } = runtime;
if (typeof createSession !== 'function') {
  console.error('Could not find createSession() exported from packages/runtime/src/index.js');
  process.exit(1);
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const show = (x) => inspect(x, { depth: 6, colors: true, breakLength: 100 });

let passed = 0;
let failed = 0;

// Runs one scenario: start(), then each step's event, printing effects and checking expectations.
function runScenario(title, form, steps, opts) {
  console.log(`\n=== ${title} ===`);
  let session;
  try {
    session = createSession(form, opts);
  } catch (err) {
    console.log('  createSession THREW (it should never throw):', err);
    failed++;
    return;
  }

  const startEffects = safeCall(() => session.start(), 'start()');
  console.log('  start()  ->', show(startEffects));

  for (const step of steps) {
    const effects = safeCall(() => session.dispatch(step.event), `dispatch(${JSON.stringify(step.event)})`);
    let verdict = '';
    if (step.expect !== undefined) {
      verdict = isDeepStrictEqual(effects, step.expect) ? ' PASS' : ' FAIL';
    } else if (step.expectTypes !== undefined) {
      const types = Array.isArray(effects) ? effects.map((e) => e && e.type) : effects;
      verdict = isDeepStrictEqual(types, step.expectTypes) ? ' PASS' : ' FAIL';
    }
    if (verdict === ' PASS') passed++;
    if (verdict === ' FAIL') failed++;

    console.log(`  ${JSON.stringify(step.event)}`);
    console.log(`      -> ${show(effects)}${verdict}`);
    if (verdict === ' FAIL') {
      console.log('      expected:', show(step.expect ?? step.expectTypes));
    }
  }
  console.log('  state() ->', show(safeCall(() => session.state(), 'state()')));
}

// The engine should never throw; if it does, report it instead of crashing the script.
function safeCall(fn, label) {
  try {
    return fn();
  } catch (err) {
    failed++;
    return `THREW in ${label}: ${err && err.message ? err.message : err}`;
  }
}

// ---------- custom form / steps from the command line ----------
const [formArg, stepsArg] = process.argv.slice(2);
if (formArg) {
  const form = readJson(formArg);
  const steps = stepsArg ? readJson(stepsArg) : [];
  runScenario(`${formArg}${stepsArg ? ' + ' + stepsArg : ''}`, form, steps);
  summary();
}

// ---------- default: the checks from docs/EVENTS.md section 10 ----------
const foodbank = readJson('packages/ir/fixtures/foodbank.ir.json');

runScenario('Food bank: VB rules (EVENTS.md section 10)', foodbank, [
  { event: { type: 'click', id: 'cmdSubmit' },
    expect: [{ type: 'msgbox', text: 'Please enter your name.' }] },
  { event: { type: 'change', id: 'txtName', value: 'Ana' }, expect: [] },
  { event: { type: 'change', id: 'txtHouseholdSize', value: 'abc' }, expect: [] },
  { event: { type: 'click', id: 'cmdSubmit' },
    expect: [{ type: 'msgbox', text: 'Household size must be a number.' }] },
  { event: { type: 'change', id: 'txtHouseholdSize', value: '3' }, expect: [] },
  { event: { type: 'change', id: 'lstPickupDay', value: 'Wed' }, expect: [] },
  { event: { type: 'change', id: 'chkDelivery', value: true }, expect: [] },
  { event: { type: 'click', id: 'cmdSubmit' },
    expect: [{ type: 'submit', data: { txtName: 'Ana', txtHouseholdSize: '3', lstPickupDay: 'Wed', chkDelivery: true } }] },
  { event: { type: 'change', id: 'lstPickupDay', value: 'Thu' }, expectTypes: ['error'] },
]);

// Same form with NO VB code: the built-in checks (required, number, min/max) must do the work.
const noCode = structuredClone(foodbank);
delete noCode.code;
runScenario('Food bank without VB code: built-in checks', noCode, [
  { event: { type: 'click', id: 'cmdSubmit' }, expectTypes: ['msgbox'] },             // name is required
  { event: { type: 'change', id: 'txtName', value: 'Ana' }, expect: [] },
  { event: { type: 'change', id: 'txtHouseholdSize', value: '25' }, expect: [] },
  { event: { type: 'click', id: 'cmdSubmit' }, expectTypes: ['msgbox'] },             // 25 is over max 20
  { event: { type: 'change', id: 'txtHouseholdSize', value: '5' }, expect: [] },
  { event: { type: 'click', id: 'cmdSubmit' }, expectTypes: ['submit'] },
]);

// Error cases: never crash, always an error effect.
runScenario('Error cases', foodbank, [
  { event: { type: 'change', id: 'txtNme', value: 'x' }, expectTypes: ['error'] },     // unknown control
  { event: { type: 'change', id: 'cmdSubmit', value: 'x' }, expectTypes: ['error'] },  // can't change a button
  { event: { type: 'change', id: 'chkDelivery', value: 'yes' }, expectTypes: ['error'] }, // wrong value type
  { event: { type: 'change', id: 'TXTNAME', value: 'Bo' }, expect: [] },               // capitals don't matter
]);

// Endless loop: the step budget must stop it.
const loopForm = {
  version: 1,
  form: { name: 'Loop', caption: 'Endless loop test' },
  controls: [{ id: 'cmdGo', type: 'CommandButton', label: 'Go', tabIndex: 1 }],
  layout: {},
  code: {
    source: 'Private Sub cmdGo_Click()\n    Do While True\n    Loop\nEnd Sub\n',
    ast: {
      globals: [],
      handlers: [{
        control: 'cmdGo', event: 'Click', loc: { line: 1, col: 1 },
        body: [{
          kind: 'DoWhile', loc: { line: 2, col: 5 },
          cond: { kind: 'Bool', value: true, loc: { line: 2, col: 14 } },
          body: [],
        }],
      }],
    },
  },
};
runScenario('Step budget (endless loop)', loopForm, [
  { event: { type: 'click', id: 'cmdGo' }, expectTypes: ['error'] },
], { maxSteps: 1000 });

summary();

function summary() {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}