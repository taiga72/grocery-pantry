import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { isColorCheckError, useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { CATEGORY_COLORS, type Category, type CategoryColor } from '../../data/types';
import { initial } from '../../lib/format';

const COLOR_NAMES: Record<CategoryColor, string> = {
  red: 'Coral', green: 'Green', orange: 'Orange', blue: 'Blue', purple: 'Lilac', pink: 'Pink',
  teal: 'Teal', yellow: 'Yellow', lime: 'Lime', brown: 'Brown', neutral: 'Grey',
};

/** Rename, recolour, hide, delete or add shopping categories. */
export function CategoriesCard() {
  const { categories, items, entries } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [newName, setNewName] = useState('');
  const [coloring, setColoring] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  async function rename(c: Category, name: string) {
    const n = name.trim();
    if (!n || n === c.name) return;
    try {
      await actions.updateCategory(c, { name: n, short_name: c.short_name === c.name ? n : c.short_name });
    } catch (e) {
      snack(e instanceof Error ? e.message : "Couldn't rename");
    }
  }

  async function recolor(c: Category, color: CategoryColor) {
    setColoring(null);
    try {
      await actions.updateCategory(c, { color });
    } catch (e) {
      snack(isColorCheckError(e) ? 'That colour needs the category-colors SQL first (see Settings help).' : "Couldn't change the colour");
    }
  }

  async function remove(c: Category) {
    setDeleting(null);
    try {
      await actions.deleteCategory(c);
      snack(`Deleted ${c.name}`);
    } catch (e) {
      snack(e instanceof Error ? e.message : "Couldn't delete");
    }
  }

  const usedBy = (c: Category) => items.filter((i) => !i.archived && i.category_id === c.id).length + entries.filter((e) => !e.item_id && e.category_id === c.id).length;

  return (
    <section className="card" aria-labelledby="cats-title">
      <h2 id="cats-title" style={{ fontSize: 14, fontWeight: 500, color: 'var(--md-on-surface-variant)' }}>Categories</h2>
      {categories.map((c) => (
        <div key={c.id} className="cat-edit" style={{ opacity: c.archived ? 0.6 : 1 }}>
          <button type="button" className={`avatar avatar--${c.color} cat-edit__color`} aria-label={`Colour of ${c.name}: ${COLOR_NAMES[c.color]}. Change`} onClick={() => setColoring(c)}>
            {initial(c.name)}
          </button>
          <label className="ofield" style={{ flex: 1, minWidth: 0 }}>
            <span className="vh">Category name</span>
            <input defaultValue={c.name} onBlur={(e) => void rename(c, e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              style={{ height: 44 }} />
          </label>
          {c.archived && (
            <button type="button" className="btn text" style={{ padding: '0 8px' }} onClick={() => void actions.updateCategory(c, { archived: false }).catch(() => snack("Couldn't update"))}>
              Show
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}><Icon name="trash" size={20} /></button>
        </div>
      ))}
      <form style={{ display: 'flex', gap: 8, alignItems: 'center' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) return;
          void actions.addCategory(newName).then(() => setNewName('')).catch((err) => snack(err instanceof Error ? err.message : "Couldn't add"));
        }}>
        <label className="ofield" style={{ flex: 1 }}><span className="vh">New category</span>
          <input placeholder="New category" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ height: 44 }} />
        </label>
        <button className="btn tonal" disabled={!newName.trim()}><Icon name="plus" size={18} />Add</button>
      </form>
      <p className="muted" style={{ fontSize: 12 }}>Tap a letter to change its colour. The bin lets you delete a category or just hide it from Add item.</p>

      {coloring && (
        <BottomSheet title={`Colour for ${coloring.name}`} onClose={() => setColoring(null)}>
          <div className="color-grid" role="group" aria-label="Colours">
            {CATEGORY_COLORS.map((col) => (
              <button key={col} type="button" className={`avatar avatar--${col} color-grid__dot`} aria-pressed={coloring.color === col}
                aria-label={COLOR_NAMES[col]} onClick={() => void recolor(coloring, col)}>
                {coloring.color === col ? <Icon name="check" size={20} strokeWidth={2.6} /> : initial(coloring.name)}
              </button>
            ))}
          </div>
        </BottomSheet>
      )}

      {deleting && (
        <BottomSheet title={`Delete ${deleting.name}?`} onClose={() => setDeleting(null)}>
          <p className="sheet-note">
            {usedBy(deleting)
              ? `${usedBy(deleting)} item${usedBy(deleting) === 1 ? '' : 's'} use it. They stay in your pantry and lists without a category, and Pantry will ask you to pick a new one.`
              : 'Nothing uses it right now.'}
            {' '}Past receipts keep their amounts but drop out of this category on Budget. To keep it out of the way without losing anything, Hide it instead.
          </p>
          <div className="sheet__actions">
            <button type="button" className="btn text" onClick={() => { const c = deleting; setDeleting(null); void actions.updateCategory(c, { archived: true }); }}>Hide instead</button>
            <button type="button" className="btn filled danger" onClick={() => void remove(deleting)}>Delete</button>
          </div>
        </BottomSheet>
      )}
    </section>
  );
}
