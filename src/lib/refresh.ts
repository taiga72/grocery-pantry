import { useEffect, useState } from 'react';

/** Pull-to-refresh signal: screens that fetch their own data re-fetch when it fires. */
const EVENT = 'kusina-refresh';

export function triggerRefresh() {
  window.dispatchEvent(new Event(EVENT));
}

/** A number that goes up on every refresh; add it to a fetch effect's dependencies. */
export function useRefreshTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return tick;
}
