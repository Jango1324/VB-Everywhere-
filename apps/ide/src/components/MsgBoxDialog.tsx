import type { Value } from '@vbe/ir';
import Window from './Window';

// Shared VB6-style modal: a plain MsgBox (text + OK) or the "Submitted"
// dialog (data list + OK). Text/keys/values are rendered as React children,
// never innerHTML, so nothing from a VB MsgBox or submitted data can inject
// markup.
export default function MsgBoxDialog({
  title,
  text,
  data,
  onOk,
}: {
  title: string;
  text?: string;
  data?: Record<string, Value>;
  onOk: () => void;
}) {
  return (
    <div className="vb-dialog-backdrop">
      <Window title={title} className="vb-dialog">
        <div className="vb-dialog-body">
          {text && <p>{text}</p>}
          {data && (
            <ul className="vb-dialog-data">
              {Object.entries(data).map(([key, value]) => (
                <li key={key}>
                  {key}: {String(value)}
                </li>
              ))}
            </ul>
          )}
          <div className="vb-dialog-buttons">
            <button type="button" className="vb-raised" autoFocus onClick={onOk}>
              OK
            </button>
          </div>
        </div>
      </Window>
    </div>
  );
}
