import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Entrance animations play once per page per app launch. The first visit to a page sets
 * html[data-intro] (CSS animations hang off it) and tells hooks like useCountUp to animate;
 * coming back to a page you've already seen shows it at once.
 */
const seen = new Set<string>();
const IntroContext = createContext(false);

export function Intro({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // Keyed so each page gets its own decision (routes share this component type, so React would reuse it).
  return <IntroFor key={pathname} pathname={pathname}>{children}</IntroFor>;
}

function IntroFor({ pathname, children }: { pathname: string; children: ReactNode }) {
  const [first] = useState(() => !seen.has(pathname));
  useLayoutEffect(() => {
    seen.add(pathname);
    const el = document.documentElement;
    if (first && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.dataset.intro = '';
    else delete el.dataset.intro;
  }, [first, pathname]);
  return <IntroContext.Provider value={first}>{children}</IntroContext.Provider>;
}

/** True while this is the page's first visit since the app opened. */
export function useIntro(): boolean {
  return useContext(IntroContext) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
