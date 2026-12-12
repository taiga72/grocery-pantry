import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useKeyboardInset } from '../lib/useKeyboardInset';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { useMonthSpending } from '../data/history';
import { expiringSoon, inPantry, isLow, needsCategory, notificationSettings, levelOf, levelText, pendingEntry } from '../data/pantry';
import type { Item, ListEntry } from '../data/types';
import { peso } from '../lib/format';
import { stockText } from './pantry/stockText';
import { AddPantryItemSheet } from './pantry/AddPantryItemSheet';
import { EditLocationsSheet } from './pantry/EditLocationsSheet';
import { AssignCategorySheet } from './pantry/AssignCategorySheet';
import { BatchSheet } from './pantry/BatchSheet';
import { ItemSheet } from './ItemDetails';
import { AislesCard } from './settings/AislesCard';

export function Pantry() {
  const { locations, items, entries, household, categories } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [editingLocations, setEditingLocations] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const uncategorized = needsCategory(items, categories);
  // Batch edit: null when not selecting, otherwise the picked item ids.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [batch, setBatch] = useState<'category' | 'move' | null>(null);
  const [query, setQuery] = useState('');
  const q = norm(query.trim());
  const searching = q.length > 0;

  const visible = locations.filter((l) => !l.archived);
  const openId = params.get('item');
  const openItem = openId ? items.find((i) => i.id === openId) : undefined;
  const active = visible.find((l) => l.name === params.get('tab')) ?? visible.find((l) => l.id === openItem?.location_id) ?? visible[0];
  const itemHref = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('item', id);
    return `?${next}`;
  };
  useKeyboardInset();
  const closeItem = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('item'); return n; }, { replace: true });
  // "Running low" is a view across every spot, opened from the first tab.
  const lowAll = items.filter(isLow).sort((a, b) => a.name.localeCompare(b.name));
  const showingLow = !searching && params.get('view') === 'low';
  const isHousehold = !showingLow && active?.kind === 'household';
  const here = showingLow ? lowAll : items.filter((i) => inPantry(i) && i.location_id === active?.id).sort((a, b) => a.name.localeCompare(b.name));
  const useSoon = showingLow ? [] : expiringSoon(here, notificationSettings(household).expiryDaysBefore);
  const lowToAdd = lowAll.filter((i) => !pendingEntry(entries, i.id));

  const selecting = picked != null;
  const pickedItems = here.filter((i) => picked?.has(i.id));
  const togglePick = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPicked = selecting && here.length > 0 && pickedItems.length === here.length;

  async function applyBatch(id: string) {
    const list = pickedItems;
    const kind = batch;
    setBatch(null);
    setPicked(null);
    const things = list.length === 1 ? list[0].name : `${list.length} items`;
    try {
      if (kind === 'category') {
        await actions.updateItems(list, { category_id: id });
        const name = categories.find((c) => c.id === id)?.name ?? 'category';
        snack(`${things} → ${name}`, { action: { label: 'Undo', onClick: () => void actions.restoreItems(list, ['category_id']) } });
      } else {
        await actions.updateItems(list, { location_id: id });
        const name = locations.find((l) => l.id === id)?.name ?? 'there';
        snack(`Moved ${things} to ${name}`, { action: { label: 'Undo', onClick: () => void actions.restoreItems(list, ['location_id']) } });
      }
    } catch {
      snack(`Couldn't change ${things}. Check your connection.`);
    }
  }

  async function addLowToList() {
    const list = lowToAdd;
    const added: ListEntry[] = [];
    try {
      for (const i of list) {
        const e = await actions.addItemToList(i);
        if (e) added.push(e);
      }
      snack(`Added ${added.length} to your list`, {
        action: { label: 'Undo', onClick: () => void Promise.all(added.map((e) => actions.removeEntry(e))) },
      });
    } catch {
      snack(`Added ${added.length}, then lost the connection.`);
    }
  }

  async function addPickedToList() {
    const list = pickedItems;
    setPicked(null);
    let added = 0;
    try {
      for (const i of list) if (await actions.addItemToList(i)) added++;
      const skipped = list.length - added;
      snack(`Added ${added} to the list${skipped ? ` · ${skipped} already on it` : ''}`);
    } catch {
      snack(`Added ${added}, then lost the connection.`);
    }
  }

  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active?.id, showingLow]);

  const sections = new Map<string, Item[]>();
  // Household sections in the mockup's order (Cleaning, then Bathroom), others alphabetically after.
  const SECTION_ORDER = ['Cleaning', 'Bathroom', 'Kitchen', 'Laundry'];
  const rank = (s: string | null) => { const r = SECTION_ORDER.indexOf(s ?? ''); return r < 0 ? SECTION_ORDER.length : r; };
  // Food tabs group by category (in the category order from Settings); the Household tab keeps its sections.
  const cat = (i: Item) => categories.find((c) => c.id === i.category_id && !c.archived) ?? null;
  const catRank = (i: Item) => cat(i)?.sort ?? Number.MAX_SAFE_INTEGER;
  const ordered = isHousehold
    ? [...here].sort((a, b) => rank(a.section) - rank(b.section) || (a.section ?? '').localeCompare(b.section ?? ''))
    : [...here].sort((a, b) => catRank(a) - catRank(b) || a.name.localeCompare(b.name));
  for (const i of ordered) {
    const key = isHousehold ? (i.section ?? 'Other') : (cat(i)?.name ?? 'No category');
    sections.set(key, [...(sections.get(key) ?? []), i]);
  }

  // Searching looks through every spot at once: item name, category, or household section.
  const found = searching
    ? items.filter((i) => inPantry(i) && [i.name, cat(i)?.name, i.section].some((t) => t && norm(t).includes(q))).sort((a, b) => a.name.localeCompare(b.name))
    : [];
  if (searching || showingLow) {
    sections.clear();
    for (const l of visible) {
      const list = (searching ? found : lowAll).filter((i) => i.location_id === l.id);
      if (list.length) sections.set(l.name, list);
    }
  }

  /** Flips an item between Have it and Running low, with undo. */
  async function setLevel(i: Item, to: number) {
    const next = { ...i, stock_qty: to, stock_unit: '%', stock_note: null, track_stock: true };
    try {
      const added = await actions.updateItem(i, { stock_qty: to, stock_unit: '%', stock_note: null, track_stock: true });
      // Got it means you have it again, so it comes off the shopping list too.
      const waiting = to > 0 ? pendingEntry(entries, i.id) : undefined;
      if (waiting) await actions.removeEntry(waiting);
      snack(`${i.name}: ${levelText(to).toLowerCase()}${added ? ' · added to your list' : waiting ? ' · taken off your list' : ''}`, {
        action: { label: 'Undo', onClick: () => {
          void actions.updateItem(next, { stock_qty: i.stock_qty, stock_unit: i.stock_unit, stock_note: i.stock_note });
          if (waiting) void actions.restoreEntry(waiting);
        } },
      });
    } catch {
      snack(`Couldn't update ${i.name}. Check your connection.`);
    }
  }

  async function addToList(i: Item) {
    const waiting = pendingEntry(entries, i.id);
    // The cart is a toggle: tapping it again takes the item back off your list.
    if (waiting) {
      try {
        await actions.removeEntry(waiting);
        snack(`Took ${i.name} off your list`, { action: { label: 'Undo', onClick: () => void actions.restoreEntry(waiting) } });
      } catch {
        snack(`Couldn't update your list. Check your connection.`);
      }
      return;
    }
    try {
      const e = await actions.addItemToList(i);
      if (e) snack(`Added ${i.name} to your list`, { action: { label: 'Undo', onClick: () => void actions.removeEntry(e) } });
    } catch {
      snack(`Couldn't add ${i.name}. Check your connection.`);
    }
  }

  return (
    <div className="screen">
      {selecting ? (
        <header className="small-bar select-bar-top sheet-grab">
          <button className="icon-btn" aria-label="Stop selecting" onClick={() => setPicked(null)}><Icon name="close" /></button>
          <h1>{pickedItems.length ? `${pickedItems.length} selected` : 'Select items'}</h1>
          <button type="button" className="btn text" onClick={() => setPicked(allPicked ? new Set() : new Set(here.map((i) => i.id)))}>
            {allPicked ? 'Clear' : 'Select all'}
          </button>
        </header>
      ) : (
        <header className="small-bar sheet-grab" style={{ paddingLeft: 16 }}>
          <h1>Pantry</h1>
          <button className="icon-btn" aria-label="Select items" onClick={() => setPicked(new Set())} disabled={!here.length || searching}><Icon name="select" /></button>
          <button className="icon-btn" aria-label="Edit locations" onClick={() => setEditingLocations(true)}><Icon name="edit" /></button>
        </header>
      )}
      {!searching && (
        <div ref={tabsRef} className="tabs" role="tablist" aria-label="Locations">
          <button role="tab" className={`tab--low${lowAll.length ? "" : " tab--none"}`} aria-selected={showingLow} onClick={() => { setParams({ view: 'low' }, { replace: true }); if (selecting) setPicked(new Set()); }}>
            Running low<span className="count">{lowAll.length}</span>
          </button>
          {visible.map((l) => (
            <button key={l.id} role="tab" aria-selected={!showingLow && l.id === active?.id} onClick={() => { setParams({ tab: l.name }, { replace: true }); if (selecting) setPicked(new Set()); }}>
              {l.name}<span className="count">{items.filter((i) => inPantry(i) && i.location_id === l.id).length}</span>
            </button>
          ))}
        </div>
      )}
      <div className="scroll with-bottom-bar" role="tabpanel" aria-label={showingLow ? 'Running low' : active?.name} style={{ paddingTop: 16, gap: 16 }}>
        {searching && (
          <p className="search-note" role="status">
            {found.length ? `${found.length} match${found.length === 1 ? '' : 'es'} across all your spots` : `Nothing matching "${query.trim()}" in your pantry.`}
          </p>
        )}
        {searching && !found.some((i) => norm(i.name) === q) && (
          <button type="button" className="search-add" onClick={() => setAdding(true)}>
            <span className="search-add__icon" aria-hidden="true"><Icon name="plus" size={20} /></span>
            <span>Add "{query.trim()}"</span>
          </button>
        )}
        {showingLow && lowAll.length > 0 && !selecting && (
          <div className="low-card">
            <span className="low-card__text">
              <b>{lowAll.length} running low</b>
              <small>{lowAll.length - lowToAdd.length ? `${lowAll.length - lowToAdd.length} already on your list` : 'Across all your spots'}</small>
            </span>
            <button type="button" className="btn filled" onClick={() => void addLowToList()} disabled={!lowToAdd.length}>
              <Icon name={lowToAdd.length ? 'cart' : 'cartCheck'} size={18} />{lowToAdd.length ? `Add ${lowToAdd.length} to list` : 'All on your list'}
            </button>
          </div>
        )}
        {!searching && isHousehold && <HouseholdSpendingCard budget={household.monthly_budget} />}

        {!selecting && !searching && !showingLow && <AislesCard />}

        {uncategorized.length > 0 && !selecting && !searching && !showingLow && (
          <button type="button" className="needs-cat" onClick={() => setAssigning(true)}>
            <Icon name="tag" size={18} />
            <span>
              {uncategorized.length === 1 ? `${uncategorized[0].name} needs a category` : `${uncategorized.length} items need a category`}
              {uncategorized.length > 1 && <small>{uncategorized.slice(0, 3).map((i) => i.name).join(', ')}{uncategorized.length > 3 ? '…' : ''}</small>}
            </span>
            <b>Assign</b>
          </button>
        )}

        {useSoon.length > 0 && !searching && (
          <section className="use-soon" aria-labelledby="use-soon-title">
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span id="use-soon-title" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 500 }}><Icon name="clock" size={18} />Use soon</span>
              <Link to="/reminders" className="use-soon__link">All reminders</Link>
            </span>
            {useSoon.map(({ item, days }) => (
              <Link key={item.id} to={itemHref(item.id)} replace style={{ fontSize: 16, color: 'inherit' }}>
                {item.name} <span className="use-soon__when">· {days < 0 ? 'past its date' : days === 0 ? 'use today' : `use within ${days} day${days === 1 ? '' : 's'}`}</span>
              </Link>
            ))}
          </section>
        )}

        {[...sections.entries()].map(([section, list]) => (
          <section key={section || 'all'} className="group" aria-label={section || active?.name}>
            {section && <div className="group__head"><h2>{section}</h2>{!isHousehold && <span>{list.length}</span>}</div>}
            <div className="ptiles">
              {list.map((i) => {
                const low = isLow(i);
                const waiting = !!pendingEntry(entries, i.id);
                const level = i.stock_note ? null : levelOf(i);
                const counted = level != null;
                const amount = counted ? (
                  <span className={`ptile__state${level <= 0 ? ' ptile__state--low' : ''}`}>{levelText(level)}</span>
                ) : (
                  <span className="ptile__note">{stockText(i)}</span>
                );
                if (selecting) {
                  const on = picked.has(i.id);
                  return (
                    <button key={i.id} type="button" className={`ptile ptile--pick${low ? ' ptile--low' : ''}`} aria-pressed={on} onClick={() => togglePick(i.id)}>
                      <span className="pick-box" aria-hidden="true">{on && <Icon name="check" size={16} strokeWidth={2.6} />}</span>
                      <span className="ptile__link">
                        <span className="ptile__top">
                          <span className="ptile__name">{i.name}</span>
                          {low && !counted && <span className="ptile__low">Low</span>}
                        </span>
                        {amount}
                      </span>
                    </button>
                  );
                }
                return (
                  <div key={i.id} className={`ptile${low ? ' ptile--low' : ''}`}>
                    <Link to={itemHref(i.id)} replace className="ptile__link" aria-label={`${i.name}, ${stockText(i)}${low ? ', running low' : ''}`}>
                      <span className="ptile__top">
                        <span className="ptile__name">{i.name}</span>
                        {low && !counted && <span className="ptile__low">Low</span>}
                      </span>
                      {isHousehold || !i.section ? null : <span className="ptile__sub">{i.section}</span>}
                      {amount}
                    </Link>
                    <span className="ptile__ctl">
                      <button type="button" className={`state-btn${counted && level <= 0 ? ' state-btn--low' : ''}`}
                        aria-label={counted && level <= 0 ? `${i.name}: have it again` : `${i.name} is running low`}
                        onClick={() => void setLevel(i, counted && level <= 0 ? 100 : 0)}>
                        {counted && level <= 0 ? 'Got it' : 'Low'}
                      </button>
                      <button type="button" className={`round-btn round-btn--cart${low && !waiting ? ' hot' : ''}${waiting ? ' on' : ''}`}
                        aria-label={waiting ? `Take ${i.name} off the list` : `Add ${i.name} to list`} aria-pressed={waiting}
                        onClick={() => void addToList(i)}>
                        <Icon name={waiting ? 'cartCheck' : 'cart'} size={18} />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        {showingLow && here.length === 0 && (
          <p className="placeholder">Nothing is running low. Tap Low on an item when it's nearly out, and it shows up here.</p>
        )}
        {!showingLow && here.length === 0 && (
          <p className="placeholder">
            Nothing in {active?.name ?? 'here'} yet. Items you check off land here when you finish a trip, or tap + below.
          </p>
        )}
      </div>

      {selecting ? (
        <div className="batch-bar" role="toolbar" aria-label="Change selected items">
          <button type="button" onClick={() => setBatch('category')} disabled={!pickedItems.length}><Icon name="tag" size={20} />Category</button>
          <button type="button" onClick={() => setBatch('move')} disabled={!pickedItems.length}><Icon name="pantry" size={20} />Move</button>
          <button type="button" onClick={() => void addPickedToList()} disabled={!pickedItems.length}><Icon name="cart" size={20} />Add to list</button>
        </div>
      ) : (
        <div className="pantry-dock">
          <div className="pantry-search" role="search">
            <Icon name="search" size={20} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search everything you have"
              aria-label="Search the pantry" enterKeyHint="search" autoComplete="off" />
            {query && <button type="button" className="pantry-search__clear" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="close" size={18} /></button>}
          </div>
          <button type="button" className="pantry-dock__add" aria-label={isHousehold ? 'Add household item' : 'Add item'} onClick={() => setAdding(true)}>
            <Icon name="plus" size={26} strokeWidth={2.4} />
          </button>
        </div>
      )}
      {batch && <BatchSheet mode={batch} count={pickedItems.length} currentLocationId={active?.id ?? null} onPick={(id) => void applyBatch(id)} onClose={() => setBatch(null)} />}

      {adding && active && <AddPantryItemSheet location={active} initialName={searching ? query.trim() : ''} onClose={() => setAdding(false)} />}
      {assigning && <AssignCategorySheet items={uncategorized} onClose={() => setAssigning(false)} />}
      {editingLocations && <EditLocationsSheet onClose={() => setEditingLocations(false)} />}
      {openId && <ItemSheet id={openId} onClose={closeItem} />}
    </div>
  );
}

function HouseholdSpendingCard({ budget }: { budget: number }) {
  const month = new Date().toLocaleDateString('en-US', { month: 'long' });
  const spend = useMonthSpending();
  return (
    <section className="card" aria-label="Household spending" style={{ gap: 4 }}>
      <span className="muted" style={{ fontSize: 14 }}>Household spending, {month}</span>
      {spend && spend.receipts > 0 ? (
        <>
          <span style={{ fontSize: 22 }}>{peso(Math.round(spend.household))}</span>
          {spend.names.length > 0 && <span style={{ fontSize: 14 }}>{spend.names.slice(0, 3).join(', ')}{spend.names.length > 3 ? ` and ${spend.names.length - 3} more` : ''}</span>}
        </>
      ) : (
        <span style={{ fontSize: 16 }}>
          Shows here once you <Link to="/scan?mode=receipt">scan receipts</Link>
        </span>
      )}
      <span className="muted" style={{ fontSize: 14 }}>Part of your {peso(budget)} monthly limit</span>
    </section>
  );
}

/** Lower case without accents, so "pina" finds "Piña". */
function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}
