import { createContext, useCallback, useContext, useRef, type ReactNode } from 'react';
import { useSwipeToClose } from '../lib/useSwipeToClose';

/**
 * A tall card that slides up over the page you were on (Pantry, Your dishes). Drag it down,
 * tap the dimmed page, or press Done to close it.
 */
const PanelClose = createContext<(() => void) | null>(null);

/** Inside a panel: closes it with a slide down. Null when the page is shown on its own. */
export const usePanelClose = () => useContext(PanelClose);

export function Panel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  useSwipeToClose(ref, scrim, onClose);

  const close = useCallback(() => {
    const el = ref.current;
    if (closing.current) return;
    closing.current = true;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    el.style.transition = 'transform .22s cubic-bezier(.4,0,1,1)';
    el.style.transform = `translateY(${el.offsetHeight + 40}px)`;
    if (scrim.current) { scrim.current.style.transition = 'opacity .22s ease'; scrim.current.style.opacity = '0'; }
    window.setTimeout(onClose, 200);
  }, [onClose]);

  return (
    <div className="panel-layer">
      <div ref={scrim} className="sheet-scrim" aria-hidden="true" onClick={close} />
      <section ref={ref} className="panel" role="dialog" aria-modal="true" aria-label={label}>
        <span aria-hidden="true" className="sheet__handle panel__handle" />
        <PanelClose.Provider value={close}>{children}</PanelClose.Provider>
      </section>
    </div>
  );
}
