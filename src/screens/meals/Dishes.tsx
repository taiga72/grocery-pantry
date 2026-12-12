import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { SubScreenBar } from '../../components/SubScreenBar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { addDays, dayKey, dayLabel, ingredientState, mealOn, useAllDishes, type Dish } from '../../data/meals';
import { parseSteps } from '../../lib/cooking';
import { bestMatches } from '../../lib/match';
import { CookMode } from './CookMode';
import { MealSheet } from './MealSheet';

/** Every dish you've planned, with its recipe (steps + ingredients), so old favourites are never lost. */
export function Dishes() {
  const { meals } = useReadyHousehold();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Dish | null>(null);
  const [cooking, setCooking] = useState<string | null>(null);
  const [planning, setPlanning] = useState<{ day: string; dish: Dish } | null>(null);
  const dishes = useAllDishes();
  const q = query.trim();
  const shown = q ? bestMatches(q, dishes, (d) => d.title, 0.4) : dishes;
  const today = dayKey(new Date());

  // Plan it on the next evening with nothing planned (you can move it after).
  function planNext(dish: Dish) {
    let day = today;
    for (let i = 0; i < 60 && mealOn(meals, day); i++) day = addDays(day, 1);
    setOpen(null);
    setPlanning({ day, dish });
  }

  return (
    <div className="screen">
      <SubScreenBar title="Your dishes" />
      <div className="dish-search">
        <Icon name="search" size={20} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your dishes"
          aria-label="Search your dishes" enterKeyHint="search" autoComplete="off" />
      </div>
      <div className="scroll" style={{ gap: 12, paddingTop: 12 }}>
        {dishes.length === 0 && <p className="placeholder">Dishes you plan in Meals show up here, with their steps and ingredients.</p>}
        {dishes.length > 0 && shown.length === 0 && <p className="placeholder">No dish matching "{q}".</p>}
        {shown.length > 0 && (
          <div className="white-card">
            {shown.map((d) => {
              const steps = parseSteps(d.best.notes).steps.length;
              return (
                <button key={d.key} type="button" className="dish-row" onClick={() => setOpen(d)}>
                  <span className="dish-row__text">
                    <span>{d.title}</span>
                    <small>
                      {[d.last > today ? `Planned ${dayLabel(d.last, { month: 'short', day: 'numeric' })}` : `Last ${dayLabel(d.last, { month: 'short', day: 'numeric' })}`,
                        d.times > 1 ? `${d.times} times` : null,
                        steps ? `${steps} steps` : 'No steps yet'].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                  <span className="set-row__chev" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </div>
      {open && <DishSheet dish={open} onClose={() => setOpen(null)} onCook={() => { setCooking(open.best.id); setOpen(null); }} onPlan={() => planNext(open)} />}
      {cooking && <CookMode mealId={cooking} onClose={() => setCooking(null)} onCooked={() => setCooking(null)} />}
      {planning && (
        <MealSheet day={planning.day} preset={{ title: planning.dish.title, notes: planning.dish.best.notes ?? '', ingredients: planning.dish.best.ingredients }}
          onClose={() => setPlanning(null)} />
      )}
    </div>
  );
}

function DishSheet({ dish, onClose, onCook, onPlan }: { dish: Dish; onClose: () => void; onCook: () => void; onPlan: () => void }) {
  const { items, entries } = useReadyHousehold();
  const { summary, steps } = parseSteps(dish.best.notes);
  return (
    <BottomSheet title={dish.title} onClose={onClose}>
      <p className="meal-details__meta">
        {[`Planned ${dish.times === 1 ? 'once' : `${dish.times} times`}`, dish.best.servings ? `Makes ${dish.best.servings}` : null].filter(Boolean).join(' · ')}
        {summary && <><br />{summary}</>}
      </p>
      <div className="dish-actions">
        <button type="button" className="btn cook-start" onClick={onCook} data-autofocus><Icon name="play" size={18} />Start cooking</button>
        <button type="button" className="btn tonal" onClick={onPlan}><Icon name="calendar" size={18} />Plan it</button>
      </div>
      {dish.best.ingredients.length > 0 && (
        <section className="meal-details__section" aria-label="Ingredients">
          <h3>Ingredients</h3>
          <ul className="meal-details__ings">
            {dish.best.ingredients.map((ing, i) => {
              const state = ingredientState(ing, items, entries).state;
              return (
                <li key={i} className={`ing-line ing-line--${state}`}>
                  <span className="ing-line__mark" aria-hidden="true"><Icon name={state === 'pantry' ? 'check' : state === 'list' ? 'cart' : 'plus'} size={14} strokeWidth={2.6} /></span>
                  <span className="ing-line__name">{ing.name}</span>
                  <small>{state === 'pantry' ? 'Have it' : state === 'list' ? 'On your list' : 'Missing'}</small>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="meal-details__section" aria-label="Steps">
        <h3>Steps</h3>
        {steps.length ? (
          <ol className="meal-details__steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        ) : (
          <p className="muted" style={{ margin: 0 }}>No steps saved for this dish yet. Start cooking and tap "Write the steps for me", or add them when you plan it.</p>
        )}
      </section>
    </BottomSheet>
  );
}
