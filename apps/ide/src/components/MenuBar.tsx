import { useState } from 'react';

export type MenuItem = { label: string; onSelect?: () => void; disabled?: boolean };
export type Menu = { label: string; items: MenuItem[] };

// One dropdown menu bar for File / Run / Make / Help. Keyboard reachable:
// Enter/Space opens, Escape closes, items are real buttons.
export default function MenuBar({ menus }: { menus: Menu[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  function close() {
    setOpenIndex(null);
  }

  return (
    <div className="vb-menubar" onBlur={close}>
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
