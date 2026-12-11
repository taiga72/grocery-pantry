import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { ideaToMeal, loadIdeas, pantryForIdeas, recentTitles, saveIdeas, type SavedIdeas } from '../../data/mealIdeas';
import { dayKey } from '../../data/meals';
import { suggestMeals, type MealIdea } from '../../lib/scanApi';
import type { MealPreset } from './MealSheet';

/**
 * "Ideas from your pantry". Gemini is asked only when the button is tapped; the last ideas stay on
 * the phone, so opening Meals again costs nothing.
 */
export function MealIdeas({ dayName, onPlan }: { dayName: string; onPlan: (preset: MealPreset) => void }) {
  const { household, items, categories, locations, meals } = useReadyHousehold();
  const [saved, setSaved] = useState<SavedIdeas | null>(() => loadIdeas(household.id));
  const [wish, setWish] = useState(saved?.wish ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const pantry = useMemo(() => pantryForIdeas(items, categories, locations), [items, categories, locations]);

  async function ask() {
    setBusy(true);
    setError(null);
    try {
      const ideas = await suggestMeals(pantry, recentTitles(meals), wish, dayKey(new Date()));
      const next = { at: new Date().toISOString(), wish, ideas };
      saveIdeas(household.id, next);
      setSaved(next);
      setOpen(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    saveIdeas(household.id, null);
    setSaved(null);
  }

  const when = saved ? new Date(saved.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;

  return (
    <section className="ideas" aria-label="Meal ideas">
      <div className="ideas__head">
        <h2 className="section-title" style={{ margin: 0 }}>Ideas from your pantry</h2>
        {saved && <button type="button" className="btn text" onClick={clear} disabled={busy}>Clear</button>}
      </div>
      {!saved && (
        <p className="sheet-note" style={{ margin: 0 }}>
          Get dinner ideas that use what you have ({pantry.length} food item{pantry.length === 1 ? '' : 's'} in stock), starting with what expires first.
        </p>
      )}
      <div className="field-row" style={{ alignItems: 'center' }}>
        <label className="ofield on-surface" style={{ flex: 1 }}>
          <span>Anything in mind? (optional)</span>
          <input value={wish} onChange={(e) => setWish(e.target.value)} placeholder="e.g. quick, chicken, no frying" autoComplete="off" />
        </label>
        <button type="button" className="btn filled" onClick={() => void ask()} disabled={busy} style={{ minHeight: 48 }}>
          <Icon name="sparkle" size={18} />{busy ? 'Thinking…' : saved ? 'New ideas' : 'Suggest meals'}
        </button>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      {saved && (
        <>
          <span className="muted" style={{ fontSize: 12 }}>Suggested {when}{saved.wish ? ` · “${saved.wish}”` : ''}</span>
          <div className="ideas__list" aria-busy={busy}>
            {saved.ideas.map((idea, i) => (
              <IdeaCard key={`${idea.title}-${i}`} idea={idea} open={open === i} onToggle={() => setOpen(open === i ? null : i)} dayName={dayName}
                onPlan={() => onPlan(ideaToMeal(idea, items))} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function IdeaCard({ idea, open, onToggle, onPlan, dayName }: { idea: MealIdea; open: boolean; onToggle: () => void; onPlan: () => void; dayName: string }) {
  const need = idea.ingredients.filter((x) => !x.from_pantry);
  const have = idea.ingredients.filter((x) => x.from_pantry);
  return (
    <article className="idea-card">
      <div className="idea-card__top">
        <h3>{idea.title}</h3>
        {idea.minutes ? <span className="muted" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{Math.round(idea.minutes)} min</span> : null}
      </div>
      {idea.why && <p className="idea-card__why">{idea.why}</p>}
      <div className="chips" aria-label="Ingredients">
        {have.map((x) => <span key={`h-${x.name}`} className="ing ing--pantry"><Icon name="check" size={14} />{x.name}</span>)}
        {need.map((x) => <span key={`n-${x.name}`} className="ing ing--missing"><Icon name="plus" size={14} />{x.name}</span>)}
      </div>
      {open && idea.steps.length > 0 && (
        <ol className="idea-card__steps">
          {idea.steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
      )}
      <div className="idea-card__actions">
        <button type="button" className="btn tonal" onClick={onPlan}>Plan for {dayName}</button>
        {idea.steps.length > 0 && <button type="button" className="btn text" onClick={onToggle} aria-expanded={open}>{open ? 'Hide steps' : 'How to cook'}</button>}
      </div>
    </article>
  );
}
