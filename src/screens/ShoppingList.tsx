import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PantryButton } from '../components/PantryButton';
import { Icon } from '../components/Icon';
import { LetterAvatar } from '../components/LetterAvatar';
import { useSnackbar } from '../components/Snackbar';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { groupByCategory, listProgress } from '../data/selectors';
import type { Category, Item, ListEntry } from '../data/types';
import { qtyLabel } from '../lib/format';
import { stockText } from './pantry/stockText';
import { bestMatches } from '../lib/match';
import { AddItemSheet } from './list/AddItemSheet';
import { EditEntrySheet } from './list/EditEntrySheet';
import { FinishTripSheet } from './list/FinishTripSheet';

export function ShoppingList() {
  const { entries, categories, items, locations } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<ListEntry | null>(null);
  const [finishing, setFinishing] = useState(false);
  const adding = params.get('add') != null;
  const addName = params.get('add') || '';
  const openAdd = (name = '') => setParams({ add: name }, { replace: false });
  const closeAdd = () => setParams({}, { replace: true });

  // One list: older entries may still be filed as Weekly or Every 2 weeks; they all show together.
  const current = entries;
  // Plain checklist: progress counts items, not pesos (prices come from the receipt scan).
  const listed = listProgress(current);
  const progress = { ...listed, percent: listed.total ? Math.round((listed.checked / listed.total) * 100) : 0 };
  const groups = groupByCategory(current, categories);

  async function toggle(e: ListEntry) {
    const checking = !e.checked_at;
    try {
      await actions.setChecked(e, checking);
      if (checking) {
        snack(`${e.name} checked off`, {
          action: { label: 'Undo', onClick: () => void actions.setChecked({ ...e, checked_at: new Date().toISOString() }, false).catch(() => snack("Couldn't undo")) },
        });
      }
    } catch {
      snack(`Couldn't update ${e.name}. Check your connection.`);
    }
  }

  async function clearAll() {
    try {
      const gone = await actions.clearList(current);
      snack(`Cleared ${gone.length} item${gone.length === 1 ? '' : 's'}. Your list is empty.`, {
        action: { label: 'Undo', onClick: () => void actions.restoreEntries(gone).catch(() => snack("Couldn't undo")) },
      });
    } catch {
      snack("Couldn't clear the list. Check your connection.");
    }
  }

  const q = query.trim();
  const [searching, setSearching] = useState(false);
  const R = 31, C = 2 * Math.PI * R;
  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}>
        <h1>Shopping list</h1>
        <button className="icon-btn" style={{ marginLeft: 'auto' }} aria-label={searching ? 'Close search' : 'Search list and pantry'} aria-expanded={searching}
          onClick={() => { setSearching((v) => !v); setQuery(''); }}>
          <Icon name={searching ? 'close' : 'search'} />
        </button>
        <PantryButton />
      </header>
      <div className="list-head">
        {searching && (
          <div role="search" className="search-pill">
            <Icon name="search" size={20} />
            <input type="search" placeholder="Search list and pantry" aria-label="Search list and pantry" value={query} autoFocus
              onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" />
            {q && <button className="icon-btn" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="close" size={20} /></button>}
          </div>
        )}
        {!q && (
          <>
            <section className="card dark cart-card" aria-label="Cart summary">
              <span className="cart-card__text">
                <span className="muted" style={{ fontSize: 13 }}>In your cart</span>
                <span className="money">{progress.checked} <small>of {progress.total} item{progress.total === 1 ? '' : 's'}</small></span>
                <span className="muted" style={{ fontSize: 13 }}>{progress.total === 0 ? 'Nothing on your list' : progress.checked === progress.total ? 'Got everything' : `${progress.total - progress.checked} to go`}</span>
                <span className="cart-card__pills">
                  {progress.checked === 0 && (
                    <Link to="/scan?mode=receipt" className="pill-tag cart-card__scan"><Icon name="receipt" size={16} />Scan a receipt</Link>
                  )}
                  {current.length > 0 && (
                    <button type="button" className="pill-tag cart-card__scan clear-list-btn" onClick={() => void clearAll()}><Icon name="trash" size={16} />Clear list</button>
                  )}
                </span>
              </span>
              <svg role="progressbar" aria-label="Cart progress" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}
                width="78" height="78" viewBox="0 0 78 78" className="cart-card__ring">
                <circle cx="39" cy="39" r={R} fill="none" stroke="#3A3A3E" strokeWidth="9" />
                {progress.percent > 0 && (
                  <circle className="ring-fill" cx="39" cy="39" r={R} fill="none" style={{ stroke: "var(--lime)" }} strokeWidth="9" strokeLinecap="round"
                    strokeDasharray={`${(C * progress.percent) / 100} 999`} transform="rotate(-90 39 39)" />
                )}
                <text x="39" y="44" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="700" fontFamily="inherit">{progress.percent}%</text>
              </svg>
            </section>
          </>
        )}
      </div>

      <div className="scroll with-fab" style={{ paddingTop: 4, gap: 16 }}>
        {q ? (
          <SearchResults query={q} entries={entries} items={items} categories={categories}
            locationName={(id) => locations.find((l) => l.id === id)?.name}
            onToggle={(e) => void toggle(e)} onEdit={setEditing}
            onOpenItem={(i) => navigate(`/pantry/item/${i.id}`)}
            onAdd={() => openAdd(q)} />
        ) : (
          <>
            {groups.map((g) => (
              <section key={g.category?.id ?? 'other'} className="group" aria-labelledby={`g-${g.category?.id ?? 'other'}`}>
                <div className="group__head"><h2 id={`g-${g.category?.id ?? 'other'}`}>{g.category?.name ?? 'Other'}</h2><span>{g.entries.length}</span></div>
                <div className="group__body">
                  {g.entries.map((e) => (
                    <EntryRow key={e.id} entry={e} color={g.category?.color} onToggle={() => void toggle(e)} onEdit={() => setEditing(e)} />
                  ))}
                </div>
              </section>
            ))}
            {current.length === 0 && (
              <div className="search-empty"><p>Your list is empty. During the week, tap the cart on anything in Pantry you'll need next trip, or add items here.</p></div>
            )}
            {current.length > 0 && <p className="muted" style={{ fontSize: 12, textAlign: 'center' }}>Tip: press and hold an item to edit or remove it.</p>}
            <Link to="/trips" className="btn text" style={{ alignSelf: 'center' }}><Icon name="history" size={18} />Past trips</Link>
          </>
        )}
      </div>

      {progress.checked > 0 && !q ? (
        <div className="list-actions">
          <button className="btn filled list-actions__finish" onClick={() => setFinishing(true)}>
            <Icon name="check" size={20} />Finish trip · {progress.checked} item{progress.checked === 1 ? '' : 's'}
          </button>
          <button className="list-actions__add" aria-label="Add item" onClick={() => openAdd(q)}><Icon name="plus" size={24} /></button>
        </div>
      ) : (
        <button className="fab" onClick={() => openAdd(q)}><Icon name="plus" size={24} /><span>Add item</span></button>
      )}

      {adding && <AddItemSheet list="weekly" initialName={addName} onClose={() => { closeAdd(); setQuery(''); }} />}
      {editing && <EditEntrySheet entry={editing} onClose={() => setEditing(null)} />}
      {finishing && <FinishTripSheet onClose={() => setFinishing(false)} />}
    </div>
  );
}

