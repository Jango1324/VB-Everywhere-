import { useEffect, useRef, useState } from 'react';
import { compile } from '@vbe/compiler';
import { useStore } from '../store';
import { appendStub, defaultEventFor, findHandlerLine, proceduresFor, type ProcedureEvent } from '../codegen';
import Window from './Window';

const LINE_HEIGHT = 16;

export type JumpTarget = { object: string; event: ProcedureEvent; nonce: number };

export default function CodeWindow({ jumpTo }: { jumpTo: JumpTarget | null }) {
  const { ir, codeDraft, codeErrors, dispatch } = useStore();
  const [text, setText] = useState(codeDraft);
  const [objectSel, setObjectSel] = useState(jumpTo?.object ?? 'Form');
  const [eventSel, setEventSel] = useState<ProcedureEvent>(jumpTo?.event ?? 'Load');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  // Live compile, debounced -- only a clean compile ever reaches ir.code
  // (store.tsx's 'setCode'); a broken draft just updates codeErrors.
  useEffect(() => {
    const handle = setTimeout(() => {
      dispatch({ type: 'setCode', source: text, compiled: compile(text, ir.controls) });
    }, 300);
    return () => clearTimeout(handle);
  }, [text, ir.controls, dispatch]);

  function positionCursor(line: number) {
    const el = textareaRef.current;
    if (!el) return;
    const lines = el.value.split('\n');
    const col = lines[line]?.length ?? 0;
    const offset = lines.slice(0, line).reduce((sum, l) => sum + l.length + 1, 0) + col;
    el.focus();
    el.setSelectionRange(offset, offset);
    el.scrollTop = Math.max(0, line * LINE_HEIGHT - el.clientHeight / 2);
    if (gutterRef.current) gutterRef.current.scrollTop = el.scrollTop;
  }

  // Shared by double-click (via the jumpTo prop) and the Object/Procedure
  // dropdowns: jump to the handler if it exists, else create the stub first.
  function openTarget(object: string, event: ProcedureEvent) {
    setObjectSel(object);
    setEventSel(event);
    setText((prev) => {
      const existingLine = findHandlerLine(prev, object, event);
      if (existingLine !== null) {
        requestAnimationFrame(() => positionCursor(existingLine + 1));
        return prev;
      }
      const { source, cursorLine } = appendStub(prev, object, event);
      requestAnimationFrame(() => positionCursor(cursorLine));
      return source;
    });
  }

  useEffect(() => {
    if (jumpTo) openTarget(jumpTo.object, jumpTo.event);
    // Only re-run when a new double-click comes in (jumpTo.nonce changes) --
    // not on every keystroke, which would fight the user's own typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo]);

  function onObjectChange(object: string) {
    if (object === 'Form') {
      openTarget('Form', 'Load');
      return;
    }
    const control = ir.controls.find((c) => c.id === object);
    openTarget(object, control ? defaultEventFor(control.type) : 'Click');
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart, selectionEnd, value } = el;
    setText(value.slice(0, selectionStart) + '    ' + value.slice(selectionEnd));
    requestAnimationFrame(() => el.setSelectionRange(selectionStart + 4, selectionStart + 4));
  }

  const selectedControl = ir.controls.find((c) => c.id === objectSel);
  const procedures: ProcedureEvent[] = objectSel === 'Form' ? ['Load'] : proceduresFor(selectedControl?.type ?? 'CommandButton');
  const lines = text.split('\n');

  return (
    <Window title={`${ir.form.name} (Code)`} className="vb-code-window">
      <div className="vb-code-toolbar">
        <select aria-label="Object" value={objectSel} onChange={(e) => onObjectChange(e.target.value)}>
          <option value="Form">{ir.form.name}</option>
          {ir.controls.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id}
            </option>
          ))}
        </select>
        <select aria-label="Procedure" value={eventSel} onChange={(e) => openTarget(objectSel, e.target.value as ProcedureEvent)}>
          {procedures.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <div className="vb-code-area vb-sunken">
        <div className="vb-code-gutter" ref={gutterRef}>
          {lines.map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          className="vb-code-textarea"
          value={text}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onScroll={(e) => {
            if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
          }}
        />
      </div>

      {codeErrors.length > 0 && (
        <div className="vb-code-errors">
          <div className="vb-code-errors-title">Compile Errors</div>
          <ul>
            {codeErrors.map((err, i) => (
              <li key={i} onClick={() => positionCursor(err.line - 1)}>
                {`Line ${err.line}, Col ${err.col}: ${err.message}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Window>
  );
}
