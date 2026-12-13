import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { haveItem, ingredientState } from '../../data/meals';
import type { MealIngredient } from '../../data/types';
import { errorText } from '../../lib/errors';
import { findSwaps, type Swap } from '../../lib/scanApi';

/**
 * A dish's ingredients checked against the pantry: Have it (or a close variant / accepted swap),
 * On your list, Missing. With `onChange`, missing ones can get swaps from the pantry (Gemini, on tap).
 */
export function IngredientList({ title, ingredients, onChange, onDrop }: {
  title: string;
  ingredients: MealIngredient[];
  onChange?: (next: MealIngredient[]) => void | Promise<void>;
  onDrop?: (index: number) => void;
}) {
  const { items, entries, categories } = useReadyHousehold();
  const snack = useSnackbar();
  const [swaps, setSwaps] = useState<Map<string, Swap> | null>(null);
  const [looking, setLooking] = useState(false);
  const checks = ingredients.map((ing) => ingredientState(ing, items, entries));
  const missing = ingredients.filter((_, i) => checks[i].state === 'missing');
  const key = (n: string) => n.trim().toLowerCase();

  async function look() {
    setLooking(true);
    try {
      const household = new Set(categories.filter((c) => c.kind === 'household').map((c) => c.id));
      const pantry = items.filter((i) => haveItem(i) && !(i.category_id && household.has(i.category_id))).map((i) => i.name);
      const found = await findSwaps(title, missing.map((m) => m.name), pantry);
      setSwaps(new Map(found.map((s) => [key(s.missing), s])));
      if (!found.length) snack('No good swaps in your pantry for these');
    } catch (e) {
      snack(errorText(e));
    } finally {
      setLooking(false);
    }
  }

  function useSwap(index: number, s: Swap) {
    const first = items.find((i) => !i.archived && key(i.name) === key(s.use[0] ?? ''));
    const next = ingredients.map((x, i) => (i === index ? { ...x, use: { name: s.use.join(' + '), item_id: first?.id ?? null, how: s.how } } : x));
    void onChange?.(next);
  }

  function undoSwap(index: number) {
    const next = ingredients.map((x, i) => (i === index ? { ...x, use: null } : x));
    void onChange?.(next);
  }

  return (
    <>
      <ul className="meal-details__ings">
        {ingredients.map((ing, i) => {
          const { state, via } = checks[i];
          const suggestion = state === 'missing' ? swaps?.get(key(ing.name)) : undefined;
          const swapped = !!ing.use && !!via && via.id === ing.use.item_id;
          return (
            <li key={i} className="ing-item">
              <div className={`ing-line ing-line--${state}`}>
                <span className="ing-line__mark" aria-hidden="true"><Icon name={state === 'pantry' ? 'check' : state === 'list' ? 'cart' : 'plus'} size={14} strokeWidth={2.6} /></span>
                <span className="ing-line__name">
                  {ing.name}
                  {ing.amount && <small className="ing-line__amount">{ing.amount}</small>}
                  {via && (
                    <small className="ing-line__via">
                      {swapped ? `Swap: ${ing.use!.name.toLowerCase()}` : `Using ${via.name.toLowerCase()}`}
                      {swapped && onChange && <button type="button" className="ing-line__undo" onClick={() => undoSwap(i)}>Undo</button>}
                    </small>
                  )}
                  {swapped && ing.use!.how && <small className="ing-line__amount">{ing.use!.how}</small>}
                </span>
                <small>{state === 'pantry' ? 'Have it' : state === 'list' ? 'On your list' : 'Missing'}</small>
                {onDrop && (
                  <button type="button" className="ing-line__drop" aria-label={`Leave out ${ing.name}`} onClick={() => onDrop(i)}>
                    <Icon name="close" size={16} />
                  </button>
                )}
              </div>
              {suggestion && (
                <div className="ing-swap">
                  <Icon name="swap" size={16} />
                  <span><b>Try {suggestion.use.join(' + ').toLowerCase()}</b> {suggestion.how}</span>
                  <button type="button" className="btn tonal" onClick={() => useSwap(i, suggestion)}>Use it</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {onChange && missing.length > 0 && !swaps && (
        <button type="button" className="btn text ing-find" onClick={() => void look()} disabled={looking}>
          <Icon name="sparkle" size={18} />{looking ? 'Looking in your pantry…' : 'Find swaps from your pantry'}
        </button>
      )}
    </>
  );
}
