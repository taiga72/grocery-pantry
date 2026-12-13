import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { ingredientState } from '../../data/meals';
import { IngredientList } from './IngredientList';
import type { Item, ListEntry, Meal, MealIngredient } from '../../data/types';
import { parseSteps } from '../../lib/cooking';

/** Everything about one planned dish: ingredients, steps, and the actions. Opens from the compact meal card. */
export function MealDetailsSheet({ meal, when, items, entries, busy, onCook, onMove, onEdit, onAddMissing, onIngredients, onClose }: {
  meal: Meal; when: string; items: Item[]; entries: ListEntry[]; busy: boolean;
  onCook: () => void; onMove: () => void; onEdit: () => void; onAddMissing: () => void; onClose: () => void;
  /** Saves ingredient changes (an accepted swap). */
  onIngredients?: (next: MealIngredient[]) => void;
}) {
  const { summary, steps } = parseSteps(meal.notes);
  const ings = meal.ingredients.map((ing) => ({ ing, state: ingredientState(ing, items, entries).state }));
  const missing = ings.filter((x) => x.state === 'missing').length;
  return (
    <BottomSheet title={meal.title} onClose={onClose}>
      <p className="meal-details__meta">
        {[when, meal.servings ? `Makes ${meal.servings}` : null].filter(Boolean).join(' · ')}
        {summary && <><br />{summary}</>}
      </p>

      <button type="button" className="btn cook-start" onClick={onCook} data-autofocus>
        <Icon name="play" size={18} />Start cooking
      </button>

      {ings.length > 0 && (
        <section className="meal-details__section" aria-label="Ingredients">
          <h3>Ingredients</h3>
          <IngredientList title={meal.title} ingredients={meal.ingredients} onChange={onIngredients} />
          {missing > 0 && (
            <button type="button" className="btn tonal" disabled={busy} style={{ alignSelf: 'flex-start' }} onClick={onAddMissing}>
              <Icon name="cart" size={18} />Add {missing === 1 ? 'the missing one' : `${missing} missing`} to your list
            </button>
          )}
        </section>
      )}

      <section className="meal-details__section" aria-label="Steps">
        <h3>Steps</h3>
        {steps.length ? (
          <ol className="meal-details__steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        ) : (
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>No steps yet. Start cooking and Kusina can write them for you.</p>
        )}
      </section>

      <div className="meal-details__actions">
        <button type="button" className="btn tonal" onClick={onMove}><Icon name="swap" size={18} />Move</button>
        <button type="button" className="btn tonal" onClick={onEdit}><Icon name="edit" size={18} />Edit</button>
      </div>
    </BottomSheet>
  );
}
