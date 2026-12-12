import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useReadyHousehold } from '../data/HouseholdContext';
import { addDays, dayKey, dayLabel, ingredientState, mealOn, readinessLine, useMealActions, weekDays } from '../data/meals';
import type { Item, Meal } from '../data/types';
import { formatQty } from '../lib/format';
import { MealIdeas } from './meals/MealIdeas';
import { MealSheet, type MealPreset } from './meals/MealSheet';
import { MoveMealSheet } from './meals/MoveMealSheet';

export function Meals() {
  const { meals, items, entries } = useReadyHousehold();
  const mealActions = useMealActions();
  const snack = useSnackbar();
  const [params, setParams] = useSearchParams();
  const today = dayKey(new Date());
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') ?? '') ? params.get('day')! : today;
  const days = weekDays(selected);
  const [editing, setEditing] = useState<{ day: string; meal?: Meal; preset?: MealPreset } | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [moving, setMoving] = useState<Meal | null>(null);
  const [busy, setBusy] = useState(false);

  const meal = mealOn(meals, selected);
  // This week in calendar order from today; days already gone fold into "Earlier this week".
  const { upcoming, earlier } = useMemo(() => {
    const rows = [...days].sort().map((d) => ({ day: d, meal: mealOn(meals, d) }));
    return { upcoming: rows.filter((r) => r.day >= today), earlier: rows.filter((r) => r.day < today) };
  }, [days, meals, today]);

  const select = (day: string) => {
    setShowSteps(false);
    setParams(day === today ? {} : { day }, { replace: true });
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

  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16, justifyContent: 'space-between' }}>
        <h1>Meals</h1>
        <span style={{ display: 'flex' }}>
          <button className="icon-btn" aria-label="Previous week" onClick={() => select(addDays(selected, -7))}><Icon name="back" size={22} /></button>
          <button className="icon-btn" aria-label="Next week" onClick={() => select(addDays(selected, 7))} style={{ transform: 'scaleX(-1)' }}><Icon name="back" size={22} /></button>
        </span>
      </header>
      <div ref={scrollRef} className="scroll" style={{ gap: 16 }}>
        <div role="tablist" aria-label="Days" className="week-strip">
          {days.map((d) => {
            const m = mealOn(meals, d);
            return (
              <button
                key={d}
                role="tab"
                aria-selected={d === selected}
                aria-current={d === today ? 'date' : undefined}
                className={`week-strip__day${d < today ? ' past' : ''}`}
                onClick={() => select(d)}
              >
                <span>{dayLabel(d, { weekday: 'short' })}</span>
                <b>{dayLabel(d, { day: 'numeric' })}</b>
                <i aria-hidden="true" className={m ? (m.status === 'done' ? 'dot done' : 'dot') : 'dot none'} />
              </button>
            );
          })}
        </div>

        {meal ? (
          <section className="card dark meal-card" aria-label={`${heading}'s meal`}>
            <span className="meal-card__eyebrow">{heading} · {dayLabel(selected, { weekday: 'short', day: 'numeric' })}{meal.status === 'done' ? ' · Cooked' : ''}</span>
            <h2 className="meal-card__title">{meal.title}</h2>
            {(meal.servings || meal.notes) && (
              <span className="meal-card__sub">{[meal.servings ? `Makes ${meal.servings} servings` : null, noteLines(meal.notes)[0]].filter(Boolean).join(' · ')}</span>
            )}
            {noteLines(meal.notes).length > 1 && (
              <>
                <button type="button" className="btn text meal-card__steps-btn" aria-expanded={showSteps} onClick={() => setShowSteps((v) => !v)}>
                  {showSteps ? 'Hide steps' : 'How to cook'}
                </button>
                {showSteps && <div className="meal-card__steps">{noteLines(meal.notes).slice(1).map((l, i) => <p key={i}>{l}</p>)}</div>}
              </>
            )}
            {meal.ingredients.length > 0 && (
              <div className="chips" aria-label="Ingredients">
                {meal.ingredients.map((ing, i) => {
                  const s = ingredientState(ing, items, entries).state;
                  return (
                    <span key={i} className={`ing ing--${s}`}>
                      <Icon name={s === 'pantry' ? 'check' : s === 'list' ? 'cart' : 'plus'} size={16} />
                      {ing.name} · {s === 'pantry' ? 'pantry' : s === 'list' ? 'on list' : 'missing'}
                    </span>
                  );
                })}
              </div>
            )}
            {meal.ingredients.some((ing) => ingredientState(ing, items, entries).state === 'missing') && (
              <button className="btn tonal" disabled={busy} style={{ alignSelf: 'flex-start' }}
                onClick={() => void run(async () => { const n = await mealActions.addMissingToList(meal); return n ? `${n} added to your shopping list.` : 'Already on your list.'; })}>
                <Icon name="cart" size={18} />Add missing to list
              </button>
            )}
            <div className="meal-card__actions">
              {meal.status === 'done' ? (
                <button className="btn filled" disabled={busy} onClick={() => void run(async () => { const back = await mealActions.setStatus(meal, 'planned'); return back.length ? `Put back ${usedText(back)}.` : null; })}>Not cooked yet</button>
              ) : (
                <button className="btn filled" disabled={busy} onClick={() => void run(async () => { const used = await mealActions.setStatus(meal, 'done'); return used.length ? `${meal.title}: cooked. Used ${usedText(used)}.` : `${meal.title}: cooked.`; })}>Mark cooked</button>
              )}
              <button className="btn tonal" disabled={busy} onClick={() => setMoving(meal)}>Move</button>
              <button className="icon-btn" aria-label="Edit meal" onClick={() => setEditing({ day: selected, meal })}><Icon name="edit" size={22} /></button>
            </div>
          </section>
        ) : (
          <section className="card meal-empty" aria-label={`${heading}'s meal`}>
            <span className="muted" style={{ fontSize: 14 }}>{heading} · {dayLabel(selected, { weekday: 'short', day: 'numeric' })}</span>
            <span style={{ fontSize: 20 }}>Nothing planned</span>
            <button className="btn filled" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing({ day: selected })}><Icon name="plus" size={18} />Plan a meal</button>
          </section>
        )}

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

      {editing && <MealSheet day={editing.day} meal={editing.meal} preset={editing.preset} onClose={() => setEditing(null)} />}
      {moving && (
        <MoveMealSheet meal={moving} meals={meals} today={today} onClose={() => setMoving(null)}
          onEdit={() => { const m = moving; setMoving(null); setEditing({ day: m.date, meal: m }); }}
          onPick={(d) => { const m = moving; setMoving(null); void moveTo(m, d); }} />
      )}
    </div>
  );
}

function noteLines(notes: string | null): string[] {
  return (notes ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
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
