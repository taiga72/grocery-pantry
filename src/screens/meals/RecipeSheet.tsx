import { useEffect, useRef, useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { ingredientState, linkIngredients, useMealActions } from '../../data/meals';
import type { Meal, MealIngredient } from '../../data/types';
import { stepsToNotes } from '../../lib/cooking';
import { errorText } from '../../lib/errors';
import { prepareFile, type PreparedImage } from '../../lib/image';
import { readRecipe, type ParsedRecipe } from '../../lib/scanApi';
import type { SharedRecipe } from '../../lib/shareInbox';
import { IngredientList } from './IngredientList';

const MAX_PHOTOS = 4;

/** What the sheet opens with: nothing (pick a link or photos), or a recipe the Scan screen already read. */
export interface RecipeStart { recipe: ParsedRecipe; source: string }

/**
 * Add a recipe: paste a link or pick screenshots / photos, then check what was read against the
 * pantry (Have it / On your list / Missing) and save it to Your dishes.
 */
export function RecipeSheet({ start, shared, onClose, onSaved }: { start?: RecipeStart; shared?: SharedRecipe; onClose: () => void; onSaved: (meal: Meal) => void }) {
  const [read, setRead] = useState<RecipeStart | null>(start ?? null);
  // A share is read by itself once. "Try another" comes back to the pick screen with it filled in, not read again.
  const autoRead = useRef(!!shared && !shared.tookFirst);
  return read
    ? <RecipeReview start={read} onBack={() => setRead(null)} onClose={onClose} onSaved={onSaved} />
    : <RecipePick onRead={setRead} onClose={onClose} shared={shared} autoRead={autoRead} />;
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'a link'; }
}

