import Window from './Window';

// VB6-style error dialog: shared by compile errors (one line per error) and
// server errors (one line, the message) from the Make menu.
export default function MakeErrorDialog({
  title,
  lines,
  onOk,
}: {
  title: string;
  lines: string[];
  onOk: () => void;
}) {
  return (
    <div className="vb-dialog-backdrop">
      <Window title={title} className="vb-dialog">
        <div className="vb-dialog-body">
          <div className="vb-error-row">
            <span className="vb-error-icon">!</span>
            <ul className="vb-dialog-data">
              {lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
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
