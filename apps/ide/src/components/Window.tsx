import type { ReactNode } from 'react';

// Shared VB6 "child window" chrome: navy titlebar + raised grey frame.
// Toolbox, the form designer and Properties all look like this.
export default function Window({
  title,
  className,
  onClose,
  children,
}: {
  title: string;
  className?: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <div className={`vb-window vb-raised ${className ?? ''}`}>
      <div className="vb-titlebar">
        <span>{title}</span>
        <span className="vb-titlebar-buttons">
          <span className="vb-raised">_</span>
          <span className="vb-raised">□</span>
          <span className="vb-raised" style={onClose ? { cursor: 'pointer' } : undefined} onClick={onClose}>
            ×
          </span>
        </span>
      </div>
      <div className="vb-window-body">{children}</div>
    </div>
  );
}
