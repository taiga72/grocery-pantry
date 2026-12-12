import { useEffect, useRef, useState } from 'react';
import { useIntro } from './intro';

/** Counts a number up from 0 when it first arrives, on a page's first visit only. */
export function useCountUp(target: number | null, ms = 1200): number | null {
  const intro = useIntro();
  const [shown, setShown] = useState<number | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (target == null || !intro) return;
    if (started.current) { setShown(target); return; }
    started.current = true;
    const t0 = performance.now();
    let f = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setShown(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) f = requestAnimationFrame(step);
    };
    f = requestAnimationFrame(step);
    return () => cancelAnimationFrame(f);
  }, [target, ms, intro]);
  return intro ? (shown ?? (target == null ? null : 0)) : target;
}
