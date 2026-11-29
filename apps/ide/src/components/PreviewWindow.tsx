import { useEffect, useRef, useState } from 'react';
import type { Control, Effect, FormIR, Session, UiEvent, Value } from '@vbe/ir';
import { createEngineSession } from '../engine';
import Window from './Window';
import MsgBoxDialog from './MsgBoxDialog';

type ControlView = {
  Text?: Value;
  Caption?: Value;
  Value?: Value;
  Visible?: Value;
  Enabled?: Value;
  nonce: number; // bumped only by a `set` effect, so it forces TextBox to re-sync
};

function initialView(ir: FormIR): Record<string, ControlView> {
  const view: Record<string, ControlView> = {};
  for (const c of ir.controls) view[c.id] = { Caption: c.label, nonce: 0 };
  return view;
}

function RunControl({
  control,
  view,
  onCommit,
  onClick,
}: {
  control: Control;
  view: ControlView | undefined;
  onCommit: (prop: 'Text' | 'Value', value: Value) => void;
  onClick: () => void;
}) {
  const enabled = view?.Enabled !== false;
  const caption = String(view?.Caption ?? control.label);

  switch (control.type) {
    case 'Label':
      return <div>{caption}</div>;
    case 'TextBox': {
      const text = String(view?.Text ?? '');
      if (control.input === 'long') {
        return (
          <textarea
            key={view?.nonce ?? 0}
            defaultValue={text}
            disabled={!enabled}
            required={control.required}
            maxLength={control.maxLength}
            onBlur={(e) => onCommit('Text', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onCommit('Text', (e.target as HTMLTextAreaElement).value);
            }}
          />
        );
      }
      return (
        <input
          key={view?.nonce ?? 0}
          type={control.input === 'number' ? 'number' : control.input === 'phone' ? 'tel' : 'text'}
          defaultValue={text}
          disabled={!enabled}
          required={control.required}
          maxLength={control.input === 'text' ? control.maxLength : undefined}
          min={control.input === 'number' ? control.min : undefined}
          max={control.input === 'number' ? control.max : undefined}
          onBlur={(e) => onCommit('Text', e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onCommit('Text', (e.target as HTMLInputElement).value);
          }}
        />
      );
    }
    case 'ListBox': {
      const items = control.items ?? [];
      return (
        <select
          value={String(view?.Text ?? '')}
          disabled={!enabled}
          required={control.required}
          size={Math.min(4, Math.max(1, items.length))}
          onChange={(e) => onCommit('Text', e.target.value)}
        >
          <option value="" />
          {items.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      );
    }
    case 'CheckBox':
      return (
        <label className="vb-run-checkbox">
          <input
            type="checkbox"
            checked={view?.Value === true}
            disabled={!enabled}
            onChange={(e) => onCommit('Value', e.target.checked)}
          />
          {caption}
        </label>
      );
    case 'CommandButton':
      return (
        <button type="button" className="vb-raised" style={{ width: '100%', height: '100%' }} disabled={!enabled} onClick={onClick}>
          {caption}
        </button>
      );
    default:
      return null;
  }
}

export default function PreviewWindow({ ir, onClose }: { ir: FormIR; onClose: () => void }) {
  const [view, setView] = useState<Record<string, ControlView>>(() => initialView(ir));
  const [error, setError] = useState<string | null>(null);
  const [msgboxQueue, setMsgboxQueue] = useState<string[]>([]);
  const [submitData, setSubmitData] = useState<Record<string, Value> | null>(null);
  const sessionRef = useRef<Session | null>(null);

  function applyEffects(effects: Effect[]) {
    for (const effect of effects) {
      if (effect.type === 'set') {
        setView((prev) => ({
          ...prev,
          [effect.id]: { ...prev[effect.id], [effect.prop]: effect.value, nonce: (prev[effect.id]?.nonce ?? 0) + 1 },
        }));
      } else if (effect.type === 'msgbox') {
        setMsgboxQueue((q) => [...q, effect.text]);
      } else if (effect.type === 'submit') {
        setSubmitData(effect.data);
      } else if (effect.type === 'error') {
        setError(effect.message);
      }
    }
  }

  useEffect(() => {
    let cancelled = false;
    createEngineSession(ir)
      .then((session) => {
        if (cancelled) return;
        sessionRef.current = session;
        applyEffects(session.start());
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
    return () => {
      cancelled = true;
    };
    // Runs once per mount; a fresh preview (fresh session) is a remount, not a re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function send(e: UiEvent) {
    const session = sessionRef.current;
    if (!session) return;
    setError(null);
    applyEffects(session.dispatch(e));
  }

  function commit(control: Control, prop: 'Text' | 'Value', value: Value) {
    // The engine sends no `set` effect echoing back what the person just
    // entered (docs/EVENTS.md 4.1) -- the channel already shows it. For the
    // controlled ListBox/CheckBox that means updating our own view first.
    setView((prev) => ({ ...prev, [control.id]: { ...prev[control.id], [prop]: value } }));
    send({ type: 'change', id: control.id, value });
  }

  return (
    <div className="vb-preview-backdrop">
      <Window title={`${ir.form.name} (Running)`} className="vb-preview-window" onClose={onClose}>
        {error && <div className="vb-error-banner">{error}</div>}
        <div className="vb-run-canvas">
          {ir.controls.map((control) => {
            const layout = ir.layout[control.id];
            if (!layout) return null;
            const v = view[control.id];
            if (v?.Visible === false) return null;
            return (
              <div
                key={control.id}
                className="vb-run-control"
                style={{ left: layout.x, top: layout.y, width: layout.w, height: layout.h }}
              >
                <RunControl
                  control={control}
                  view={v}
                  onCommit={(prop, value) => commit(control, prop, value)}
                  onClick={() => send({ type: 'click', id: control.id })}
                />
              </div>
            );
          })}
        </div>
      </Window>

      {msgboxQueue.length > 0 && (
        <MsgBoxDialog title="VB Everywhere" text={msgboxQueue[0]} onOk={() => setMsgboxQueue((q) => q.slice(1))} />
      )}
      {submitData && (
        <MsgBoxDialog title="Submitted" text="Thank you -- your entry was submitted." data={submitData} onOk={() => setSubmitData(null)} />
      )}
    </div>
  );
}
