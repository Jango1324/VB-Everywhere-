import { describe, expect, it } from 'vitest';
import type { FormIR } from '@vbe/ir';
import { compile } from '@vbe/compiler';
import { emptyForm, reducer, type State } from './store';
import { foodbankFixture } from './fixtures';

function initial(): State {
  return { ir: emptyForm(), selectedId: null, placing: null, appId: null, ownerKey: null, codeDraft: '', codeErrors: [] };
}

describe('store reducer', () => {
  it('place adds a control with a unique id and snapped layout', () => {
    const state = reducer(initial(), { type: 'place', controlType: 'TextBox', x: 13, y: 20 });

    expect(state.ir.controls).toHaveLength(1);
    const control = state.ir.controls[0];
    expect(control.id).toBe('txt1');
    expect(state.selectedId).toBe(control.id);
    expect(state.ir.layout[control.id]).toMatchObject({ x: 16, y: 24 });
  });

  it('place leaves appId alone, so a later Make still PUTs to the same app', () => {
    const state = reducer({ ...initial(), appId: 'app-123' }, { type: 'place', controlType: 'Label', x: 0, y: 0 });

    expect(state.appId).toBe('app-123');
  });

  it('place keeps control ids unique across types with the same prefix count', () => {
    let state = initial();
    state = reducer(state, { type: 'place', controlType: 'TextBox', x: 0, y: 0 });
    state = reducer(state, { type: 'place', controlType: 'TextBox', x: 0, y: 0 });

    expect(state.ir.controls.map((c) => c.id)).toEqual(['txt1', 'txt2']);
  });

  it('move updates layout x/y snapped to the grid, leaving w/h alone', () => {
    let state = reducer(initial(), { type: 'place', controlType: 'Label', x: 0, y: 0 });
    const id = state.ir.controls[0].id;
    const before = state.ir.layout[id];

    state = reducer(state, { type: 'move', id, x: 50, y: 51 });

    expect(state.ir.layout[id]).toEqual({ x: 48, y: 48, w: before.w, h: before.h });
  });

  it('select sets selectedId', () => {
    let state = reducer(initial(), { type: 'place', controlType: 'CheckBox', x: 0, y: 0 });
    const id = state.ir.controls[0].id;
    state = reducer(state, { type: 'select', id: null });
    expect(state.selectedId).toBeNull();

    state = reducer(state, { type: 'select', id });
    expect(state.selectedId).toBe(id);
  });

  it('delete removes the control, its layout entry, and clears selection if it was selected', () => {
    let state = reducer(initial(), { type: 'place', controlType: 'CommandButton', x: 0, y: 0 });
    const id = state.ir.controls[0].id;

    state = reducer(state, { type: 'delete', id });

    expect(state.ir.controls).toHaveLength(0);
    expect(state.ir.layout[id]).toBeUndefined();
    expect(state.selectedId).toBeNull();
  });

  it('setIr replaces the form wholesale, clears selection/placing, and sets the given appId (File > Open)', () => {
    const fixture: FormIR = {
      version: 1,
      form: { name: 'FoodBankSignup', caption: 'Food Bank Sign-Up' },
      controls: [{ id: 'txtName', type: 'TextBox', label: 'Your name', tabIndex: 1 }],
      layout: { txtName: { x: 20, y: 20, w: 240, h: 24 } },
    };

    let state: State = { ...initial(), selectedId: 'whatever', placing: 'Label', appId: 'old-id', ownerKey: 'old-key' };
    state = reducer(state, { type: 'setIr', ir: fixture, appId: 'restored-id', ownerKey: 'restored-key' });

    expect(state.ir).toBe(fixture);
    expect(state.selectedId).toBeNull();
    expect(state.placing).toBeNull();
    expect(state.appId).toBe('restored-id');
    expect(state.ownerKey).toBe('restored-key');
  });

  it('setIr with a null appId/ownerKey clears them (File > New)', () => {
    let state: State = { ...initial(), appId: 'old-id', ownerKey: 'old-key' };
    state = reducer(state, { type: 'setIr', ir: emptyForm(), appId: null, ownerKey: null });
    expect(state.appId).toBeNull();
    expect(state.ownerKey).toBeNull();
  });

  it('setAppId updates the appId and ownerKey, leaving the rest of the state alone', () => {
    let state = reducer(initial(), { type: 'place', controlType: 'TextBox', x: 0, y: 0 });
    state = reducer(state, { type: 'setAppId', appId: 'new-id', ownerKey: 'new-key' });

    expect(state.appId).toBe('new-id');
    expect(state.ownerKey).toBe('new-key');
    expect(state.ir.controls).toHaveLength(1);
  });

  it('setIr seeds codeDraft from the loaded form\'s code (File > Open shows existing code)', () => {
    const state = reducer(initial(), { type: 'setIr', ir: foodbankFixture, appId: 'a', ownerKey: 'k' });
    expect(state.codeDraft).toContain('cmdSubmit_Click');
    expect(state.codeErrors).toEqual([]);
  });

  it('setCode with a clean compile updates ir.code and clears errors', () => {
    const source = 'Private Sub cmdSubmit_Click()\n    Submit\nEnd Sub\n';
    const controls: FormIR['controls'] = [{ id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 1 }];
    let state: State = { ...initial(), ir: { ...emptyForm(), controls } };

    state = reducer(state, { type: 'setCode', source, compiled: compile(source, controls) });

    expect(state.codeErrors).toEqual([]);
    expect(state.codeDraft).toBe(source);
    expect(state.ir.code?.source).toBe(source);
    expect(state.ir.code?.ast.handlers).toHaveLength(1);
  });

  it('setCode with a compile error keeps the draft but leaves ir.code untouched', () => {
    const goodSource = 'Private Sub cmdSubmit_Click()\n    Submit\nEnd Sub\n';
    const controls: FormIR['controls'] = [{ id: 'cmdSubmit', type: 'CommandButton', label: 'Submit', tabIndex: 1 }];
    let state: State = { ...initial(), ir: { ...emptyForm(), controls } };
    state = reducer(state, { type: 'setCode', source: goodSource, compiled: compile(goodSource, controls) });

    const brokenSource = 'Private Sub cmdSubmit_Click()\n    If True\n    Submit\nEnd Sub\n';
    state = reducer(state, { type: 'setCode', source: brokenSource, compiled: compile(brokenSource, controls) });

    expect(state.codeErrors.length).toBeGreaterThan(0);
    expect(state.codeDraft).toBe(brokenSource);
    expect(state.ir.code?.source).toBe(goodSource);
  });
});