function EntryRow({ entry, color, onToggle, onEdit, listLabel }: {
  entry: ListEntry; color?: Category['color']; onToggle: () => void; onEdit: () => void; listLabel?: string;
}) {
  const press = useLongPress(onEdit);
  const sub = [listLabel, qtyLabel(entry)].filter(Boolean).join(' · ');
  const id = `entry-${entry.id}`;
  return (
    <div className={`row row--check${entry.checked_at ? ' row--done' : ''}`} {...press.handlers}
      onClick={() => { if (!press.fired()) onToggle(); }}
      onContextMenu={(ev) => { ev.preventDefault(); onEdit(); }}>
      <input className="cb" type="checkbox" checked={!!entry.checked_at} aria-labelledby={id}
        onClick={(ev) => ev.stopPropagation()} onChange={onToggle} />
      <LetterAvatar name={entry.name} color={color} />
      <span className="row__text" id={id}>
        <span className={`row__title${entry.checked_at ? ' done' : ''}`}>{entry.name}</span>
        {sub && <span className="row__sub">{sub}</span>}
      </span>
      <button type="button" className="icon-btn row__edit vh-until-focus" aria-label={`Edit ${entry.name}`} onClick={(ev) => { ev.stopPropagation(); onEdit(); }}>
        <Icon name="more" size={20} />
      </button>
    </div>
  );
}

function SearchResults({ query, entries, items, categories, locationName, onToggle, onEdit, onOpenItem, onAdd }: {
  query: string; entries: ListEntry[]; items: Item[]; categories: Category[];
  locationName: (id: string | null) => string | undefined;
  onToggle: (e: ListEntry) => void; onEdit: (e: ListEntry) => void; onOpenItem: (i: Item) => void; onAdd: () => void;
}) {
  const color = (id: string | null) => categories.find((c) => c.id === id)?.color;
  const listHits = bestMatches(query, entries, (e) => e.name);
  const onListItemIds = new Set(entries.map((e) => e.item_id));
  const pantryHits = bestMatches(query, items.filter((i) => !i.archived && i.location_id && (i.track_stock || i.stock_qty != null || i.stock_note || !onListItemIds.has(i.id))), (i) => i.name);

  return (
    <>
      {listHits.length > 0 && (
        <section className="group">
          <div className="group__head"><h2>On your list</h2></div>
          <div className="group__body">
            {listHits.map((e) => (
              <EntryRow key={e.id} entry={e} color={color(e.category_id)} onToggle={() => onToggle(e)} onEdit={() => onEdit(e)} />
            ))}
          </div>
        </section>
      )}
      {pantryHits.length > 0 && (
        <section className="group">
          <div className="group__head"><h2>In the pantry</h2></div>
          <div className="group__body">
            {pantryHits.map((i) => (
              <button key={i.id} type="button" className="row" style={{ width: '100%', border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer' }} onClick={() => onOpenItem(i)}>
                <LetterAvatar name={i.name} color={color(i.category_id)} />
                <span className="row__text">
                  <span className="row__title">{i.name}</span>
                  <span className="row__sub">{[locationName(i.location_id), i.stock_note ?? (i.stock_qty != null ? stockText(i) : null)].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="search-empty">
        {!listHits.length && !pantryHits.length && <p>Nothing called “{query}” yet.</p>}
        <button className="btn tonal" onClick={onAdd}><Icon name="plus" size={18} />Add “{query}” to the list</button>
      </div>
    </>
  );
}

/** Press-and-hold (500 ms) without moving opens the editor; the click that follows is swallowed. */
function useLongPress(onLong: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const firedRef = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const cancel = () => { clearTimeout(timer.current); start.current = null; };
  return {
    fired: () => { const f = firedRef.current; firedRef.current = false; return f; },
    handlers: {
      onPointerDown: (e: PointerEvent) => {
        firedRef.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => { firedRef.current = true; navigator.vibrate?.(10); onLong(); }, 500);
      },
      onPointerMove: (e: PointerEvent) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
    },
  };
}
