import { useEffect } from 'react';
import Icon from './Icon';

// `side` slides the dialog in from the right, for longer forms.
export default function Modal({ title, description, onClose, children, footer, side = false }) {
  useEffect(() => {
    const onKeyDown = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 z-40 flex bg-overlay/45 ${side ? 'justify-end' : 'items-center justify-center p-4'}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex flex-col bg-dialog shadow-2xl ${
          side ? 'h-full w-full max-w-2xl' : 'max-h-[85vh] w-full max-w-md rounded-xl border border-border-overlay'
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold leading-tight">{title}</h2>
            {description && <p className="mt-1 text-sm text-foreground-lighter">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="focus-ring rounded-md p-1 text-foreground-lighter hover:bg-surface-200 hover:text-foreground cursor-pointer"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-3">{footer}</div>}
      </div>
    </div>
  );
}
