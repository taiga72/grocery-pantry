import { useMemo, useState, type FormEvent } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { dayLabel, linkIngredients, pastTitles, useMealActions } from '../../data/meals';
import type { Meal, MealIngredient } from '../../data/types';
import { bestMatches } from '../../lib/match';

/** Plan or edit the meal for one day. Past meals can be picked again in one tap. */
export function MealSheet({ day, meal, onClose }: { day: string; meal?: Meal; onClose: () => void }) {
  const { items, meals } = useReadyHousehold();
  const actions = useMealActions();
  const snack = useSnackbar();
  const [title, setTitle] = useState(meal?.title ?? '');
  const [notes, setNotes] = useState(meal?.notes ?? '');
  const [servings, setServings] = useState(meal?.servings ? String(meal.servings) : '');
  const [ingredients, setIngredients] = useState<MealIngredient[]>(meal?.ingredients ?? []);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const past = useMemo(() => (meal ? [] : pastTitles(meals.filter((m) => m.date !== day), 6)), [meal, meals, day]);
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
    setTitle(m.title);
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
            <span className="chip-label">Make again</span>
            <div className="chips">
              {past.map((m) => (
                <button key={m.id} type="button" className="fchip" aria-pressed={title === m.title} onClick={() => pick(m)}>{m.title}</button>
              ))}
            </div>
          </div>
        )}
        <label className="ofield">
          <span>Meal</span>
          <input data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chicken adobo with rice" autoCapitalize="sentences" />
        </label>
        <div className="field-row">
          <label className="ofield" style={{ flex: 2 }}>
            <span>Notes</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. leftovers for lunch" autoCapitalize="sentences" />
          </label>
          <label className="ofield" style={{ flex: 1 }}>
            <span>Servings</span>
            <input value={servings} onChange={(e) => setServings(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" />
          </label>
        </div>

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
              <span>Add an ingredient</span>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="sentences"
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
