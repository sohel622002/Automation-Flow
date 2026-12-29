import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';

// The "⋮" menu of a table row. It is fixed to the window, so the table's scroll
// frame cannot cut it off, and it closes as soon as anything moves under it.
export default function RowMenu({ items }) {
  const [at, setAt] = useState(null); // { top | bottom, right } while open
  const button = useRef(null);
  const menu = useRef(null);

  useEffect(() => {
    if (!at) return;
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type === 'mousedown' && (menu.current?.contains(e.target) || button.current?.contains(e.target))) return;
      setAt(null);
    };
    const events = ['mousedown', 'keydown', 'resize', 'scroll'];
    events.forEach((name) => window.addEventListener(name, close, true));
    return () => events.forEach((name) => window.removeEventListener(name, close, true));
  }, [at]);

  function toggle() {
    if (at) return setAt(null);
    const box = button.current.getBoundingClientRect();
    const right = window.innerWidth - box.right;
    // Opens upwards near the bottom of the window.
    const below = window.innerHeight - box.bottom > items.length * 36 + 24;
    setAt(below ? { top: box.bottom + 4, right } : { bottom: window.innerHeight - box.top + 4, right });
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={!!at}
        className="focus-ring flex h-7 w-7 items-center justify-center rounded-md text-foreground-lighter hover:bg-surface-300 hover:text-foreground cursor-pointer"
      >
        <Icon name="more" className="h-4 w-4 stroke-[2.6]" />
      </button>
      {/* Placed on the body, above every row. */}
      {at && createPortal(
        <div
          ref={menu}
          role="menu"
          data-no-toggle
          style={at}
          className="fixed z-50 min-w-40 rounded-lg border border-border-overlay bg-dialog p-1 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setAt(null);
                item.onSelect();
              }}
              className={`focus-inset flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                item.danger ? 'text-destructive-500 hover:bg-destructive-200' : 'text-foreground hover:bg-surface-200'
              }`}
            >
              <Icon name={item.icon} />
              {item.label}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
