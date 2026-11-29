import type { Control } from '@vbe/ir';
import { useStore } from '../store';
import Window from './Window';

export default function PropertiesPanel() {
  const { ir, selectedId, dispatch } = useStore();
  const control = ir.controls.find((c) => c.id === selectedId);

  if (!control) {
    return (
      <Window title="Properties" className="vb-properties">
        <div className="vb-empty">(no selection)</div>
      </Window>
    );
  }

  const controlId = control.id;
  function update(patch: Partial<Control>) {
    dispatch({ type: 'update', id: controlId, patch });
  }

  return (
    <Window title={`Properties - ${control.id}`} className="vb-properties">
      <div className="vb-prop-row">
        <label htmlFor="prop-id">(Name)</label>
        <input
          id="prop-id"
          key={control.id}
          type="text"
          defaultValue={control.id}
          onBlur={(e) => dispatch({ type: 'rename', id: control.id, newId: e.target.value })}
        />
      </div>
      <div className="vb-prop-row">
        <label htmlFor="prop-label">Caption</label>
        <input id="prop-label" type="text" value={control.label} onChange={(e) => update({ label: e.target.value })} />
      </div>
      <div className="vb-prop-row">
        <label htmlFor="prop-tabindex">TabIndex</label>
        <input
          id="prop-tabindex"
          type="number"
          value={control.tabIndex}
          onChange={(e) => update({ tabIndex: Number(e.target.value) })}
        />
      </div>

      {(control.type === 'TextBox' || control.type === 'ListBox' || control.type === 'CheckBox') && (
        <div className="vb-prop-row">
          <label htmlFor="prop-required">Required</label>
          <input
            id="prop-required"
            type="checkbox"
            checked={control.required ?? false}
            onChange={(e) => update({ required: e.target.checked })}
          />
        </div>
      )}

      {control.type === 'TextBox' && (
        <>
          <div className="vb-prop-row">
            <label htmlFor="prop-input">Input</label>
            <select
              id="prop-input"
              value={control.input ?? 'text'}
              onChange={(e) => update({ input: e.target.value as Control['input'] })}
            >
              <option value="text">text</option>
              <option value="long">long</option>
              <option value="number">number</option>
              <option value="phone">phone</option>
            </select>
          </div>
          {control.input === 'number' && (
            <>
              <div className="vb-prop-row">
                <label htmlFor="prop-min">Min</label>
                <input
                  id="prop-min"
                  type="number"
                  value={control.min ?? ''}
                  onChange={(e) => update({ min: e.target.value === '' ? undefined : Number(e.target.value) })}
                />
              </div>
              <div className="vb-prop-row">
                <label htmlFor="prop-max">Max</label>
                <input
                  id="prop-max"
                  type="number"
                  value={control.max ?? ''}
                  onChange={(e) => update({ max: e.target.value === '' ? undefined : Number(e.target.value) })}
                />
              </div>
            </>
          )}
          {(control.input === 'text' || control.input === 'long') && (
            <div className="vb-prop-row">
              <label htmlFor="prop-maxlength">MaxLength</label>
              <input
                id="prop-maxlength"
                type="number"
                value={control.maxLength ?? ''}
                onChange={(e) => update({ maxLength: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </div>
          )}
        </>
      )}

      {control.type === 'ListBox' && (
        <div className="vb-prop-row">
          <label htmlFor="prop-items">Items</label>
          <textarea
            id="prop-items"
            rows={4}
            value={(control.items ?? []).join('\n')}
            onChange={(e) => update({ items: e.target.value.split('\n') })}
          />
        </div>
      )}
    </Window>
  );
}
