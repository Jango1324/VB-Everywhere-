import { useEffect, useRef } from 'react';
import type { Control } from '@vbe/ir';
import { GRID, useStore } from '../store';
import Window from './Window';

// Keeps a dragged control's whole box inside the canvas, snapped so the
// clamp survives the reducer's own snap(x)/snap(y) without pushing back out.
export function clampToCanvas(x: number, y: number, w: number, h: number, canvasW: number, canvasH: number) {
  const maxX = Math.max(0, Math.floor((canvasW - w) / GRID) * GRID);
  const maxY = Math.max(0, Math.floor((canvasH - h) / GRID) * GRID);
  return { x: Math.min(Math.max(0, x), maxX), y: Math.min(Math.max(0, y), maxY) };
}

// Every control renders as a plain, non-interactive visual (no real
// <button>/<input>) -- a native disabled form element eats its own mouse
// events, which made CommandButton/CheckBox unselectable and greyed out in
// design mode. The wrapper div (below) owns all mouse handling instead.
function ControlBody({ control }: { control: Control }) {
  switch (control.type) {
    case 'Label':
      return <div className="vb-ctl-text">{control.label}</div>;
    case 'TextBox':
      return (
        <div className="vb-sunken vb-ctl-textbox" style={{ width: '100%', height: '100%' }}>
          <span className="vb-ctl-placeholder vb-ctl-text">{control.label}</span>
        </div>
      );
    case 'ListBox':
      return (
        <div className="vb-sunken" style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
          {(control.items ?? []).map((item) => (
            <div className="vb-ctl-text" key={item}>
              {item}
            </div>
          ))}
        </div>
      );
    case 'CheckBox':
      return (
        <div className="vb-ctl-checkbox">
          <div className="vb-sunken vb-checkbox-box" />
          <span className="vb-ctl-text">{control.label}</span>
        </div>
      );
    case 'CommandButton':
      return (
        <div className="vb-raised vb-ctl-button">
          <span className="vb-ctl-text">{control.label}</span>
        </div>
      );
    default:
      return null;
  }
}

const HANDLE_POINTS: [number, number][] = [
  [0, 0],
  [0.5, 0],
  [1, 0],
  [0, 0.5],
  [1, 0.5],
  [0, 1],
  [0.5, 1],
  [1, 1],
];

function SelectionHandles({ w, h }: { w: number; h: number }) {
  return (
    <>
      {HANDLE_POINTS.map(([fx, fy]) => (
        <div key={`${fx}-${fy}`} className="vb-handle" style={{ left: fx * w - 3, top: fy * h - 3 }} />
      ))}
    </>
  );
}

export default function FormWindow({
  onOpenControl,
  onOpenForm,
}: {
  onOpenControl: (control: Control) => void;
  onOpenForm: () => void;
}) {
  const { ir, selectedId, placing, dispatch } = useStore();
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    function onMove(e: MouseEvent) {
      const drag = dragRef.current;
      if (!drag || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const layout = ir.layout[drag.id];
      if (!layout) return;
      const { x, y } = clampToCanvas(
        e.clientX - rect.left - drag.offsetX,
        e.clientY - rect.top - drag.offsetY,
        layout.w,
        layout.h,
        rect.width,
        rect.height,
      );
      dispatch({ type: 'move', id: drag.id, x, y });
    }
    function onUp() {
      dragRef.current = null;
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dispatch, ir]);

  function onCanvasClick(e: React.MouseEvent) {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (placing) {
      dispatch({ type: 'place', controlType: placing, x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else {
      dispatch({ type: 'select', id: null });
    }
  }

  function onControlMouseDown(e: React.MouseEvent, control: Control) {
    e.stopPropagation();
    dispatch({ type: 'select', id: control.id });
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const layout = ir.layout[control.id];
    dragRef.current = {
      id: control.id,
      offsetX: e.clientX - rect.left - layout.x,
      offsetY: e.clientY - rect.top - layout.y,
    };
  }

  return (
    <Window title={`${ir.form.name} (Form)`} className="vb-form-window">
      <div className="vb-canvas" ref={canvasRef} onClick={onCanvasClick} onDoubleClick={onOpenForm}>
        {ir.controls.map((control) => {
          const layout = ir.layout[control.id];
          if (!layout) return null;
          const selected = selectedId === control.id;
          return (
            <div
              key={control.id}
              title={control.id}
              className={`vb-control${selected ? ' selected' : ''}`}
              style={{ left: layout.x, top: layout.y, width: layout.w, height: layout.h }}
              onMouseDown={(e) => onControlMouseDown(e, control)}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onOpenControl(control);
              }}
            >
              <div className="vb-ctl-inner">
                <ControlBody control={control} />
              </div>
              {selected && <SelectionHandles w={layout.w} h={layout.h} />}
            </div>
          );
        })}
      </div>
    </Window>
  );
}
