import Window from './Window';

// VB6-style "Compiling..." progress dialog -- shown for the lifetime of the
// POST /api/apps request, no close button (it ends when the request ends).
export default function CompilingDialog({ label }: { label: string }) {
  return (
    <div className="vb-dialog-backdrop">
      <Window title="VB Everywhere" className="vb-dialog">
        <div className="vb-dialog-body">
          <p>{label}</p>
          <div className="vb-sunken vb-progress-track">
            <div className="vb-progress-bar" />
          </div>
        </div>
      </Window>
    </div>
  );
}
