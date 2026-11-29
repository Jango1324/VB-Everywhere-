import { useEffect, useRef, useState } from 'react';

export type MenuItem = { label: string; onSelect?: () => void; disabled?: boolean };
export type Menu = { label: string; items: MenuItem[] };

// One dropdown menu bar for File / Run / Make / Help. Keyboard reachable:
// Enter/Space opens, Escape closes, items are real buttons.
//
// Closing must happen on an OUTSIDE mousedown (via a document listener), not
// on React onBlur: clicking a dropdown item first blurs the open menu
// button, and an onBlur-based close would unmount the dropdown before the
// item's own click ever fires.
export default function MenuBar({ menus }: { menus: Menu[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  function close() {
    setOpenIndex(null);
  }

  useEffect(() => {
    if (openIndex === null) return;
    function onOutsideMouseDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    }
    document.addEventListener('mousedown', onOutsideMouseDown);
    return () => document.removeEventListener('mousedown', onOutsideMouseDown);
  }, [openIndex]);

  return (
    <div className="vb-menubar" ref={rootRef}>
      {menus.map((menu, i) => (
        <div className="vb-menu-item" key={menu.label}>
          <button
            type="button"
            className={`vb-menu-button${openIndex === i ? ' open' : ''}`}
            aria-haspopup="menu"
            aria-expanded={openIndex === i}
            onClick={() => setOpenIndex(openIndex === i ? null : i)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') close();
            }}
          >
            {menu.label}
          </button>
          {openIndex === i && (
            <div className="vb-menu-dropdown vb-raised" role="menu">
              {menu.items.map((item) => (
                <button
                  type="button"
                  key={item.label}
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    close();
                    item.onSelect?.();
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
