import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { MakeAppResult } from '../server';
import Window from './Window';

const QR_SIZE = 140;

export default function MakeResultDialog({ result, onOk }: { result: MakeAppResult; onOk: () => void }) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setQrDataUrl(null);
    QRCode.toDataURL(result.kioskUrl, { margin: 1, width: QR_SIZE })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [result.kioskUrl]);

  return (
    <div className="vb-dialog-backdrop">
      <Window title="Make Complete" className="vb-dialog vb-make-result-dialog">
        <div className="vb-dialog-body">
          <div className="vb-make-row">
            <span>Web app:</span>
            <a href={result.kioskUrl} target="_blank" rel="noreferrer" className="vb-raised vb-make-open-button">
              Open
            </a>
          </div>

          <div className="vb-sunken vb-make-phone">{result.phoneNumber ?? 'Phone line not configured'}</div>

          <div className="vb-make-qr-row">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR code for ${result.kioskUrl}`} width={QR_SIZE} height={QR_SIZE} />
            ) : (
              <div className="vb-sunken vb-make-qr-placeholder" style={{ width: QR_SIZE, height: QR_SIZE }} />
            )}
            <span className="vb-ctl-text">Scan for Kiosk</span>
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
