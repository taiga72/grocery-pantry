import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { LetterAvatar } from '../components/LetterAvatar';
import { useSnackbar } from '../components/Snackbar';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { groupByCategory, listEntries, listProgress } from '../data/selectors';
import { LIST_LABELS, type Category, type Item, type ListEntry, type ListKind } from '../data/types';
import { formatQty, initial, peso, qtyLabel } from '../lib/format';
import { bestMatches } from '../lib/match';
import { AddItemSheet } from './list/AddItemSheet';
import { EditEntrySheet } from './list/EditEntrySheet';
import { FinishTripSheet } from './list/FinishTripSheet';

const LIST_KEY = 'gp.list';

export function ShoppingList() {
  const { entries, categories, items, locations, me } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [list, setListState] = useState<ListKind>(() => (localStorage.getItem(LIST_KEY) as ListKind) || 'weekly');
  const setList = (l: ListKind) => { setListState(l); localStorage.setItem(LIST_KEY, l); };
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<ListEntry | null>(null);
  const [finishing, setFinishing] = useState(false);
  const adding = params.get('add') != null;
  const addName = params.get('add') || '';
  const openAdd = (name = '') => setParams({ add: name }, { replace: false });
  const closeAdd = () => setParams({}, { replace: true });

  const current = listEntries(entries, list);
  const progress = listProgress(current);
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

  const q = query.trim();
  return (
    <div className="screen">
      <header style={{ padding: '12px 16px 8px', display: 'flex', flexDirection: 'column', gap: 12, flex: 'none' }}>
        <div role="search" style={{ height: 56, borderRadius: 28, background: 'var(--md-surface-container)', display: 'flex', alignItems: 'center', gap: 12, padding: '0 8px 0 16px', color: 'var(--md-on-surface-variant)' }}>
          <Icon name="search" />
          <input type="search" placeholder="Search list and pantry" aria-label="Search list and pantry" value={query}
            onChange={(e) => setQuery(e.target.value)} enterKeyHint="search"
            style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', font: '400 16px var(--md-font)', color: 'var(--md-on-surface)', outline: 'none' }} />
          {q ? (
            <button className="icon-btn" aria-label="Clear search" onClick={() => setQuery('')} style={{ width: 44, height: 44, color: 'var(--md-on-surface-variant)' }}><Icon name="close" /></button>
          ) : (
            <Link to="/scan" aria-label="Scan" className="icon-btn" style={{ width: 44, height: 44, color: 'var(--md-on-surface-variant)' }}><Icon name="scan" /></Link>
          )}
          <Link to="/settings" aria-label="Settings and household" style={{ display: 'flex' }}>
            <span aria-hidden="true" className="avatar" style={{ width: 32, height: 32, fontSize: 14, background: 'var(--md-primary)', color: '#fff' }}>{initial(me.display_name)}</span>
          </Link>
        </div>
        {!q && (
          <>
            <div className="segmented" role="group" aria-label="List">
              {(Object.keys(LIST_LABELS) as ListKind[]).map((k) => (
                <button key={k} type="button" aria-pressed={list === k} onClick={() => setList(k)}>
                  {list === k && <Icon name="check" size={18} strokeWidth={2.4} />}
                  {LIST_LABELS[k]}
                </button>
              ))}
            </div>
            <section className="summary" aria-label="Cart summary">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="muted" style={{ fontSize: 14 }}>In the cart · {progress.checked} of {progress.total}</span>
                  <span className="big">{peso(progress.inCart)} <small>of {peso(progress.estimate)}</small></span>
                </span>
                {progress.checked > 0 ? (
                  <button className="btn tonal" style={{ padding: '0 16px' }} onClick={() => setFinishing(true)}><Icon name="check" size={18} />Finish trip</button>
                ) : (
                  <Link to="/scan?mode=receipt" className="btn tonal" style={{ padding: '0 16px' }}><Icon name="scan" size={18} />Scan receipt</Link>
                )}
              </div>
              <div role="progressbar" aria-label="Cart progress" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} className="progress">
                <span style={{ width: `${progress.percent}%` }} />
              </div>
            </section>
          </>
        )}
      </header>

      <div className="scroll with-fab" style={{ paddingTop: 4, gap: 16 }}>
        {q ? (
          <SearchResults query={q} entries={entries} items={items} categories={categories}
            locationName={(id) => locations.find((l) => l.id === id)?.name}
            onToggle={(e) => void toggle(e)} onEdit={setEditing}
            onOpenItem={(i) => navigate(`/pantry?tab=${encodeURIComponent(locations.find((l) => l.id === i.location_id)?.name ?? '')}`)}
            onAdd={() => openAdd(q)} />
        ) : (
          <>
            {groups.map((g) => (
              <section key={g.category?.id ?? 'other'} className="group" aria-labelledby={`g-${g.category?.id ?? 'other'}`}>
                <div className="group__head"><h2 id={`g-${g.category?.id ?? 'other'}`}>{g.category?.name ?? 'Other'}</h2><span>{peso(g.subtotal)}</span></div>
                <div className="group__body">
                  {g.entries.map((e) => (
                    <EntryRow key={e.id} entry={e} color={g.category?.color} onToggle={() => void toggle(e)} onEdit={() => setEditing(e)} />
                  ))}
                </div>
              </section>
            ))}
            {current.length === 0 && (
              <div className="search-empty"><p>The {LIST_LABELS[list]} list is empty.</p></div>
            )}
            {current.length > 0 && <p className="muted" style={{ fontSize: 12, textAlign: 'center' }}>Tip: press and hold an item to edit or remove it.</p>}
            <Link to="/trips" className="btn text" style={{ alignSelf: 'center' }}><Icon name="history" size={18} />Past trips</Link>
          </>
        )}
      </div>

      <button className="fab" onClick={() => openAdd(q)}><Icon name="plus" size={24} /><span>Add item</span></button>

      {adding && <AddItemSheet list={list} initialName={addName} onClose={() => { closeAdd(); setQuery(''); }} />}
      {editing && <EditEntrySheet entry={editing} onClose={() => setEditing(null)} />}
      {finishing && <FinishTripSheet list={list} onClose={() => setFinishing(false)} />}
    </div>
  );
}

