import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { pendingEntry } from '../data/pantry';
import type { Item } from '../data/types';

export function ItemDetails() {
  const { id } = useParams();
  const { items } = useReadyHousehold();
  const item = items.find((i) => i.id === id);
  const navigate = useNavigate();
  if (!item) {
    return (
      <div className="screen">
        <header className="small-bar"><button className="icon-btn" aria-label="Back" onClick={() => navigate('/pantry')}><Icon name="back" /></button><h1>Not found</h1></header>
        <div className="scroll"><p className="placeholder">This item was removed.</p></div>
      </div>
    );
  }
  return <ItemForm key={item.id} item={item} />;
}

/** Default household sections, in the Pantry's order. */
const HOUSEHOLD_SECTIONS = ['Cleaning', 'Bathroom', 'Kitchen', 'Laundry'];

/** Edit a thing you buy: its name and its category (or section, for household things). Nothing to count. */
function ItemForm({ item }: { item: Item }) {
  const { locations, categories, entries, items: allItems } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const navigate = useNavigate();

  const [name, setName] = useState(item.name);
  const [renaming, setRenaming] = useState(false);
  const [categoryId, setCategoryId] = useState(item.category_id);
  const [section, setSection] = useState<string | null>(item.section);
  const [newSection, setNewSection] = useState('');
  const isHouseholdSpot =
    locations.find((l) => l.id === item.location_id)?.kind === 'household' || categories.find((c) => c.id === item.category_id)?.kind === 'household';
  const sectionChoices = [...new Set([...HOUSEHOLD_SECTIONS, ...allItems.filter((i) => i.section).map((i) => i.section!), ...(item.section ? [item.section] : [])])];
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await actions.updateItem(item, {
        name: name.trim() || item.name,
        category_id: categoryId,
        section: isHouseholdSpot ? (newSection.trim() || section) : item.section,
      });
      navigate(-1);
      snack('Saved.');
    } catch (e) {
      snack(e instanceof Error ? e.message : "Couldn't save");
      setBusy(false);
    }
  }

  const waiting = pendingEntry(entries, item.id);

  return (
    <div className="screen">
      <header className="small-bar item-bar">
        <button className="icon-btn" aria-label="Back" onClick={() => navigate(-1)}><Icon name="back" /></button>
        <button className="icon-btn" style={{ marginLeft: 'auto' }} aria-label="Rename" onClick={() => setRenaming(true)}><Icon name="edit" size={20} /></button>
      </header>

      <div className="scroll with-actions" style={{ gap: 22 }}>
        <div className="item-title">
          <span className="muted">{[isHouseholdSpot ? 'Household' : null, isHouseholdSpot ? (newSection.trim() || section) : categories.find((c) => c.id === categoryId)?.name].filter(Boolean).join(' · ') || 'Pantry item'}</span>
          {renaming ? (
            <label className="ofield on-surface"><span className="vh">Item name</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setRenaming(false)}
                onKeyDown={(e) => { if (e.key === 'Enter') setRenaming(false); }} style={{ height: 52, fontSize: 20, fontWeight: 700 }} />
            </label>
          ) : (
            <h1>{name}</h1>
          )}
          {waiting && <span className="pill-tag" style={{ alignSelf: 'flex-start' }}>On your list</span>}
        </div>
        {isHouseholdSpot ? (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="chip-label" id="det-sec">Section</span>
            <div className="chips" role="group" aria-labelledby="det-sec">
              {sectionChoices.map((sname) => {
                const on = !newSection.trim() && section === sname;
                return (
                  <button key={sname} type="button" className="fchip" aria-pressed={on} onClick={() => { setSection(on ? null : sname); setNewSection(''); }}>
                    {on && <Icon name="check" size={18} strokeWidth={2.4} />}{sname}
                  </button>
                );
              })}
            </div>
            <label className="ofield"><span>Or a new section</span>
              <input value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="e.g. Garden" autoComplete="off" />
            </label>
          </section>
        ) : (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label" id="det-cat">Category</span>
          <div className="chips" role="group" aria-labelledby="det-cat">
            {categories.filter((c) => !c.archived || c.id === categoryId).map((c) => (
              <button key={c.id} type="button" className="fchip" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
                {categoryId === c.id && <Icon name="check" size={18} strokeWidth={2.4} />}{c.name}
              </button>
            ))}
          </div>
        </section>
        )}

      </div>

      <div className="bottom-actions">
        <button type="button" className="btn filled" style={{ flex: 1, minHeight: 48 }} onClick={() => void save()} disabled={busy}>Save</button>
      </div>
    </div>
  );
}
