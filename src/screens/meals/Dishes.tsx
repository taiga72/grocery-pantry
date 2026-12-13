import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { usePanelClose } from '../../components/Panel';
import { useKeyboardInset } from '../../lib/useKeyboardInset';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { SubScreenBar } from '../../components/SubScreenBar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { addDays, dayKey, dayLabel, mealOn, useAllDishes, useMealActions, type Dish } from '../../data/meals';
import type { Meal, MealIngredient } from '../../data/types';
import { useSnackbar } from '../../components/Snackbar';
import { parseSteps } from '../../lib/cooking';
import { bestMatches } from '../../lib/match';
import { CookMode } from './CookMode';
import { IngredientList } from './IngredientList';
import { RecipeSheet, type RecipeStart } from './RecipeSheet';
import type { SharedRecipe } from '../../lib/shareInbox';
import { errorText } from '../../lib/errors';

/** Every dish you've planned, with its recipe (steps + ingredients), so old favourites are never lost. */
export function Dishes() {
  const { meals } = useReadyHousehold();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Dish | null>(null);
  const [cooking, setCooking] = useState<Meal | null>(null);
  const [planning, setPlanning] = useState<Dish | null>(null);
  const { saveMeal, removeRecipe } = useMealActions();
  // The Scan screen's Recipe mode opens this page with what it read (or asks for the link box).
  const location = useLocation();
  const navigate = useNavigate();
  const incoming = (location.state as { recipe?: RecipeStart; addRecipe?: boolean; share?: SharedRecipe } | null) ?? null;
  const [adding, setAdding] = useState<RecipeStart | true | null>(() => incoming?.recipe ?? (incoming?.addRecipe || incoming?.share ? true : null));
  // Something shared to Kusina from another app. Each share has its own id, so one arriving while this page
  // is open still opens Add a recipe (and replaces one already open).
  const [shared, setShared] = useState<SharedRecipe | undefined>(() => incoming?.share);
  const shareId = incoming?.share?.id;
  useEffect(() => {
    if (!incoming?.share) return;
    setShared(incoming.share);
    setAdding(true);
    const { share: _s, ...rest } = incoming;
    navigate(location.pathname + location.search, { replace: true, state: Object.keys(rest).length ? rest : null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareId]);
  useEffect(() => {
    // Forget the hand-off so a reload or Back doesn't open it again.
    if (incoming?.recipe || incoming?.addRecipe) {
      const { recipe: _r, addRecipe: _a, ...rest } = incoming;
      navigate(location.pathname + location.search, { replace: true, state: Object.keys(rest).length ? rest : null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const snack = useSnackbar();
  const dishes = useAllDishes();
  const panelClose = usePanelClose();
  useKeyboardInset();
  const q = query.trim();
  const shown = q ? bestMatches(q, dishes, (d) => d.title, 0.4) : dishes;
  const today = dayKey(new Date());

  // Plan it: pick a day, and the saved recipe goes there as it is. A dish already on that day is replaced (Undo).
  async function planOn(dish: Dish, day: string) {
    setPlanning(null);
    const was = mealOn(meals, day);
    const b = dish.best;
    const when = day === today ? 'tonight' : dayLabel(day, { weekday: 'long', month: 'short', day: 'numeric' });
    try {
      const saved = await saveMeal({ date: day, title: b.title, notes: b.notes, servings: b.servings, ingredients: b.ingredients }, was);
      snack(`${b.title} planned for ${when}`, was ? {
        action: { label: 'Undo', onClick: () => void saveMeal({ date: was.date, title: was.title, notes: was.notes, servings: was.servings, ingredients: was.ingredients }, saved) },
      } : undefined);
    } catch {
      snack(`Couldn't plan ${b.title}. Check your connection.`);
    }
  }

  async function removeSaved(dish: Dish) {
    setOpen(null);
    try {
      await removeRecipe(dish.best);
      snack(`Removed ${dish.title} from Your dishes`);
    } catch (e) {
      snack(errorText(e));
    }
  }

  return (
    <div className="screen">
      {panelClose ? (
        <header className="small-bar sheet-grab" style={{ paddingLeft: 16 }}>
          <h1>Your dishes</h1>
        </header>
      ) : <SubScreenBar title="Your dishes" />}
      <div className="scroll with-bottom-bar" style={{ gap: 12, paddingTop: 8 }}>
        {dishes.length === 0 && <p className="placeholder">Dishes you plan in Meals show up here, with their steps and ingredients. Tap + to add a recipe from a link or a screenshot.</p>}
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
                      {[d.savedOnly ? `Saved ${dayLabel(d.last, { month: 'short', day: 'numeric' })}` : d.last > today ? `Planned ${dayLabel(d.last, { month: 'short', day: 'numeric' })}` : `Last ${dayLabel(d.last, { month: 'short', day: 'numeric' })}`,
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
      <div className="pantry-dock">
        <div className="pantry-search" role="search">
          <Icon name="search" size={20} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your dishes"
            aria-label="Search your dishes" enterKeyHint="search" autoComplete="off" />
          {query && <button type="button" className="pantry-search__clear" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="close" size={18} /></button>}
        </div>
        <button type="button" className="pantry-dock__add" aria-label="Add a recipe" onClick={() => setAdding(true)}>
          <Icon name="plus" size={26} strokeWidth={2.4} />
        </button>
      </div>
      {open && <DishSheet dish={open} onClose={() => setOpen(null)} onCook={() => { setCooking(open.best); setOpen(null); }} onPlan={() => { setPlanning(open); setOpen(null); }}
        onRemove={open.savedOnly ? () => void removeSaved(open) : undefined} />}
      {cooking && createPortal(<CookMode mealId={cooking.id} fallback={cooking} onClose={() => setCooking(null)} />, document.querySelector('.app') ?? document.body)}
      {adding && <RecipeSheet key={shared?.id ?? 'manual'} start={adding === true ? undefined : adding} shared={shared}
        onClose={() => { setAdding(null); setShared(undefined); }} onSaved={() => { setAdding(null); setShared(undefined); setQuery(''); }} />}
      {planning && <PlanDaySheet dish={planning} meals={meals} today={today} onPick={(d) => void planOn(planning, d)} onClose={() => setPlanning(null)} />}
    </div>
  );
}

function DishSheet({ dish, onClose, onCook, onPlan, onRemove }: { dish: Dish; onClose: () => void; onCook: () => void; onPlan: () => void; onRemove?: () => void }) {
  const { saveMeal } = useMealActions();
  const snack = useSnackbar();
  // Accepted swaps are saved on the dish's best version, so Plan it and cooking carry them.
  const [best, setBest] = useState(dish.best);
  async function changeIngredients(ingredients: MealIngredient[]) {
    const was = best;
    setBest({ ...best, ingredients });
    try {
      setBest(await saveMeal({ date: was.date, title: was.title, notes: was.notes, servings: was.servings, ingredients }, was));
    } catch (e) {
      setBest(was);
      snack(errorText(e));
    }
  }
  const { summary, steps } = parseSteps(dish.best.notes);
  return (
    <BottomSheet title={dish.title} onClose={onClose}>
      <p className="meal-details__meta">
        {[dish.savedOnly ? 'Saved recipe, not planned yet' : `Planned ${dish.times === 1 ? 'once' : `${dish.times} times`}`, dish.best.servings ? `Makes ${dish.best.servings}` : null].filter(Boolean).join(' · ')}
        {summary && <><br />{summary}</>}
      </p>
      <div className="dish-actions">
        <button type="button" className="btn cook-start" onClick={onCook} data-autofocus><Icon name="play" size={18} />Start cooking</button>
        <button type="button" className="btn tonal" onClick={onPlan}><Icon name="calendar" size={18} />Plan it</button>
      </div>
      {best.ingredients.length > 0 && (
        <section className="meal-details__section" aria-label="Ingredients">
          <h3>Ingredients</h3>
          <IngredientList title={dish.title} ingredients={best.ingredients} onChange={(next) => void changeIngredients(next)} />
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
      {onRemove && <button type="button" className="btn text danger" onClick={onRemove} style={{ alignSelf: 'flex-start' }}><Icon name="trash" size={18} />Remove from Your dishes</button>}
    </BottomSheet>
  );
}

/** Pick the day for a saved dish: the next two weeks, each showing what's already planned there. */
function PlanDaySheet({ dish, meals, today, onPick, onClose }: { dish: Dish; meals: Meal[]; today: string; onPick: (day: string) => void; onClose: () => void }) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const weeks: [string, string[]][] = [['This week', days.slice(0, 7)], ['Next week', days.slice(7)]];
  return (
    <BottomSheet title={`Plan ${dish.title}`} onClose={onClose}>
      {weeks.map(([label, list]) => (
        <section key={label} className="move-week" aria-label={label}>
          <h3>{label}</h3>
          <div className="pick-list move-days">
            {list.map((d) => {
              const other = mealOn(meals, d);
              const same = other && other.title.trim().toLowerCase() === dish.title.trim().toLowerCase();
              return (
                <button key={d} type="button" onClick={() => onPick(d)} disabled={!!same}>
                  <span>{d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : dayLabel(d, { weekday: 'long', day: 'numeric' })}</span>
                  <small>{same ? 'Already planned' : other ? `Replaces ${other.title}` : 'Free'}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </BottomSheet>
  );
}
