import { useMemo, useState, type FormEvent } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { dayLabel, linkIngredients, useAllDishes, useMealActions } from '../../data/meals';
import type { Meal, MealIngredient } from '../../data/types';
import { bestMatches } from '../../lib/match';

/** Plan or edit the meal for one day. Past meals can be picked again in one tap. */
export interface MealPreset {
  title: string;
  notes: string;
  ingredients: MealIngredient[];
}

export function MealSheet({ day, meal, preset, onClose }: { day: string; meal?: Meal; preset?: MealPreset; onClose: () => void }) {
  const { items } = useReadyHousehold();
  const actions = useMealActions();
  const snack = useSnackbar();
  const [title, setTitle] = useState(preset?.title ?? meal?.title ?? '');
  const [notes, setNotes] = useState(preset?.notes ?? meal?.notes ?? '');
  const [servings, setServings] = useState(preset ? '2' : meal?.servings ? String(meal.servings) : '');
  const [ingredients, setIngredients] = useState<MealIngredient[]>(preset?.ingredients ?? meal?.ingredients ?? []);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Make again: your 6 latest dishes, or, once you type a name, matches from every dish you've ever planned.
  // Picking one copies its most complete version (steps and ingredients).
  const everyDish = useAllDishes();
  const dishes = useMemo(() => (meal || preset ? [] : everyDish.filter((d) => !(d.best.date === day && d.times === 1))), [meal, preset, everyDish, day]);
  const picked = dishes.some((d) => d.title === title);
  const past = useMemo(() => {
    const t = title.trim();
    if (t.length >= 2 && !picked) return bestMatches(t, dishes, (d) => d.title, 0.4).slice(0, 6).map((d) => d.best);
    return dishes.slice(0, 6).map((d) => d.best);
  }, [dishes, title, picked]);
  const live = useMemo(() => items.filter((i) => !i.archived), [items]);
  const suggestions = useMemo(() => {
    const have = new Set(ingredients.map((i) => i.name.toLowerCase()));
    return typed.trim() ? bestMatches(typed, live, (i) => i.name, 0.5).filter((i) => !have.has(i.name.toLowerCase())).slice(0, 4) : [];
  }, [typed, live, ingredients]);

  function addIngredient(name: string, itemId?: string) {
    const n = name.trim();
    if (!n || ingredients.some((i) => i.name.toLowerCase() === n.toLowerCase())) return setTyped('');
    const linked = itemId ? { name: n, item_id: itemId } : linkIngredients([n], items)[0];
    setIngredients((xs) => [...xs, linked]);
    setTyped('');
  }

  function pick(m: Meal) {
    setTitle(m.title.trim());
    setNotes(m.notes ?? '');
    setServings(m.servings ? String(m.servings) : '');
    setIngredients(m.ingredients);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError('Give the meal a name.');
    const extra = typed.trim() ? linkIngredients([typed], items) : [];
    setBusy(true);
    setError(null);
    try {
      const n = Number(servings);
      await actions.saveMeal(
        { date: day, title, notes, servings: servings && Number.isFinite(n) && n > 0 ? Math.round(n) : null, ingredients: [...ingredients, ...extra] },
        meal,
      );
      onClose();
      snack(meal ? 'Meal saved.' : `Planned for ${dayLabel(day, { weekday: 'long' })}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!meal) return;
    setBusy(true);
    try {
      await actions.removeMeal(meal);
      onClose();
      snack('Meal removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title={meal ? 'Edit meal' : `Plan ${dayLabel(day, { weekday: 'long', day: 'numeric' })}`} onClose={onClose}>
      <form onSubmit={(e) => void save(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {past.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="chip-label">{title.trim().length >= 2 && !picked ? 'From your past dishes' : 'Make again'}</span>
            <div className="again-list">
              {past.map((m) => (
                <button key={m.id} type="button" aria-pressed={title === m.title.trim()} onClick={() => pick(m)}>
                  <span>{m.title}</span>
                  {title === m.title.trim() && <Icon name="check" size={18} />}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="ofield">
          <span>Meal</span>
          <input data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chicken adobo with rice" autoCapitalize="sentences" />
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className="chip-label" id="servings-label" style={{ flex: 1 }}>Servings</span>
          <div className="stepper" role="group" aria-labelledby="servings-label">
            <button type="button" className="step-btn" aria-label="Fewer servings" disabled={!Number(servings)}
              onClick={() => setServings((s) => (Number(s) > 1 ? String(Number(s) - 1) : ''))}><Icon name="minus" size={20} /></button>
            <output aria-live="polite">{servings || <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>Not set</span>}</output>
            <button type="button" className="step-btn" aria-label="More servings"
              onClick={() => setServings((s) => String((Number(s) || 0) + 1))}><Icon name="plus" size={20} /></button>
          </div>
        </div>
        <label className="ofield">
          <span>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. leftovers for lunch" autoCapitalize="sentences"
            rows={Math.min(8, Math.max(1, notes.split('\n').length))} />
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label">Ingredients</span>
          {ingredients.length > 0 && (
            <div className="chips">
              {ingredients.map((ing) => (
                <button key={ing.name} type="button" className="fchip" aria-pressed="true" aria-label={`Remove ${ing.name}`}
                  onClick={() => setIngredients((xs) => xs.filter((x) => x !== ing))}>
                  {ing.name}<Icon name="close" size={16} />
                </button>
              ))}
            </div>
          )}
          <div className="field-row" style={{ alignItems: 'center' }}>
            <label className="ofield" style={{ flex: 1 }}>
              <input aria-label="Add an ingredient" placeholder="Add an ingredient" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="sentences"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addIngredient(typed); } }} />
            </label>
            <button type="button" className="btn tonal" disabled={!typed.trim()} onClick={() => addIngredient(typed)}>Add</button>
          </div>
          {suggestions.length > 0 && (
            <div className="chips" aria-label="From your pantry and list">
              {suggestions.map((i) => (
                <button key={i.id} type="button" className="fchip" onClick={() => addIngredient(i.name, i.id)}><Icon name="plus" size={16} />{i.name}</button>
              ))}
            </div>
          )}
        </div>

        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="sheet__actions">
          {meal && <button type="button" className="btn text danger" disabled={busy} onClick={() => void remove()} style={{ marginRight: 'auto' }}>Remove</button>}
          <button type="button" className="btn text" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn filled" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </BottomSheet>
  );
}
