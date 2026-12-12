import { useEffect, useRef, type RefObject } from 'react';

/**
 * Drag a slide-up panel down to close it. Works from the handle or title at any time, and from
 * anywhere else in the panel once its content is scrolled to the top. Lets go back if not far enough.
 */
export function useSwipeToClose(panel: RefObject<HTMLElement | null>, scrim: RefObject<HTMLElement | null>, onClose: () => void, grabOnly?: string) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let g: { y0: number; x0: number; t0: number; on: boolean; dy: number } | null = null;
    let closing = false;

    const scrolledAbove = (t: HTMLElement) => {
      for (let n: HTMLElement | null = t; n && n !== el.parentElement; n = n.parentElement) {
        if (n.scrollTop > 0 && n.scrollHeight > n.clientHeight + 1) return true;
      }
      return false;
    };
    const set = (dy: number, animate: boolean) => {
      el.style.transition = animate ? 'transform .2s cubic-bezier(.2,.8,.2,1)' : 'none';
      el.style.transform = dy ? `translateY(${dy}px)` : '';
      const s = scrim.current;
      if (s) {
        s.style.transition = animate ? 'opacity .2s ease' : 'none';
        s.style.opacity = dy ? String(Math.max(0, 1 - dy / Math.max(1, el.offsetHeight))) : '';
      }
    };

    const start = (e: TouchEvent) => {
      if (closing || e.touches.length !== 1) return;
      const t = e.target as HTMLElement;
      // A sheet open inside a panel handles its own drags.
      if (t.closest('.sheet-layer, .panel-layer') !== el.closest('.sheet-layer, .panel-layer')) return;
      // Some panels (cook mode) only drag from their top bar, so swiping through steps never closes them.
      if (grabOnly && !t.closest(grabOnly)) return;
      const grab = !!t.closest('.sheet__handle, .sheet__title, .sheet-grab');
      if (!grab && (t.closest('input, textarea, select, [data-no-swipe]') || scrolledAbove(t))) return;
      g = { y0: e.touches[0].clientY, x0: e.touches[0].clientX, t0: performance.now(), on: false, dy: 0 };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const dy = e.touches[0].clientY - g.y0;
      const dx = e.touches[0].clientX - g.x0;
      if (!g.on) {
        if (dy < -4 || (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy))) { g = null; return; }
        if (dy > 8) { g.on = true; g.y0 += 8; }
        else return;
      }
      e.preventDefault();
      g.dy = Math.max(0, e.touches[0].clientY - g.y0);
      set(g.dy, false);
    };
    const end = () => {
      if (!g) return;
      const { on, dy, t0 } = g;
      g = null;
      if (!on) return;
      const fast = dy / Math.max(1, performance.now() - t0) > 0.6 && dy > 40;
      if (dy > Math.max(110, el.offsetHeight * 0.25) || fast) {
        closing = true;
        set(el.offsetHeight + 40, true);
        window.setTimeout(() => close.current(), 190);
      } else {
        set(0, true);
      }
    };

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [panel, scrim, grabOnly]);
}
