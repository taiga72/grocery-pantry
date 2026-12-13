import type { Meal } from '../../data/types';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { ingredientState, useMealActions } from '../../data/meals';
import { clock, findTimers, parseSteps, shortDuration, stepsToNotes, type CookTimer } from '../../lib/cooking';
import { writeRecipeSteps } from '../../lib/scanApi';
import { useSwipeToClose } from '../../lib/useSwipeToClose';
import { errorText } from '../../lib/errors';

interface RunningTimer {
  id: string;
  step: number;
  label: string;
  total: number;
  /** Epoch ms when it rings; null while paused. */
  endsAt: number | null;
  /** Seconds left while paused. */
  left: number;
  rang: boolean;
}

type Page = { kind: 'prep' } | { kind: 'step'; n: number; text: string; timers: CookTimer[] } | { kind: 'done' } | { kind: 'none' };

/** Full-screen, step-by-step cooking: one big step at a time, timers found in the step text, screen kept awake. */
/** `fallback` is used when the meal isn't among the loaded weeks (an older dish or a saved recipe). */
export function CookMode({ mealId, fallback, onClose }: { mealId: string; fallback?: Meal; onClose: () => void }) {
  const { meals, items, entries } = useReadyHousehold();
  const mealActions = useMealActions();
  const snack = useSnackbar();
  const [written, setWritten] = useState<Meal | null>(null);
  const meal = written ?? meals.find((m) => m.id === mealId) ?? fallback;
  const { summary, steps } = useMemo(() => parseSteps(meal?.notes), [meal?.notes]);
  const pages = useMemo<Page[]>(() => {
    if (!meal) return [];
    if (!steps.length) return [{ kind: 'none' }];
    return [
      ...(meal.ingredients.length ? [{ kind: 'prep' } as Page] : []),
      ...steps.map((text, n) => ({ kind: 'step' as const, n, text, timers: findTimers(text) })),
      { kind: 'done' },
    ];
  }, [meal, steps]);
  const [at, setAt] = useState(0);
  const [timers, setTimers] = useState<RunningTimer[]>([]);
  const [now, setNow] = useState(Date.now());
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [showIngs, setShowIngs] = useState(false);
  const [writing, setWriting] = useState(false);
  const [dx, setDx] = useState(0);
  const audio = useRef<AudioContext | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const page = pages[Math.min(at, pages.length - 1)];
  const drawer = useRef<HTMLElement>(null);
  const drawerScrim = useRef<HTMLDivElement>(null);
  const closeDrawer = useCallback(() => setShowIngs(false), []);
  // Cook mode is a card that slides up; drag its top bar down (or tap ×) to close it.
  const cookScrim = useRef<HTMLDivElement>(null);
  useSwipeToClose(ref, cookScrim, onClose, '.cook__grab');
  const closeCard = useCallback(() => {
    const el = ref.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    el.style.transition = 'transform .22s cubic-bezier(.4,0,1,1)';
    el.style.transform = `translateY(${el.offsetHeight + 40}px)`;
    if (cookScrim.current) { cookScrim.current.style.transition = 'opacity .22s ease'; cookScrim.current.style.opacity = '0'; }
    window.setTimeout(onClose, 200);
  }, [onClose]);

  // Keep the screen on while cooking.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const get = async () => {
      try { lock = (await navigator.wakeLock?.request('screen')) ?? null; } catch { /* not allowed: fine */ }
    };
    const onVis = () => { if (document.visibilityState === 'visible') void get(); };
    void get();
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => {}); };
  }, []);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    document.body.classList.add('cooking');
    return () => { document.body.classList.remove('cooking'); prev?.focus?.({ preventScroll: true }); };
  }, []);

  const go = useCallback((n: number) => setAt((a) => Math.max(0, Math.min(pages.length - 1, a + n))), [pages.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (showIngs) setShowIngs(false); else onClose(); }
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go, onClose, showIngs]);

  // Tick while any timer runs; ring the ones that reach zero.
  const live = useRef(timers);
  live.current = timers;
  const running = timers.some((t) => t.endsAt && !t.rang);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const due = live.current.filter((x) => x.endsAt && !x.rang && x.endsAt <= t).map((x) => x.id);
      if (!due.length) return;
      ring();
      setTimers((ts) => ts.map((x) => (due.includes(x.id) ? { ...x, rang: true } : x)));
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);

  function ring() {
    navigator.vibrate?.([300, 120, 300, 120, 600]);
    const ctx = audio.current;
    if (!ctx) return;
    void ctx.resume();
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t0 = ctx.currentTime + i * 0.45;
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.4);
    }
  }

  function startTimer(step: number, t: CookTimer) {
    // Create the audio on a tap so phones allow the beep later.
    if (!audio.current && typeof AudioContext !== 'undefined') audio.current = new AudioContext();
    void audio.current?.resume();
    const id = `${step}-${t.label}`;
    setNow(Date.now());
    setTimers((ts) => [...ts.filter((x) => x.id !== id), { id, step, label: t.label, total: t.seconds, endsAt: Date.now() + t.seconds * 1000, left: t.seconds, rang: false }]);
  }
  const leftOf = (t: RunningTimer) => (t.endsAt ? Math.max(0, (t.endsAt - now) / 1000) : t.left);
  const pause = (t: RunningTimer) => setTimers((ts) => ts.map((x) => (x.id === t.id ? { ...x, endsAt: null, left: leftOf(t) } : x)));
  const resume = (t: RunningTimer) => { setNow(Date.now()); setTimers((ts) => ts.map((x) => (x.id === t.id ? { ...x, endsAt: Date.now() + x.left * 1000 } : x))); };
  const stop = (t: RunningTimer) => setTimers((ts) => ts.filter((x) => x.id !== t.id));
  useEffect(() => () => { void audio.current?.close().catch(() => {}); }, []);

  async function getSteps() {
    if (!meal) return;
    setWriting(true);
    try {
      const r = await writeRecipeSteps(meal.title, meal.ingredients.map((i) => i.name), meal.servings);
      const head = summary ?? (r.minutes ? `${Math.round(r.minutes)} min` : null);
      setWritten(await mealActions.saveMeal({ date: meal.date, title: meal.title, notes: stepsToNotes(head, r.steps), servings: meal.servings, ingredients: meal.ingredients }, meal));
      setAt(0);
    } catch (e) {
      snack(errorText(e));
    } finally {
      setWriting(false);
    }
  }

  // Swipe between steps.
  const swipe = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const down = (e: RPointerEvent) => { if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY, on: false }; };
  const move = (e: RPointerEvent) => {
    const s = swipe.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    if (!s.on && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(e.clientY - s.y)) s.on = true;
    if (s.on) setDx(mx);
  };
  const up = () => {
    const s = swipe.current;
    swipe.current = null;
    if (s?.on && Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
    setDx(0);
  };

  if (!meal) return null;
  const stepCount = steps.length;
  const stepTimers = (n: number) => timers.filter((t) => t.step === n);
  const elsewhere = timers.filter((t) => page?.kind !== 'step' || t.step !== page.n);
  const rang = timers.filter((t) => t.rang);

  return (
    <div className="panel-layer cook-layer">
    <div ref={cookScrim} className="sheet-scrim" aria-hidden="true" />
    <div ref={ref} className="cook" role="dialog" aria-modal="true" aria-label={`Cooking ${meal.title}`}>
      <span aria-hidden="true" className="cook__handle cook__grab" />
      <header className="cook__bar cook__grab">
        <button type="button" className="cook__round" aria-label="Stop cooking" onClick={() => closeCard()}><Icon name="close" size={22} /></button>
        <span className="cook__title">{meal.title}</span>
        {meal.ingredients.length > 0 ? (
          <button type="button" className="cook__round" aria-label="Ingredients" aria-expanded={showIngs} onClick={() => setShowIngs((v) => !v)}><Icon name="list" size={20} /></button>
        ) : <span style={{ width: 44 }} />}
      </header>

      {stepCount > 0 && (
        <div className="cook__progress" aria-hidden="true">
          {steps.map((_, i) => {
            const cur = page?.kind === 'step' ? page.n : page?.kind === 'done' ? stepCount : -1;
            return <i key={i} className={i < cur ? 'done' : i === cur ? 'on' : ''} />;
          })}
        </div>
      )}

      {rang.length > 0 && (
        <div className="cook__ring" role="alert">
          <Icon name="timer" size={22} />
          <span><b>Time's up</b>{rang.map((t) => ` · Step ${t.step + 1}, ${shortDuration(t.total)}`).join('')}</span>
          <button type="button" className="btn" onClick={() => setTimers((ts) => ts.filter((x) => !x.rang))}>OK</button>
        </div>
      )}

      <main className="cook__page" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={dx ? { transform: `translateX(${dx * 0.6}px)`, transition: 'none' } : undefined} key={at}>
        {page?.kind === 'none' && (
          <div className="cook__empty">
            <span className="cook__kicker">No steps yet</span>
            <p className="cook__text">{summary ?? `Kusina can write simple steps for ${meal.title}, with times for anything that needs a timer.`}</p>
            <button type="button" className="btn cook-start" disabled={writing} onClick={() => void getSteps()} data-autofocus>
              <Icon name="sparkle" size={18} />{writing ? 'Writing steps…' : 'Write the steps for me'}
            </button>
            <small className="cook__note">You can change them later in Edit.</small>
          </div>
        )}
        {page?.kind === 'prep' && (
          <>
            <span className="cook__kicker">Before you start{summary ? ` · ${summary}` : ''}</span>
            <h2 className="cook__text cook__text--head">Get everything out</h2>
            <ul className="cook__ings">
              {meal.ingredients.map((ing, i) => {
                const { state: s, via } = ingredientState(ing, items, entries);
                const on = ticked.has(i);
                return (
                  <li key={i}>
                    <button type="button" aria-pressed={on} onClick={() => setTicked((t) => { const n = new Set(t); if (on) n.delete(i); else n.add(i); return n; })}>
                      <span className="cook__tick" aria-hidden="true">{on && <Icon name="check" size={16} strokeWidth={3} />}</span>
                      <span>{ing.name}{ing.amount && <span className="cook__amount"> · {ing.amount}</span>}{via && <span className="cook__amount"> · {ing.use && ing.use.item_id === via.id ? `swap: ${ing.use.name.toLowerCase()}${ing.use.how ? ` (${ing.use.how.replace(/\.$/, '')})` : ''}` : `using ${via.name.toLowerCase()}`}</span>}</span>
                      {s === 'missing' && <small>Missing</small>}
                      {s === 'list' && <small>On your list</small>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {page?.kind === 'step' && (
          <>
            <span className="cook__kicker">Step {page.n + 1} of {stepCount}</span>
            <p className="cook__text">{page.text}</p>
            {page.timers.length > 0 && (
              <div className="cook__timers">
                {page.timers.map((t) => {
                  const r = stepTimers(page.n).find((x) => x.id === `${page.n}-${t.label}`);
                  if (!r) {
                    return (
                      <button key={t.label} type="button" className="cook-timer" onClick={() => startTimer(page.n, t)}>
                        <Icon name="timer" size={20} /><span>Start {shortDuration(t.seconds)} timer</span>
                      </button>
                    );
                  }
                  const left = leftOf(r);
                  return (
                    <div key={t.label} className={`cook-timer cook-timer--on${r.rang ? ' cook-timer--rang' : ''}`}
                      style={{ ['--pct' as string]: `${100 - (left / r.total) * 100}%` }}>
                      <span className="cook-timer__clock" aria-live="off">{r.rang ? 'Done' : clock(left)}</span>
                      {!r.rang && (r.endsAt
                        ? <button type="button" aria-label="Pause timer" onClick={() => pause(r)}><Icon name="pause" size={18} /></button>
                        : <button type="button" aria-label="Resume timer" onClick={() => resume(r)}><Icon name="play" size={16} /></button>)}
                      <button type="button" aria-label={r.rang ? 'Clear timer' : 'Cancel timer'} onClick={() => stop(r)}><Icon name="close" size={18} /></button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
        {page?.kind === 'done' && (
          <div className="cook__empty">
            <span className="cook__kicker">All steps done</span>
            <h2 className="cook__text cook__text--head">Enjoy your {meal.title.toLowerCase()}</h2>
            <button type="button" className="btn cook-start" onClick={() => closeCard()} data-autofocus><Icon name="check" size={18} />Done</button>
          </div>
        )}
      </main>

      {elsewhere.length > 0 && (
        <div className="cook__tray" aria-label="Running timers">
          {elsewhere.map((t) => (
            <button key={t.id} type="button" className={`cook-chip${t.rang ? ' cook-chip--rang' : ''}`}
              onClick={() => setAt(pages.findIndex((p) => p.kind === 'step' && p.n === t.step))}>
              <Icon name="timer" size={16} />Step {t.step + 1} · {t.rang ? 'Done' : clock(leftOf(t))}
            </button>
          ))}
        </div>
      )}

      {page?.kind !== 'none' && (
        <footer className="cook__foot">
          <button type="button" className="cook__round cook__round--big" aria-label="Previous step" disabled={at === 0} onClick={() => go(-1)}><Icon name="back" size={22} /></button>
          {page?.kind !== 'done' && (
            <button type="button" className="btn cook-next" onClick={() => go(1)} data-autofocus>
              {page?.kind === 'prep' ? 'Start step 1' : page?.kind === 'step' && page.n === stepCount - 1 ? 'Finish' : 'Next step'}
              <Icon name="next" size={20} />
            </button>
          )}
        </footer>
      )}

      {showIngs && (
        <div className="cook__drawer-layer">
          <div ref={drawerScrim} className="sheet-scrim" aria-hidden="true" onClick={closeDrawer} />
          <CookDrawer panel={drawer} scrim={drawerScrim} onClose={closeDrawer} />
          <section ref={drawer} className="cook__drawer" aria-label="Ingredients">
            <span className="sheet__handle" aria-hidden="true" />
            <h3>Ingredients</h3>
            <ul>
              {meal.ingredients.map((ing, i) => <li key={i}>{ing.name}{ing.amount && <span className="cook__amount"> · {ing.amount}</span>}{ing.use?.name && <span className="cook__amount"> · swap: {ing.use.name.toLowerCase()}</span>}</li>)}
            </ul>
            <button type="button" className="btn tonal" onClick={() => setShowIngs(false)}>Back to step</button>
          </section>
        </div>
      )}
    </div>
    </div>
  );
}

/** Hooks swipe-down onto the ingredients drawer only while it's open. */
function CookDrawer({ panel, scrim, onClose }: { panel: React.RefObject<HTMLElement | null>; scrim: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  useSwipeToClose(panel, scrim, onClose);
  return null;
}
