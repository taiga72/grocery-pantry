import { useMemo, useState } from 'react';
import { Bone, SkeletonCard, SkeletonGroup, SkeletonRows } from '../components/Skeleton';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useActions } from '../data/actions';
import { periodRange } from '../data/budget';
import { useReadyHousehold } from '../data/HouseholdContext';
import { buildBought, howOften, perLabel, usePurchaseData, type Purchase } from '../data/purchases';
import { pendingEntry } from '../data/pantry';
import { nameKey } from '../data/aisles';
import { formatQty, peso, shortDate } from '../lib/format';
import { errorText } from '../lib/errors';

/** One thing you buy: last price, each store, how the price moved, every purchase. */
export function BuyDetails() {
  const { key = '' } = useParams();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const actions = useActions();
  const { items, categories, entries, meals } = useReadyHousehold();
  const { data, error } = usePurchaseData();
  const [busy, setBusy] = useState(false);
  const month = periodRange('month');
  const b = useMemo(
    () => (data ? buildBought(data.receipts, data.lines, items, categories, month.from).find((x) => x.key === key) : undefined),
    [data, items, categories, month.from, key],
  );

  const back = (
    <header className="small-bar item-bar">
      <button className="icon-btn" aria-label="Back" onClick={() => navigate(-1)}><Icon name="back" /></button>
      {b?.itemId && <Link to={`/pantry/item/${b.itemId}`} className="icon-btn" style={{ marginLeft: 'auto' }} aria-label="Edit name and category"><Icon name="edit" size={20} /></Link>}
    </header>
  );
  if (!data || !b) {
    return (
      <div className="screen">
        {back}
        <div className="scroll">
          {error ? <p className="error-text" role="alert">{error}</p> : data ? <p className="placeholder">This item isn't on any receipt from the last year.</p> : (
            <SkeletonGroup label="Loading this item">
              <Bone w={90} h={12} style={{ marginLeft: 4 }} />
              <Bone w="70%" h={34} r={10} style={{ marginLeft: 4 }} />
              <SkeletonCard />
              <Bone h={180} r={26} />
              <SkeletonRows rows={3} avatar={false} />
            </SkeletonGroup>
          )}
        </div>
      </div>
    );
  }

  const item = b.itemId ? items.find((i) => i.id === b.itemId) : undefined;
  const waiting = item ? pendingEntry(entries, item.id) : entries.find((e) => !e.checked_at && nameKey(e.name) === nameKey(b.name));
  const last = b.last;
  const trend = b.purchases.filter((p) => p.basis === last.basis).slice(0, 8).reverse();
  const top = Math.max(...trend.map((p) => p.per));
  const usedIn = [...new Set(
    meals
      .filter((m) => m.ingredients.some((ing) => (b.itemId && ing.item_id === b.itemId) || nameKey(ing.name) === nameKey(b.name)))
      .sort((x, y) => y.date.localeCompare(x.date))
      .map((m) => m.title.trim()),
  )].slice(0, 6);

  async function addToList() {
    setBusy(true);
    try {
      const groupCat = categories.find((c) => c.id === b!.groupKey) ?? (b!.household ? categories.find((c) => c.kind === 'household') : undefined);
      const e = item
        ? await actions.addItemToList(item)
        : await actions.addEntry({
          list: 'weekly', name: b!.name, categoryId: groupCat?.id ?? null, qty: { qty: null, unit: null },
          estPrice: Math.round(last.total), repeat: false, remindLow: false,
        });
      snack(e ? `${b!.name} added to your shopping list.` : `${b!.name} is already on your list.`);
    } catch (err) {
      snack(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      {back}
      <div className="scroll" style={{ gap: 14 }}>
        <div className="item-title">
          <span className="muted">{b.groupName}</span>
          <h1>{b.name}</h1>
          {waiting && <span className="pill-tag" style={{ alignSelf: 'flex-start' }}>On your list</span>}
        </div>

        <section className="card" style={{ gap: 6 }}>
          <span className="muted" style={{ fontSize: 13 }}>Last paid · {shortDate(last.on)}{last.store ? `, ${last.store}` : ''}</span>
          <span className="buy-big">{peso(last.total)} {unitText(last) && <small>{unitText(last)}</small>}</span>
          <span style={{ fontSize: 14, lineHeight: 1.45 }}>
            {b.everyDays == null ? 'Bought once so far' : `You buy this ${howOften(b.everyDays).toLowerCase()}`}
            {b.monthSpend > 0 && <> · <b>{peso(Math.round(b.monthSpend))}</b> in {month.label}</>}
          </span>
          {b.change != null && (
            <span className={b.change > 0 ? 'move move--up' : 'move move--down'} style={{ alignSelf: 'flex-start' }}>
              {b.change > 0 ? '▲ Up' : '▼ Down'} {peso(Math.abs(b.change))}{perLabel(last) || ''} since last time
            </span>
          )}
        </section>

        {b.stores.length > 1 && (
          <div className="buy-stores">
            {b.stores.map((s) => (
              <section key={s.store} className={`buy-store${s.cheapest ? ' buy-store--best' : ''}`}>
                <span className="muted" style={{ fontSize: 12 }}>{s.store}</span>
                <b>{peso(Math.round(s.last.total))}</b>
                <small>{[unitText(s.last), shortDate(s.last.on)].filter(Boolean).join(' · ')}</small>
                {s.cheapest && <small style={{ fontWeight: 700 }}>Cheapest</small>}
              </section>
            ))}
          </div>
        )}

        {trend.length >= 2 && (
          <section className="card" style={{ gap: 10 }} aria-label="Price over time">
            <span style={{ fontWeight: 700 }}>Price over time <span className="muted" style={{ fontWeight: 500, fontSize: 13 }}>{last.basis === 'kg' ? 'per kg' : perLabel(last) ? 'each' : 'per purchase'}</span></span>
            <div className="buy-chart">
              {trend.map((p, i) => (
                <div key={p.lineId} className="buy-chart__col">
                  <span className="buy-chart__val">{peso(Math.round(p.per))}</span>
                  <span className="buy-chart__track"><span className={`buy-chart__bar${i === trend.length - 1 ? ' buy-chart__bar--now' : ''}`} style={{ height: `${Math.max(12, (p.per / top) * 100)}%` }} /></span>
                  <span className="buy-chart__day">{shortDate(p.on)}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {usedIn.length > 0 && (
          <section className="card" style={{ gap: 8 }}>
            <span style={{ fontWeight: 700 }}>Used in meals</span>
            <div className="chips">{usedIn.map((t) => <span key={t} className="chip">{t}</span>)}</div>
          </section>
        )}

        <h2 className="section-title" style={{ margin: '4px 0 0 6px' }}>Every time you bought it</h2>
        <section className="white-card">
          {b.purchases.map((p) => (
            <Link key={p.lineId} to={`/trips/${tripFor(p, data.receipts)}`} className="tline" style={{ color: 'inherit' }}>
              <span>
                {shortDate(p.on)}{p.store ? ` · ${p.store}` : ''}
                {amountText(p) && <small>{amountText(p)}</small>}
              </span>
              <b>{peso(p.total)}</b>
            </Link>
          ))}
        </section>

        <button type="button" className="btn filled" style={{ minHeight: 48 }} onClick={() => void addToList()} disabled={busy || !!waiting}>
          <Icon name="cart" size={18} />{waiting ? 'On your list' : 'Add to shopping list'}
        </button>
      </div>
    </div>
  );
}

function tripFor(p: Purchase, receipts: { id: string; trip_id: string | null }[]) {
  return receipts.find((r) => r.id === p.receiptId)?.trip_id ?? '';
}

/** "₱414/kg" or "₱8.67 each" (nothing for a single piece). */
function unitText(p: Purchase): string {
  if (p.basis === 'kg') return `${peso(p.per)}/kg`;
  return p.qty != null && p.qty > 1 ? `${peso(p.per)} each` : '';
}

/** "1.2 kg" or "3 pcs". */
function amountText(p: Purchase): string {
  if (p.weightKg) return `${formatQty(Number(p.weightKg))} kg`;
  return p.qty != null && p.qty > 1 ? `${formatQty(p.qty)} pcs` : '';
}
