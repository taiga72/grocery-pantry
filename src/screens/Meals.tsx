import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { PantryButton } from '../components/PantryButton';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useReadyHousehold } from '../data/HouseholdContext';
import { addDays, dayKey, dayLabel, mealOn, readinessLine, shortReadiness, useMealActions, weekDays, weekStart } from '../data/meals';
import type { Item, ListEntry, Meal } from '../data/types';
import { parseSteps } from '../lib/cooking';
import { formatQty } from '../lib/format';
import { CookMode } from './meals/CookMode';
import { MealDetailsSheet } from './meals/MealDetailsSheet';
import { MealIdeas } from './meals/MealIdeas';
import { MealSheet, type MealPreset } from './meals/MealSheet';
import { MoveMealSheet } from './meals/MoveMealSheet';

export function Meals() {
  const { meals, items, entries } = useReadyHousehold();
  const mealActions = useMealActions();
  const snack = useSnackbar();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const today = dayKey(new Date());
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') ?? '') ? params.get('day')! : today;
  const days = weekDays(selected);
  const [editing, setEditing] = useState<{ day: string; meal?: Meal; preset?: MealPreset } | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [cooking, setCooking] = useState<string | null>(null);
  const [enter, setEnter] = useState<'next' | 'prev' | null>(null);
  const [moving, setMoving] = useState<Meal | null>(null);
  const [busy, setBusy] = useState(false);

  const meal = mealOn(meals, selected);
  // This week in calendar order from today; days already gone fold into "Earlier this week".
  const { upcoming, earlier } = useMemo(() => {
    const rows = [...days].sort().map((d) => ({ day: d, meal: mealOn(meals, d) }));
    return { upcoming: rows.filter((r) => r.day >= today), earlier: rows.filter((r) => r.day < today) };
  }, [days, meals, today]);

  const select = (day: string, from?: 'next' | 'prev') => {
    setEnter(from ?? null);
    setParams(day === today ? {} : { day }, { replace: true });
  };

  // A scrollable run of days: two weeks back to eight weeks ahead, stretched to reach the selected day.
  const stripDays = useMemo(() => {
    const ws = weekStart(today);
    let start = addDays(ws, -14);
    let end = addDays(ws, 8 * 7 - 1);
    const sel = weekStart(selected);
    if (sel < start) start = sel;
    if (addDays(sel, 6) > end) end = addDays(sel, 6);
    const out: string[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
    return out;
  }, [today, selected]);
  const stripRef = useRef<HTMLDivElement>(null);
  const firstCenter = useRef(true);
  useEffect(() => {
    const strip = stripRef.current;
    const el = strip?.querySelector<HTMLElement>(`[data-day="${selected}"]`);
    if (!strip || !el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({ left: el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2, behavior: firstCenter.current || reduce ? 'auto' : 'smooth' });
    firstCenter.current = false;
  }, [selected, stripDays]);
  const [stripMonth, setStripMonth] = useState(selected);
  const onStripScroll = () => {
    const strip = stripRef.current;
    if (!strip) return;
    const mid = strip.scrollLeft + strip.clientWidth / 2;
    const el = [...strip.querySelectorAll<HTMLElement>('[data-day]')].find((b) => b.offsetLeft + b.offsetWidth > mid);
    if (el?.dataset.day && el.dataset.day.slice(0, 7) !== stripMonth.slice(0, 7)) setStripMonth(el.dataset.day);
  };
  useEffect(() => setStripMonth(selected), [selected]);

  // Swipe the day card left or right for the next or previous day.
  const swipe = useRef<{ x: number; y: number; on: boolean; moved: boolean } | null>(null);
  const [swipeDx, setSwipeDx] = useState(0);
  const swipeDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    swipe.current = { x: e.clientX, y: e.clientY, on: false, moved: false };
  };
  const swipeMove = (e: RPointerEvent) => {
    const sw = swipe.current;
    if (!sw) return;
    const mx = e.clientX - sw.x;
    if (!sw.on && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(e.clientY - sw.y) * 1.2) { sw.on = true; sw.moved = true; }
    if (sw.on) setSwipeDx(mx);
  };
  const swipeUp = () => {
    const sw = swipe.current;
    if (!sw) return;
    swipe.current = sw.moved ? { ...sw, on: false } : null;
    if (sw.on && Math.abs(swipeDx) > 56) select(addDays(selected, swipeDx < 0 ? 1 : -1), swipeDx < 0 ? 'next' : 'prev');
    setSwipeDx(0);
  };
  // A swipe that ends on a button must not also press it.
  const swallowClick = (e: React.MouseEvent) => {
    if (swipe.current?.moved) { e.preventDefault(); e.stopPropagation(); }
    swipe.current = null;
  };

  async function run(fn: () => Promise<string | null>) {
    setBusy(true);
    try {
      const msg = await fn();
      if (msg) snack(msg);
    } catch (e) {
      snack(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // Latest values for handlers that outlive a render (drag loop, Undo).
  const live = useRef({ meals, mealActions });
  live.current = { meals, mealActions };

  async function moveTo(m: Meal, day: string) {
    const from = m.date;
    if (day === from) return;
    const other = mealOn(meals, day);
    try {
      await mealActions.swapDays(m, day);
    } catch (e) {
      snack(e instanceof Error ? e.message : String(e));
      return;
    }
    const where = dayLabel(day, day.slice(0, 7) === from.slice(0, 7) && Math.abs(Date.parse(day) - Date.parse(from)) < 7 * 86_400_000 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' });
    snack(other ? `${m.title} swapped with ${other.title}.` : `${m.title} moved to ${where}.`, {
      action: {
        label: 'Undo',
        onClick: () => {
          const now = live.current.meals.find((x) => x.id === m.id);
          if (now) void live.current.mealActions.swapDays(now, from).catch((e) => snack(e instanceof Error ? e.message : String(e)));
        },
      },
    });
  }

  // Hold a dish for the move menu.
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const endPress = () => { if (press.current) window.clearTimeout(press.current.timer); };
  const startPress = (e: RPointerEvent, m: Meal | undefined) => {
    if (!m || (e.pointerType === 'mouse' && e.button !== 0)) return;
    endPress();
    const p = { x: e.clientX, y: e.clientY, fired: false, timer: 0 };
    p.timer = window.setTimeout(() => { p.fired = true; navigator.vibrate?.(12); setMoving(m); }, 480);
    press.current = p;
  };
  const movePress = (e: RPointerEvent) => {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) endPress();
  };

  // Drag the grip onto another day to swap the two dishes.
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowEls = useRef(new Map<string, HTMLDivElement>());
  const [drag, setDrag] = useState<{ meal: Meal; from: string; dy: number; over: string | null } | null>(null);
  const dragRef = useRef<{ meal: Meal; from: string; x0: number; y0: number; s0: number; y: number; active: boolean; raf: number; over: string | null } | null>(null);
  const dropDays = useMemo(() => new Set(upcoming.map((r) => r.day)), [upcoming]);

  function frame() {
    const d = dragRef.current;
    const sc = scrollRef.current;
    if (!d || !d.active || !sc) return;
    const box = sc.getBoundingClientRect();
    if (d.y < box.top + 80) sc.scrollTop -= Math.ceil((box.top + 80 - d.y) / 8);
    else if (d.y > box.bottom - 150) sc.scrollTop += Math.ceil((d.y - (box.bottom - 150)) / 8);
    let over: string | null = null;
    for (const [day, el] of rowEls.current) {
      if (!dropDays.has(day)) continue;
      const r = el.getBoundingClientRect();
      if (d.y >= r.top && d.y < r.bottom) over = day;
    }
    d.over = over;
    setDrag({ meal: d.meal, from: d.from, dy: d.y - d.y0 + (sc.scrollTop - d.s0), over });
    d.raf = requestAnimationFrame(frame);
  }
  useEffect(() => () => { if (dragRef.current) cancelAnimationFrame(dragRef.current.raf); endPress(); }, []);

  const gripDown = (e: RPointerEvent<HTMLButtonElement>, m: Meal, day: string) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { meal: m, from: day, x0: e.clientX, y0: e.clientY, s0: scrollRef.current?.scrollTop ?? 0, y: e.clientY, active: false, raf: 0, over: null };
  };
  const gripMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    d.y = e.clientY;
    if (!d.active && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) {
      d.active = true;
      navigator.vibrate?.(8);
      d.raf = requestAnimationFrame(frame);
    }
  };
  const gripUp = (cancel: boolean) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    const over = d.over;
    setDrag(null);
    if (!d.active) { if (!cancel) setMoving(d.meal); return; }
    if (!cancel && over && over !== d.from) void moveTo(d.meal, over);
  };

  const mealRow = ({ day, meal: m }: { day: string; meal: Meal | undefined }) => {
    const lifted = drag && drag.from === day;
    const target = drag && drag.over === day && drag.from !== day;
    return (
      <div key={day} ref={(el) => { if (el) rowEls.current.set(day, el); else rowEls.current.delete(day); }}
        className={`meal-row${m?.status === 'done' || day < today ? ' meal-row--past' : ''}${day === selected ? ' meal-row--on' : ''}${lifted ? ' meal-row--lifted' : ''}${target ? ' meal-row--target' : ''}`}
        style={lifted ? { transform: `translateY(${drag.dy}px)` } : undefined}>
        <button type="button" className="meal-row__main" aria-current={day === selected ? 'date' : undefined}
          onClick={() => { if (press.current?.fired) { press.current = null; return; } select(day); }}
          onPointerDown={(e) => startPress(e, m)} onPointerMove={movePress} onPointerUp={endPress} onPointerCancel={endPress} onPointerLeave={endPress}
          onContextMenu={(e) => { if (m) { e.preventDefault(); endPress(); setMoving(m); } }}>
          <span className="meal-row__day">{day === today ? 'Today' : dayLabel(day, { weekday: 'short', day: 'numeric' })}</span>
          <span className="meal-row__text">
            <span>{m ? m.title : 'Nothing planned'}</span>
            {target ? (
              <small className="meal-row__drop">{m ? `Swap with ${drag.meal.title}` : `Move ${drag.meal.title} here`}</small>
            ) : m && <small>{m.status === 'done' ? 'Cooked' : m.status === 'skipped' ? 'Skipped' : readinessLine(m, items, entries)}</small>}
          </span>
        </button>
        {m && day >= today && (
          <button type="button" className="meal-row__grip" aria-label={`Move ${m.title}`}
            onPointerDown={(e) => gripDown(e, m, day)} onPointerMove={gripMove}
            onPointerUp={() => gripUp(false)} onPointerCancel={() => gripUp(true)}
            onClick={(e) => { if (e.detail === 0) setMoving(m); }}>
            <Icon name="grip" size={20} />
          </button>
        )}
      </div>
    );
  };

  const heading = selected === today ? 'Tonight' : selected === addDays(today, 1) ? 'Tomorrow' : dayLabel(selected, { weekday: 'long' });

  const toggleCooked = (m: Meal) => void run(async () => {
    if (m.status === 'done') { const back = await mealActions.setStatus(m, 'planned'); return back.length ? `Put back ${usedText(back)}.` : `${m.title}: not cooked yet.`; }
    const used = await mealActions.setStatus(m, 'done');
    return used.length ? `${m.title}: cooked. Used ${usedText(used)}.` : `${m.title}: cooked.`;
  });
  const addMissing = (m: Meal) => void run(async () => { const n = await mealActions.addMissingToList(m); return n ? `${n} added to your shopping list.` : 'Already on your list.'; });
  const when = (day: string) => `${day === today ? 'Tonight' : day === addDays(today, 1) ? 'Tomorrow' : dayLabel(day, { weekday: 'long' })} · ${dayLabel(day, { month: 'short', day: 'numeric' })}`;
  const detailsMeal = details ? meals.find((m) => m.id === details) : undefined;
  const cardMotion = swipeDx ? { transform: `translateX(${swipeDx * 0.5}px) rotate(${swipeDx * 0.01}deg)`, transition: 'none' } : undefined;

  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16, gap: 8 }}>
        <h1>Meals</h1>
        {selected !== today && (
          <button type="button" className="today-chip" style={{ marginLeft: 'auto' }} onClick={() => select(today, selected > today ? 'prev' : 'next')}>Today</button>
        )}
        <Link to="/meals/dishes" state={{ background: location }} className="icon-btn" style={{ marginLeft: selected !== today ? 0 : 'auto' }} aria-label="Your dishes" title="Your dishes"><Icon name="book" /></Link>
        <PantryButton />
      </header>
      <div ref={scrollRef} className="scroll" style={{ gap: 16 }}>
        <div className="day-scroll-wrap">
          <span className="day-scroll__month" aria-live="polite">{dayLabel(stripMonth, { month: 'long', ...(stripMonth.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}</span>
          <div ref={stripRef} role="tablist" aria-label="Days" className="day-scroll" onScroll={onStripScroll}>
            {stripDays.map((d) => {
              const m = mealOn(meals, d);
              return (
                <button
                  key={d}
                  data-day={d}
                  role="tab"
                  aria-selected={d === selected}
                  aria-current={d === today ? 'date' : undefined}
                  aria-label={`${dayLabel(d, { weekday: 'long', month: 'long', day: 'numeric' })}${m ? `, ${m.title}` : ''}`}
                  className={`week-strip__day${d < today ? ' past' : ''}${d.endsWith('-01') ? ' first' : ''}`}
                  onClick={() => select(d, d > selected ? 'next' : 'prev')}
                >
                  <span>{d === today ? 'Today' : dayLabel(d, { weekday: 'short' })}</span>
                  <b>{dayLabel(d, { day: 'numeric' })}</b>
                  <i aria-hidden="true" className={m ? (m.status === 'done' ? 'dot done' : 'dot') : 'dot none'} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="day-swipe" onPointerDown={swipeDown} onPointerMove={swipeMove} onPointerUp={swipeUp} onPointerCancel={swipeUp} onClickCapture={swallowClick}>
          {meal ? (
            <section key={selected} className={`card dark meal-mini${enter ? ` meal-mini--from-${enter}` : ''}`} style={cardMotion} aria-label={`${heading}'s meal`}>
              <button type="button" className="meal-mini__open" onClick={() => setDetails(meal.id)} aria-label={`${meal.title}: open details`}>
                <span className="meal-mini__eyebrow">{when(selected)}{meal.status === 'done' ? ' · Cooked' : ''}</span>
                <span className="meal-mini__title">{meal.title}</span>
                {miniMeta(meal, items, entries) && <span className="meal-mini__meta">{miniMeta(meal, items, entries)}</span>}
                <span className="meal-mini__more" aria-hidden="true"><Icon name="arrow" size={18} /></span>
              </button>
              <div className="meal-mini__actions">
                <button type="button" className="meal-mini__cook" onClick={() => setCooking(meal.id)}><Icon name="play" size={18} />Start cooking</button>
                <button type="button" className="meal-mini__act" onClick={() => setMoving(meal)}><Icon name="swap" size={20} /><span>Move</span></button>
                <button type="button" className="meal-mini__act" onClick={() => setEditing({ day: selected, meal })}><Icon name="edit" size={20} /><span>Edit</span></button>
                <button type="button" className={`meal-mini__act${meal.status === 'done' ? ' meal-mini__act--on' : ''}`} disabled={busy} aria-pressed={meal.status === 'done'}
                  aria-label={meal.status === 'done' ? 'Cooked. Tap to mark not cooked' : 'Mark cooked'} onClick={() => toggleCooked(meal)}>
                  <Icon name="check" size={20} /><span>{meal.status === 'done' ? 'Cooked' : 'Cooked?'}</span>
                </button>
              </div>
            </section>
          ) : (
            <section key={selected} className={`card meal-empty${enter ? ` meal-mini--from-${enter}` : ''}`} style={cardMotion} aria-label={`${heading}'s meal`}>
              <span className="muted" style={{ fontSize: 14 }}>{when(selected)}</span>
              <span style={{ fontSize: 20 }}>Nothing planned</span>
              <button className="btn filled" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing({ day: selected })}><Icon name="plus" size={18} />Plan a meal</button>
            </section>
          )}
        </div>

        <MealIdeas dayName={selected === today ? 'tonight' : selected === addDays(today, 1) ? 'tomorrow' : dayLabel(selected, { weekday: 'long' })}
          onPlan={(preset) => setEditing({ day: selected, meal, preset })} />

        <h2 className="section-title">This week</h2>
        {upcoming.some((r) => r.meal) && (
          <p className="meal-hint">Drag <Icon name="grip" size={14} /> onto another day to swap dishes. Hold a dish to push it to next week.</p>
        )}
        {upcoming.length > 0 && (
          <div className={`white-card meal-list${drag ? ' meal-list--dragging' : ''}`}>
            {upcoming.map(mealRow)}
          </div>
        )}
        {earlier.length > 0 && (upcoming.length > 0 ? (
          <details className="meal-earlier" open={selected < today}>
            <summary>
              <span>Earlier this week</span>
              <small>{earlier.length} {earlier.length === 1 ? 'day' : 'days'}</small>
              <Icon name="back" size={18} />
            </summary>
            <div className="white-card">
              {earlier.map(mealRow)}
            </div>
          </details>
        ) : (
          <div className="white-card">
            {earlier.map(mealRow)}
          </div>
        ))}
      </div>

      {detailsMeal && (
        <MealDetailsSheet meal={detailsMeal} when={when(detailsMeal.date)} items={items} entries={entries} busy={busy}
          onClose={() => setDetails(null)}
          onCook={() => { setDetails(null); setCooking(detailsMeal.id); }}
          onMove={() => { setDetails(null); setMoving(detailsMeal); }}
          onEdit={() => { setDetails(null); setEditing({ day: detailsMeal.date, meal: detailsMeal }); }}
          onToggleCooked={() => toggleCooked(detailsMeal)}
          onAddMissing={() => addMissing(detailsMeal)} />
      )}
      {cooking && (
        <CookMode mealId={cooking} onClose={() => setCooking(null)}
          onCooked={() => { const m = meals.find((x) => x.id === cooking); setCooking(null); if (m && m.status !== 'done') toggleCooked(m); }} />
      )}
      {editing && <MealSheet day={editing.day} meal={editing.meal} preset={editing.preset} onClose={() => setEditing(null)} />}
      {moving && (
        <MoveMealSheet meal={moving} meals={meals} today={today} onClose={() => setMoving(null)}
          onEdit={() => { const m = moving; setMoving(null); setEditing({ day: m.date, meal: m }); }}
          onPick={(d) => { const m = moving; setMoving(null); void moveTo(m, d); }} />
      )}
    </div>
  );
}

/** One short line under the dish name: servings, time, and whether you have everything. */
function miniMeta(meal: Meal, items: Item[], entries: ListEntry[]): string {
  const { summary, steps } = parseSteps(meal.notes);
  const mins = summary?.match(/^(\d+\s*(?:min|hr)[a-z]*)/i)?.[1];
  const ready = meal.status === 'done' ? null : shortReadiness(meal, items, entries);
  return [meal.servings ? `For ${meal.servings}` : null, mins ?? null, steps.length ? `${steps.length} steps` : null, ready].filter(Boolean).join(' · ');
}

/** "¼ kg Chicken breast fillet, 1 Cabbage" (first three). */
function usedText(list: { item: Item; used: number }[]): string {
  const parts = list.map(({ item, used }) => {
    const u = item.stock_unit;
    const amount = !u || /^(pc|pcs|piece|pieces)$/i.test(u) ? formatQty(used) : `${formatQty(used)} ${u}`;
    return `${amount} ${item.name}`;
  });
  return parts.length > 3 ? `${parts.slice(0, 3).join(', ')} and ${parts.length - 3} more` : parts.join(', ');
}
