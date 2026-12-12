import { useMemo, useState } from 'react';
import { Bone, SkeletonGroup, SkeletonHeading, SkeletonRows } from '../components/Skeleton';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { LetterAvatar } from '../components/LetterAvatar';
import { periodRange } from '../data/budget';
import { useReadyHousehold } from '../data/HouseholdContext';
import { buildBought, groupOrder, howOften, perLabel, usePurchaseData, type Bought } from '../data/purchases';
import { peso, shortDate } from '../lib/format';

type Filter = 'all' | 'food' | 'household' | 'up';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'food', label: 'Food' },
  { key: 'household', label: 'Household' },
  { key: 'up', label: 'Price went up' },
];

function norm(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** "What I buy": everything from your receipts, with what you paid, where, and how often. Nothing to count. */
export function Buys() {
  const { items, categories, entries } = useReadyHousehold();
  const { data, error } = usePurchaseData();
  const [params, setParams] = useSearchParams();
  const filter = (params.get('show') as Filter) || 'all';
  const [query, setQuery] = useState('');
  const month = periodRange('month');
  const toBuy = entries.filter((e) => !e.checked_at).length;

  const bought = useMemo(() => (data ? buildBought(data.receipts, data.lines, items, categories, month.from) : []), [data, items, categories, month.from]);
  const monthReceipts = data ? data.receipts.filter((r) => r.purchased_on && r.purchased_on >= month.from && r.purchased_on <= month.to) : [];
  const monthTotal = Math.round(monthReceipts.reduce((s, r) => s + Number(r.total ?? 0), 0));
  const monthThings = bought.filter((b) => b.monthSpend > 0).length;
  const wentUp = bought.filter((b) => b.change != null && b.change > 0 && b.last.on >= month.from);

  const q = norm(query.trim());
  const shown = bought.filter((b) => {
    if (q) return norm(`${b.name} ${b.groupName} ${b.stores.map((s) => s.store).join(' ')}`).includes(q);
    if (filter === 'food') return !b.household;
    if (filter === 'household') return b.household;
    if (filter === 'up') return b.change != null && b.change > 0;
    return true;
  });

  const order = groupOrder(categories);
  const sections = new Map<string, { name: string; rows: Bought[] }>();
  for (const b of [...shown].sort((a, c) => order(a.groupKey) - order(c.groupKey))) {
    const s = sections.get(b.groupKey) ?? { name: b.groupName, rows: [] };
    s.rows.push(b);
    sections.set(b.groupKey, s);
  }
  const color = (b: Bought) => categories.find((c) => c.id === (b.groupKey === 'household' ? categories.find((x) => x.kind === 'household')?.id : b.groupKey))?.color;

  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}>
        <h1>What I buy</h1>
        <Link to="/list" className="icon-btn" aria-label={toBuy ? `Shopping list, ${toBuy} to buy` : 'Shopping list'}>
          <Icon name="cart" />
          {toBuy > 0 && <span aria-hidden="true" className="badge">{toBuy}</span>}
        </Link>
      </header>
      <div className="pantry-search">
        <Icon name="search" size={20} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search things you buy"
          aria-label="Search things you buy" enterKeyHint="search" autoComplete="off" />
        {query && <button type="button" className="pantry-search__clear" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="close" size={18} /></button>}
      </div>
      <div className="scroll" style={{ paddingTop: 4, gap: 14 }}>
        {error && <p className="error-text" role="alert">{error}</p>}
        {!q && (
          <Link to="/budget" className="card dark buys-sum">
            <span>
              <span className="muted" style={{ fontSize: 13 }}>{month.label} so far</span>
              {data ? <span className="money">{peso(monthTotal)}</span> : <Bone w={140} h={30} r={10} style={{ margin: '4px 0' }} />}
              {data ? (
                <span className="muted" style={{ fontSize: 13 }}>
                  {monthThings} thing{monthThings === 1 ? '' : 's'} · {monthReceipts.length} trip{monthReceipts.length === 1 ? '' : 's'}
                </span>
              ) : <Bone w={100} h={11} />}
            </span>
            {wentUp.length > 0 && <span className="buys-sum__up">{wentUp.length} went up</span>}
          </Link>
        )}
        {!q && (
          <div className="tabs buys-filters" role="tablist" aria-label="Show">
            {FILTERS.map((f) => (
              <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setParams(f.key === 'all' ? {} : { show: f.key }, { replace: true })}>
                {f.label}
              </button>
            ))}
          </div>
        )}
        {q && (
          <p className="search-note" role="status">
            {shown.length ? `${shown.length} match${shown.length === 1 ? '' : 'es'}` : `Nothing matching "${query.trim()}" on your receipts.`}
          </p>
        )}

        {!data && !error && (
          <SkeletonGroup label="Loading what you buy">
            <SkeletonHeading />
            <SkeletonRows rows={3} />
            <SkeletonHeading w={90} />
            <SkeletonRows rows={2} />
          </SkeletonGroup>
        )}
        {data && !bought.length && (
          <section className="card" style={{ gap: 10 }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>Scan a receipt to start</span>
            <span className="muted" style={{ fontSize: 14, lineHeight: 1.45 }}>
              Everything on your receipts shows up here with what you paid, the store, and how often you buy it.
            </span>
            <Link to="/scan?mode=receipt" className="btn filled" style={{ alignSelf: 'flex-start' }}><Icon name="scan" size={18} />Scan a receipt</Link>
          </section>
        )}
        {data && bought.length > 0 && !shown.length && !q && (
          <p className="placeholder">{filter === 'up' ? 'No prices went up since you last bought them.' : 'Nothing here yet.'}</p>
        )}

        {[...sections.entries()].map(([key, s]) => {
          const spent = s.rows.reduce((t, b) => t + b.monthSpend, 0);
          return (
            <section key={key} className="buys-group" aria-label={s.name}>
              <div className="group__head"><h2>{s.name}</h2>{spent > 0 && <span>{peso(Math.round(spent))}</span>}</div>
              <div className="white-card">
                {s.rows.map((b) => (
                  <Link key={b.key} to={`/pantry/buy/${encodeURIComponent(b.key)}`} className="buy-row">
                    <LetterAvatar name={b.name} color={color(b)} />
                    <span className="buy-row__text">
                      <b>{b.name}</b>
                      <small>{[b.everyDays == null ? `Bought ${shortDate(b.last.on)}` : howOften(b.everyDays), cheapestNote(b) ?? b.last.store].filter(Boolean).join(' · ')}</small>
                    </span>
                    <span className="buy-row__price">
                      <b>{peso(Math.round(b.last.total))}</b>
                      {b.change != null && (
                        <span className={b.change > 0 ? 'move move--up' : 'move move--down'}>
                          {b.change > 0 ? '▲' : '▼'} {peso(Math.abs(Math.round(b.change)))}{perLabel(b.last)}
                        </span>
                      )}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function cheapestNote(b: Bought): string | null {
  const c = b.stores.find((s) => s.cheapest);
  return c ? `cheaper at ${c.store}` : null;
}
