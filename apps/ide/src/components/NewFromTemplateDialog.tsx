import { useState } from 'react';
import type { FormIR } from '@vbe/ir';
import Window from './Window';
import { TEMPLATES, loadTemplate, type TemplateKey } from '../templates';

// File > New from template...: a VB6-style "Open" list. Picking a template
// and loading it hands back a fresh FormIR for the caller to load as a new,
// unsaved form (no appId/ownerKey -- that's the caller's job, see App.tsx).
export default function NewFromTemplateDialog({
  onLoad,
  onCancel,
}: {
  onLoad: (ir: FormIR) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState<TemplateKey>(TEMPLATES[0].key);
  const [errors, setErrors] = useState<string[] | null>(null);

  function load() {
    const result = loadTemplate(selected);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    onLoad(result.ir);
  }

  return (
    <div className="vb-dialog-backdrop">
      <Window title="New From Template" className="vb-dialog vb-template-dialog" onClose={onCancel}>
        <div className="vb-dialog-body">
          <div className="vb-sunken vb-template-list" role="listbox" aria-label="Templates">
            {TEMPLATES.map((t) => (
              <div
                key={t.key}
                role="option"
                aria-selected={selected === t.key}
                className={`vb-template-item${selected === t.key ? ' selected' : ''}`}
                onClick={() => {
                  setSelected(t.key);
                  setErrors(null);
                }}
                onDoubleClick={load}
              >
                {t.caption}
              </div>
            ))}
          </div>

          {errors && (
            <div className="vb-error-row vb-template-errors">
              <span className="vb-error-icon">!</span>
              <ul className="vb-dialog-data">
                {errors.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="vb-dialog-buttons">
            <button type="button" className="vb-raised" autoFocus onClick={load}>
              Open
            </button>
            <button type="button" className="vb-raised" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      </Window>
    </div>
  );
}
