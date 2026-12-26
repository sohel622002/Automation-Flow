import { useEffect, useRef, useState } from 'react';
import api, { isBrowserMode } from '../lib/api';

export default function BrowserViewSlot() {
  const ref = useRef(null);
  const [zoomPct, setZoomPct] = useState(100);

  useEffect(() => {
    const el = ref.current;
    if (!el || !api) return;

    const updateBounds = () => {
      const rect = el.getBoundingClientRect();
      api.browserView.setBounds({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
      });
    };

    updateBounds();
    api.browserView.getZoom().then((factor) => setZoomPct(Math.round(factor * 100)));

    const resizeObserver = new ResizeObserver(updateBounds);
    resizeObserver.observe(el);
    window.addEventListener('resize', updateBounds);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateBounds);
      api.browserView.hide();
    };
  }, []);

  async function zoomIn() {
    const factor = await api.browserView.zoomIn();
    setZoomPct(Math.round(factor * 100));
  }

  async function zoomOut() {
    const factor = await api.browserView.zoomOut();
    setZoomPct(Math.round(factor * 100));
  }

  async function zoomReset() {
    const factor = await api.browserView.zoomReset();
    setZoomPct(Math.round(factor * 100));
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-alternative">
      {/* The native BrowserView is a separate compositor layer stacked ABOVE this
          page's DOM, so this toolbar must occupy its own space above the view's
          bounds rather than being absolutely positioned over it. */}
      <div className="flex h-10 shrink-0 items-center justify-end gap-0.5 border-b border-border bg-surface-100 px-2">
        <span className="mr-auto pl-1 text-[13px] font-semibold">Website</span>
        <button
          type="button"
          onClick={zoomOut}
          aria-label="Zoom out"
          className="focus-ring flex h-7 w-7 items-center justify-center text-foreground-light hover:bg-overlay-hover hover:text-foreground cursor-pointer"
        >
          &minus;
        </button>
        <button
          type="button"
          onClick={zoomReset}
          title="Reset zoom"
          className="focus-ring flex h-7 min-w-11 items-center justify-center px-1 font-mono text-xs text-foreground-light hover:bg-overlay-hover hover:text-foreground cursor-pointer"
        >
          {zoomPct}%
        </button>
        <button
          type="button"
          onClick={zoomIn}
          aria-label="Zoom in"
          className="focus-ring flex h-7 w-7 items-center justify-center text-foreground-light hover:bg-overlay-hover hover:text-foreground cursor-pointer"
        >
          +
        </button>
      </div>
      <div ref={ref} className="min-h-0 flex-1">
        {isBrowserMode && (
          <p className="flex h-full items-center justify-center p-6 text-center text-sm text-foreground-light">
            Development mode: the website is open in the separate Electron window. Do your part there, then continue
            the run here.
          </p>
        )}
      </div>
    </div>
  );
}
