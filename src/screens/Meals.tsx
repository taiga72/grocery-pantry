import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BottomSheet } from '../components/BottomSheet';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useReadyHousehold } from '../data/HouseholdContext';
import { addDays, dayKey, dayLabel, ingredientState, mealOn, readinessLine, useMealActions, weekDays } from '../data/meals';
import type { Item, Meal } from '../data/types';
import { formatQty } from '../lib/format';
import { MealIdeas } from './meals/MealIdeas';
import { MealSheet, type MealPreset } from './meals/MealSheet';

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
  const [swapping, setSwapping] = useState<Meal | null>(null);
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

  const mealRow = ({ day, meal: m }: { day: string; meal: Meal | undefined }) => (
    <button key={day} className={`meal-row${m?.status === 'done' || day < today ? ' meal-row--past' : ''}${day === selected ? ' meal-row--on' : ''}`}
      aria-current={day === selected ? 'date' : undefined} onClick={() => select(day)}>
      <span className="meal-row__day">{day === today ? 'Today' : dayLabel(day, { weekday: 'short', day: 'numeric' })}</span>
      <span className="meal-row__text">
        <span>{m ? m.title : 'Nothing planned'}</span>
        {m && <small>{m.status === 'done' ? 'Cooked' : m.status === 'skipped' ? 'Skipped' : readinessLine(m, items, entries)}</small>}
      </span>
    </button>
  );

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
      <div className="scroll" style={{ gap: 16 }}>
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
                onClick={() => void run(async () => { const n = await mealActions.addMissingToList(meal); return n ? `${n} added to the Weekly list.` : 'Already on your list.'; })}>
                <Icon name="cart" size={18} />Add missing to list
              </button>
            )}
            <div className="meal-card__actions">
              {meal.status === 'done' ? (
                <button className="btn filled" disabled={busy} onClick={() => void run(async () => { const back = await mealActions.setStatus(meal, 'planned'); return back.length ? `Put back ${usedText(back)}.` : null; })}>Not cooked yet</button>
              ) : (
                <button className="btn filled" disabled={busy} onClick={() => void run(async () => { const used = await mealActions.setStatus(meal, 'done'); return used.length ? `${meal.title}: cooked. Used ${usedText(used)}.` : `${meal.title}: cooked.`; })}>Mark cooked</button>
              )}
              <button className="btn tonal" disabled={busy} onClick={() => setSwapping(meal)}>Swap</button>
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
        {upcoming.length > 0 && (
          <div className="white-card">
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
      {swapping && (
        <BottomSheet title="Swap with another day" onClose={() => setSwapping(null)}>
          <p className="sheet-note">{swapping.title} moves to the day you pick; that day's meal moves to {dayLabel(swapping.date, { weekday: 'long' })}.</p>
          <div className="pick-list" role="group" aria-label="Days">
            {weekDays(swapping.date).filter((d) => d !== swapping.date).map((d) => {
              const other = mealOn(meals, d);
              return (
                <button key={d} type="button" onClick={() => {
                  const m = swapping;
                  setSwapping(null);
                  void run(async () => { await mealActions.swapDays(m, d); select(d); return other ? `Swapped with ${other.title}.` : `Moved to ${dayLabel(d, { weekday: 'long' })}.`; });
                }}>
                  <span>{dayLabel(d, { weekday: 'long', day: 'numeric' })}</span>
                  <small>{other ? other.title : 'Nothing planned'}</small>
                </button>
              );
            })}
          </div>
          <div className="sheet__actions">
            <button type="button" className="btn text" onClick={() => { const m = swapping; setSwapping(null); setEditing({ day: m.date, meal: m }); }}>Pick a different meal</button>
          </div>
        </BottomSheet>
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