function EntryRow({ entry, color, onToggle, onEdit, listLabel }: {
  entry: ListEntry; color?: Category['color']; onToggle: () => void; onEdit: () => void; listLabel?: string;
}) {
  const press = useLongPress(onEdit);
  const sub = [listLabel, qtyLabel(entry), peso(entry.est_price)].filter(Boolean).join(' · ');
  const id = `entry-${entry.id}`;
  return (
    <div className="row row--check" {...press.handlers}
      onClick={() => { if (!press.fired()) onToggle(); }}
      onContextMenu={(ev) => { ev.preventDefault(); onEdit(); }}>
      <LetterAvatar name={entry.name} color={color} />
      <span className="row__text" id={id}>
        <span className={`row__title${entry.checked_at ? ' done' : ''}`}>{entry.name}</span>
        {sub && <span className="row__sub">{sub}</span>}
      </span>
      <button type="button" className="icon-btn row__edit vh-until-focus" aria-label={`Edit ${entry.name}`} onClick={(ev) => { ev.stopPropagation(); onEdit(); }}>
        <Icon name="more" size={20} />
      </button>
      <input className="cb" type="checkbox" checked={!!entry.checked_at} aria-labelledby={id}
        onClick={(ev) => ev.stopPropagation()} onChange={onToggle} />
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
          <div className="group__head"><h2>On your lists</h2></div>
          <div className="group__body">
            {listHits.map((e) => (
              <EntryRow key={e.id} entry={e} color={color(e.category_id)} listLabel={LIST_LABELS[e.list]} onToggle={() => onToggle(e)} onEdit={() => onEdit(e)} />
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
                  <span className="row__sub">{[locationName(i.location_id), i.stock_note ?? (i.stock_qty != null ? `${formatQty(i.stock_qty)} left` : null)].filter(Boolean).join(' · ')}</span>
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
