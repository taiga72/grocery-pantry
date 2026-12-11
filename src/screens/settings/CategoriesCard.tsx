import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { LetterAvatar } from '../../components/LetterAvatar';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import type { Category } from '../../data/types';

/** Rename, hide or add shopping categories. Hidden categories keep their items. */
export function CategoriesCard() {
  const { categories } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [newName, setNewName] = useState('');

  async function rename(c: Category, name: string) {
    const n = name.trim();
    if (!n || n === c.name) return;
    try {
      await actions.updateCategory(c, { name: n, short_name: c.short_name === c.name ? n : c.short_name });
    } catch (e) {
      snack(e instanceof Error ? e.message : "Couldn't rename");
    }
  }

  return (
    <section className="card" aria-labelledby="cats-title">
      <h2 id="cats-title" style={{ fontSize: 14, fontWeight: 500, color: 'var(--md-on-surface-variant)' }}>Categories</h2>
      {categories.map((c) => (
        <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, opacity: c.archived ? 0.6 : 1 }}>
          <LetterAvatar name={c.name} color={c.color} />
          <label className="ofield" style={{ flex: 1 }}>
            <span className="vh">Category name</span>
            <input defaultValue={c.name} onBlur={(e) => void rename(c, e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              style={{ height: 44 }} />
          </label>
          <button type="button" className="btn text" onClick={() => void actions.updateCategory(c, { archived: !c.archived }).catch(() => snack("Couldn't update"))}>
            {c.archived ? 'Show' : 'Hide'}
          </button>
        </div>
      ))}
      <form style={{ display: 'flex', gap: 8, alignItems: 'center' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) return;
          void actions.addCategory(newName).then(() => setNewName('')).catch(() => snack("Couldn't add"));
        }}>
        <label className="ofield"><span className="vh">New category</span>
          <input placeholder="New category" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ height: 44 }} />
        </label>
        <button className="btn tonal" disabled={!newName.trim()}><Icon name="plus" size={18} />Add</button>
      </form>
      <p className="muted" style={{ fontSize: 12 }}>Hidden categories disappear from Add item but keep their items.</p>
    </section>
  );
}
