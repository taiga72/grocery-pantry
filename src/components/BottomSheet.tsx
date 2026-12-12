import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useSwipeToClose } from '../lib/useSwipeToClose';

/** Modal bottom sheet (M3). Closes on scrim tap, Escape or a swipe down; focus moves in and is restored on close. */
export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const scrim = useRef<HTMLDivElement>(null);
  useSwipeToClose(ref, scrim, onClose);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus], input, button');
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]')].filter((x) => !x.hasAttribute('disabled'));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div className="sheet-layer">
      <div ref={scrim} className="sheet-scrim" aria-hidden="true" onClick={onClose} />
      <section ref={ref} className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span aria-hidden="true" className="sheet__handle" />
        <h1 id={titleId} className="sheet__title">{title}</h1>
        {children}
      </section>
    </div>
  );
}
