import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { useMonthSpending } from '../data/history';
import { expiringSoon, inPantry, isLow, needsCategory, notificationSettings, pendingEntry } from '../data/pantry';
import { LIST_LABELS, type Item } from '../data/types';
import { peso } from '../lib/format';
import { stockText } from './pantry/stockText';
import { AddPantryItemSheet } from './pantry/AddPantryItemSheet';
import { EditLocationsSheet } from './pantry/EditLocationsSheet';
import { AssignCategorySheet } from './pantry/AssignCategorySheet';

export function Pantry() {
  const { locations, items, entries, household, categories } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [editingLocations, setEditingLocations] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const uncategorized = needsCategory(items, categories);

  const visible = locations.filter((l) => !l.archived);
  const active = visible.find((l) => l.name === params.get('tab')) ?? visible[0];
  const isHousehold = active?.kind === 'household';
  const here = items.filter((i) => inPantry(i) && i.location_id === active?.id).sort((a, b) => a.name.localeCompare(b.name));
  const useSoon = expiringSoon(here, notificationSettings(household).expiryDaysBefore);

  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active?.id]);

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

  async function addToList(i: Item) {
    const waiting = pendingEntry(entries, i.id);
    if (waiting) {
      snack(`${i.name} is already on the ${LIST_LABELS[waiting.list]} list`);
      return;
    }
    try {
      const e = await actions.addItemToList(i);
      if (e) snack(`Added ${i.name} to ${LIST_LABELS[e.list]}`, { action: { label: 'Undo', onClick: () => void actions.removeEntry(e) } });
    } catch {
      snack(`Couldn't add ${i.name}. Check your connection.`);
    }
  }

  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}>
        <h1>Pantry</h1>
        <button className="icon-btn" aria-label="Edit locations" onClick={() => setEditingLocations(true)}><Icon name="edit" /></button>
        <Link to="/reminders" className="icon-btn" aria-label="Reminders"><Icon name="bell" /></Link>
      </header>
      <div ref={tabsRef} className="tabs" role="tablist" aria-label="Locations">
        {visible.map((l) => (
          <button key={l.id} role="tab" aria-selected={l.id === active?.id} onClick={() => setParams({ tab: l.name }, { replace: true })}>
            {l.name}
          </button>
        ))}
      </div>
      <div className="scroll with-fab" role="tabpanel" aria-label={active?.name} style={{ paddingTop: 16, gap: 16 }}>
        {isHousehold && <HouseholdSpendingCard budget={household.monthly_budget} planned={Number(household.settings?.household_monthly_estimate ?? 0)} />}

        {uncategorized.length > 0 && (
          <button type="button" className="needs-cat" onClick={() => setAssigning(true)}>
            <Icon name="tag" size={18} />
            <span>
              {uncategorized.length === 1 ? `${uncategorized[0].name} needs a category` : `${uncategorized.length} items need a category`}
              {uncategorized.length > 1 && <small>{uncategorized.slice(0, 3).map((i) => i.name).join(', ')}{uncategorized.length > 3 ? '…' : ''}</small>}
            </span>
            <b>Assign</b>
          </button>
        )}

        {useSoon.length > 0 && (
          <section className="use-soon" aria-labelledby="use-soon-title">
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span id="use-soon-title" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 500 }}><Icon name="clock" size={18} />Use soon</span>
              <Link to="/reminders" className="use-soon__link">All reminders</Link>
            </span>
            {useSoon.map(({ item, days }) => (
              <Link key={item.id} to={`/pantry/item/${item.id}`} style={{ fontSize: 16, color: 'inherit' }}>
                {item.name} <span style={{ color: '#6B4A1F' }}>· {days < 0 ? 'past its date' : days === 0 ? 'use today' : `use within ${days} day${days === 1 ? '' : 's'}`}</span>
              </Link>
            ))}
          </section>
        )}

        {[...sections.entries()].map(([section, list]) => (
          <section key={section || 'all'} className="group" aria-label={section || active?.name}>
            {section && <div className="group__head"><h2>{section}</h2>{!isHousehold && <span>{list.length}</span>}</div>}
            <div className="group__body">
              {list.map((i) => {
                const low = isLow(i);
                const waiting = !!pendingEntry(entries, i.id);
                return (
                  <div key={i.id} className="prow">
                    <Link to={`/pantry/item/${i.id}`} className="prow__text">
                      <span className="prow__title">{i.name}{low && <span className="chip low">Low</span>}</span>
                      <span className="row__sub">{[i.section && !isHousehold ? i.section : null, stockText(i)].filter(Boolean).join(' · ')}</span>
                    </Link>
                    <button type="button" className={`icon-btn cart-btn${low && !waiting ? ' cart-btn--low' : ''}`}
                      aria-label={waiting ? `${i.name} is on the list` : `Add ${i.name} to list`} aria-pressed={waiting}
                      onClick={() => void addToList(i)}>
                      <Icon name={waiting ? 'cartCheck' : 'cart'} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        {here.length === 0 && (
          <p className="placeholder">
            Nothing in {active?.name ?? 'here'} yet. Items you check off land here when you finish a trip, or tap {isHousehold ? '"Add household item"' : '"Add item"'}.
          </p>
        )}
      </div>

      <button className="fab" onClick={() => setAdding(true)}>
        <Icon name="plus" size={24} />
        <span>{isHousehold ? 'Add household item' : 'Add item'}</span>
      </button>

      {adding && active && <AddPantryItemSheet location={active} onClose={() => setAdding(false)} />}
      {assigning && <AssignCategorySheet items={uncategorized} onClose={() => setAssigning(false)} />}
      {editingLocations && <EditLocationsSheet onClose={() => setEditingLocations(false)} />}
    </div>
  );
}

function HouseholdSpendingCard({ budget, planned }: { budget: number; planned: number }) {
  const month = new Date().toLocaleDateString('en-US', { month: 'long' });
  const spend = useMonthSpending();
  return (
    <section className="card" aria-label="Household spending" style={{ gap: 4 }}>
      <span className="muted" style={{ fontSize: 14 }}>Household spending, {month}</span>
      {spend && spend.receipts > 0 ? (
        <span style={{ fontSize: 22 }}>
          {peso(Math.round(spend.household))}
          {spend.names.length > 0 && <span className="muted" style={{ fontSize: 14 }}> · {spend.names.slice(0, 3).join(', ').toLowerCase()}</span>}
        </span>
      ) : (
        <span style={{ fontSize: 16 }}>
          Shows here once you <Link to="/scan?mode=receipt">scan receipts</Link>
        </span>
      )}
      <span className="muted" style={{ fontSize: 14 }}>Part of your {peso(budget)} monthly budget · about {peso(planned)} planned</span>
    </section>
  );
}