function RecipePick({ onRead, onClose, shared, autoRead }: {
  onRead: (r: RecipeStart) => void; onClose: () => void; shared?: SharedRecipe; autoRead: { current: boolean };
}) {
  const [link, setLink] = useState(shared?.url ?? '');
  const [photos, setPhotos] = useState<PreparedImage[]>(shared?.images ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function go(from: { url: string } | { images: PreparedImage[] }) {
    setBusy(true);
    setError(null);
    try {
      const recipe = await readRecipe(from);
      onRead({ recipe, source: 'url' in from ? `from ${hostOf(from.url)}` : `from ${from.images.length > 1 ? `${from.images.length} photos` : 'a photo'}` });
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  // Shared from another app: read it straight away, unless photos were left out (then you check and tap Read).
  useEffect(() => {
    if (!shared || !autoRead.current) return;
    autoRead.current = false;
    if (shared.images?.length) void go({ images: shared.images });
    else if (shared.url) void go({ url: shared.url });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    try {
      const imgs = await Promise.all([...files].slice(0, MAX_PHOTOS).map(prepareFile));
      setPhotos((p) => [...p, ...imgs].slice(0, MAX_PHOTOS));
      setError(null);
    } catch {
      setError("Couldn't open that photo.");
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  if (busy) {
    return (
      <BottomSheet title="Add a recipe" onClose={onClose}>
        <div className="recipe-reading" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <p>Reading the recipe…</p>
          <small>This can take up to a minute.</small>
        </div>
      </BottomSheet>
    );
  }

  const url = link.trim();
  return (
    <BottomSheet title="Add a recipe" onClose={onClose}>
      <form className="recipe-pick" onSubmit={(e) => { e.preventDefault(); if (url) void go({ url }); }}>
        <label className="ofield">
          <span>Recipe link</span>
          <input type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…"
            autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go" />
        </label>
        <button type="submit" className="btn filled" disabled={!url}>Read link</button>
      </form>
      <p className="recipe-or"><span>or</span></p>
      {/* Only while these are still the shared photos: adding or removing one makes it out of date. */}
      {shared?.tookFirst && photos === shared.images && <p className="muted">Kusina reads up to {MAX_PHOTOS} photos at a time, so it took the first {MAX_PHOTOS}.</p>}
      {photos.length > 0 && (
        <div className="recipe-thumbs">
          {photos.map((p, i) => (
            <button key={i} type="button" className="shots__thumb" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((xs) => xs.filter((_, j) => j !== i))}>
              <img src={p.url} alt="" />
            </button>
          ))}
        </div>
      )}
      <div className="recipe-photo-actions">
        {photos.length < MAX_PHOTOS && (
          <button type="button" className="btn tonal" onClick={() => fileRef.current?.click()}>
            <Icon name="image" size={18} />{photos.length ? 'Add another' : 'Choose screenshots or photos'}
          </button>
        )}
        {photos.length > 0 && (
          <button type="button" className="btn filled" onClick={() => void go({ images: photos })}>
            Read {photos.length} photo{photos.length > 1 ? 's' : ''}
          </button>
        )}
      </div>
      <p className="muted recipe-tip">
        Recipe from Instagram, TikTok or Facebook? Screenshot the caption (up to {MAX_PHOTOS} shots, in order). Those apps don't let other apps open their links.
      </p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
    </BottomSheet>
  );
}

function RecipeReview({ start, onBack, onClose, onSaved }: { start: RecipeStart; onBack: () => void; onClose: () => void; onSaved: (meal: Meal) => void }) {
  const { items, entries } = useReadyHousehold();
  const { saveRecipe, addMissingToList } = useMealActions();
  const snack = useSnackbar();
  const { recipe, source } = start;
  const [title, setTitle] = useState(recipe.title.trim());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Link each ingredient to a pantry item by name, so it shows Have it / On your list / Missing.
  const [ingredients, setIngredients] = useState<MealIngredient[]>(() => {
    const linked = linkIngredients(recipe.ingredients.map((x) => x.name), items);
    return linked.map((n, i) => ({ ...n, amount: recipe.ingredients[i]?.amount ?? null })).filter((x) => x.name);
  });
  const states = ingredients.map((ing) => ingredientState(ing, items, entries).state);
  const missing = states.filter((s) => s === 'missing').length;
  const onList = states.filter((s) => s === 'list').length;
  const status = missing ? `${missing} missing` : onList ? `${onList} on your list` : 'you have everything';
  const meta = [recipe.servings ? `Makes ${Math.round(recipe.servings)}` : null, recipe.minutes ? `${Math.round(recipe.minutes)} min` : null, source].filter(Boolean).join(' · ');
  const summary = [recipe.minutes ? `${Math.round(recipe.minutes)} min` : null, source].filter(Boolean).join(' · ');

  async function addMissing() {
    setBusy(true);
    try {
      const n = await addMissingToList({ id: 'new-recipe', household_id: '', date: '', title, notes: null, servings: recipe.servings, ingredients, status: 'saved', created_at: '' } as Meal);
      snack(n ? `Added ${n} to your shopping list` : 'Nothing to add');
    } catch (e) {
      snack(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const meal = await saveRecipe({ title, notes: stepsToNotes(summary || null, recipe.steps), servings: recipe.servings ? Math.round(recipe.servings) : null, ingredients });
      onSaved(meal);
      snack(`Saved ${meal.title} to Your dishes`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Check the recipe" onClose={onClose}>
      <label className="ofield">
        <span>Dish name</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
      </label>
      {meta && <p className="meal-details__meta" style={{ margin: 0 }}>{meta}</p>}
      <section className="meal-details__section" aria-label="Ingredients">
        <h3>Ingredients{ingredients.length ? ` · ${status}` : ''}</h3>
        {ingredients.length ? (
          <IngredientList title={title} ingredients={ingredients} onChange={setIngredients}
            onDrop={(i) => setIngredients((xs) => xs.filter((_, j) => j !== i))} />
        ) : <p className="muted" style={{ margin: 0 }}>No ingredients were found.</p>}
        {missing > 0 && (
          <button type="button" className="btn tonal" onClick={() => void addMissing()} disabled={busy} style={{ marginTop: 10 }}>
            <Icon name="cart" size={18} />Add {missing} missing to your list
          </button>
        )}
      </section>
      <section className="meal-details__section" aria-label="Steps">
        <h3>Steps</h3>
        {recipe.steps.length ? (
          <ol className="meal-details__steps">{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        ) : <p className="muted" style={{ margin: 0 }}>This recipe has no steps. When you cook it, tap "Write the steps for me".</p>}
      </section>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onBack} disabled={busy}>Try another</button>
        <button type="button" className="btn filled" onClick={() => void save()} disabled={busy || !title.trim()}>Save to Your dishes</button>
      </div>
    </BottomSheet>
  );
}
