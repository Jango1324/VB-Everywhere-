import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { dashboardUrl, type MakeAppResult } from '../server';
import Window from './Window';

const QR_SIZE = 140;

export type MakeKind = 'web' | 'phone' | 'kiosk';

// Shared by the localhost warning: a bundle URL only works on this machine
// until the server sets PUBLIC_BASE_URL (CLAUDE.md section 6.5).
export function isLocalHost(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export default function MakeResultDialog({
  kind,
  result,
  ownerKey,
  onOk,
}: {
  kind: MakeKind;
  result: MakeAppResult;
  ownerKey: string | null;
  onOk: () => void;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (kind !== 'kiosk') return;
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
  }, [kind, result.kioskUrl]);

  function copyUrl() {
    navigator.clipboard.writeText(result.webUrl).then(
      () => setCopied(true),
      () => {},
    );
  }

  return (
    <div className="vb-dialog-backdrop">
      <Window title="Make Complete" className="vb-dialog vb-make-result-dialog">
        <div className="vb-dialog-body">
          {kind === 'web' && (
            <>
              <p className="vb-make-heading">Web App Ready</p>
              <input
                className="vb-sunken vb-make-url"
                type="text"
                value={result.webUrl}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="vb-make-actions">
                <button type="button" className="vb-raised" onClick={copyUrl}>
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <a href={result.webUrl} target="_blank" rel="noreferrer" className="vb-raised vb-make-open-button">
                  Open
                </a>
              </div>
              {isLocalHost(result.webUrl) && (
                <p className="vb-make-warning">Only works on this computer. Set PUBLIC_BASE_URL on the server to share it.</p>
              )}
            </>
          )}

          {kind === 'phone' &&
            (result.phoneNumber ? (
              <>
                <div className="vb-sunken vb-make-phone">{result.phoneNumber}</div>
                <p className="vb-make-caption">Callers answer with their keypad</p>
              </>
            ) : (
              <p className="vb-make-caption">Phone line not set up yet (server has no PHONE_NUMBER)</p>
            ))}

          {kind === 'kiosk' && (
            <>
              <div className="vb-make-qr-row">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`QR code for ${result.kioskUrl}`} width={QR_SIZE} height={QR_SIZE} />
                ) : (
                  <div className="vb-sunken vb-make-qr-placeholder" style={{ width: QR_SIZE, height: QR_SIZE }} />
                )}
                <span className="vb-ctl-text vb-make-url-small">{result.kioskUrl}</span>
                <span className="vb-ctl-text">Scan with any old phone</span>
              </div>
              {isLocalHost(result.kioskUrl) && (
                <p className="vb-make-warning">Only works on this computer. Set PUBLIC_BASE_URL on the server to share it.</p>
              )}
            </>
          )}

          <p className="vb-make-appid">App ID: {result.appId}</p>
          <p className="vb-make-appid">
            <a href={dashboardUrl(result.appId, ownerKey)} target="_blank" rel="noreferrer">
              Dashboard
            </a>
          </p>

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
