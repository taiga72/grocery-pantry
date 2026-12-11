import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { LetterAvatar } from '../components/LetterAvatar';
import { useReadyHousehold } from '../data/HouseholdContext';
import { groupByCategory, listEntries, listProgress } from '../data/selectors';
import { LIST_LABELS, type ListKind } from '../data/types';
import { initial, peso, qtyLabel } from '../lib/format';

export function ShoppingList() {
  const { entries, categories, me } = useReadyHousehold();
  const [list, setList] = useState<ListKind>('weekly');
  const current = listEntries(entries, list);
  const progress = listProgress(current);
  const groups = groupByCategory(current, categories);

  return (
    <div className="screen">
      <header style={{ padding: '12px 16px 8px', display: 'flex', flexDirection: 'column', gap: 12, flex: 'none' }}>
        <label style={{ height: 56, borderRadius: 28, background: 'var(--md-surface-container)', display: 'flex', alignItems: 'center', gap: 12, padding: '0 8px 0 16px', color: 'var(--md-on-surface-variant)' }}>
          <Icon name="search" />
          <input type="search" placeholder="Search list and pantry" aria-label="Search list and pantry" disabled
            style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', font: '400 16px var(--md-font)', color: 'var(--md-on-surface)', outline: 'none' }} />
          <Link to="/scan" aria-label="Scan" className="icon-btn" style={{ width: 44, height: 44, color: 'var(--md-on-surface-variant)' }}><Icon name="scan" /></Link>
          <Link to="/settings" aria-label="Settings and household">
            <span aria-hidden="true" className="avatar" style={{ width: 32, height: 32, fontSize: 14, background: 'var(--md-primary)', color: '#fff' }}>{initial(me.display_name)}</span>
          </Link>
        </label>
        <div className="segmented" role="group" aria-label="List">
          {(Object.keys(LIST_LABELS) as ListKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={list === k} onClick={() => setList(k)}>
              {list === k && <Icon name="check" size={18} strokeWidth={2.4} />}
              {LIST_LABELS[k]}
            </button>
          ))}
        </div>
        <section className="summary">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span className="muted" style={{ fontSize: 14 }}>In the cart · {progress.checked} of {progress.total}</span>
              <span className="big">{peso(progress.inCart)} <small>of {peso(progress.estimate)}</small></span>
            </span>
            <Link to="/scan" className="btn tonal" style={{ padding: '0 16px' }}><Icon name="scan" size={18} />Scan receipt</Link>
          </div>
          <div role="progressbar" aria-label="Cart progress" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} className="progress">
            <span style={{ width: `${progress.percent}%` }} />
          </div>
        </section>
      </header>
      <div className="scroll" style={{ paddingTop: 4, gap: 16 }}>
        <p className="phase-note">Phase 1 preview: your starter list is loaded. Checking off, Undo, search and Add item arrive in Phase 2.</p>
        {groups.map((g) => (
          <section key={g.category?.id ?? 'other'} className="group">
            <div className="group__head"><h2>{g.category?.name ?? 'Other'}</h2><span>{peso(g.subtotal)}</span></div>
            <div className="group__body">
              {g.entries.map((e) => (
                <div key={e.id} className="row">
                  <LetterAvatar name={e.name} color={g.category?.color} />
                  <span className="row__text">
                    <span className="row__title">{e.name}</span>
                    <span className="row__sub">{[qtyLabel(e), peso(e.est_price)].filter(Boolean).join(' · ')}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
