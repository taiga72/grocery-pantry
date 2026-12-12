import { useEffect, useRef, useState } from 'react';
import { useHousehold } from '../data/HouseholdContext';
import { triggerRefresh } from '../lib/refresh';
import { Icon } from './Icon';

const READY = 70;
const MAX = 110;

/**
 * Pull down at the top of any screen to reload everything from the server.
 * Listens on the document, so every `.scroll` area gets it without changes.
 */
export function PullToRefresh() {
  const { reload } = useHousehold();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const g = useRef<{ y0: number; x0: number; el: HTMLElement; on: boolean; dist: number } | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    const start = (e: TouchEvent) => {
      if (busyRef.current || e.touches.length !== 1) return;
      const t = e.target as HTMLElement | null;
      if (!t || t.closest('.sheet-layer, .cook, .camera, .meal-row__grip, input, textarea, select')) return;
      const el = t.closest<HTMLElement>('.scroll');
      if (!el || el.scrollTop > 0) return;
      g.current = { y0: e.touches[0].clientY, x0: e.touches[0].clientX, el, on: false, dist: 0 };
    };
    const move = (e: TouchEvent) => {
      const s = g.current;
      if (!s) return;
      const dy = e.touches[0].clientY - s.y0;
      const dx = e.touches[0].clientX - s.x0;
      if (!s.on) {
        if (Math.abs(dx) > Math.abs(dy) || s.el.scrollTop > 0 || dy < -4) { g.current = null; return; }
        if (dy > 8) s.on = true;
      }
      if (!s.on) return;
      s.dist = Math.max(0, Math.min(MAX, (dy - 8) * 0.55));
      setPull(s.dist);
    };
    const end = () => {
      const s = g.current;
      g.current = null;
      if (!s?.on) return;
      if (s.dist >= READY) {
        busyRef.current = true;
        setBusy(true);
        setPull(READY);
        navigator.vibrate?.(8);
        triggerRefresh();
        const min = new Promise((r) => setTimeout(r, 700));
        void Promise.all([reload().catch(() => {}), min]).finally(() => {
          busyRef.current = false;
          setBusy(false);
          setPull(0);
        });
      } else {
        setPull(0);
      }
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: true });
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    };
  }, [reload]);

  if (!pull && !busy) return null;
  const ready = pull >= READY;
  return (
    <div className={`ptr${busy ? ' ptr--busy' : ''}${ready ? ' ptr--ready' : ''}`} style={{ transform: `translate(-50%, ${pull - 44}px)` }}
      role="status" aria-live="polite">
      <span className="ptr__icon" style={busy ? undefined : { transform: `rotate(${(pull / READY) * 270}deg)` }}>
        <Icon name="history" size={20} strokeWidth={2.4} />
      </span>
      <span className="visually-hidden">{busy ? 'Refreshing' : ready ? 'Release to refresh' : 'Pull to refresh'}</span>
    </div>
  );
}
