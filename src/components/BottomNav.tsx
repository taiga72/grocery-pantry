import { NavLink, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { useReadyHousehold } from '../data/HouseholdContext';

type Tab = { to: string; label: string; icon: IconName };
const LEFT: Tab[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/meals', label: 'Meals', icon: 'meals' },
];
const RIGHT: Tab[] = [
  { to: '/list', label: 'List', icon: 'cart' },
  { to: '/budget', label: 'Budget', icon: 'budget' },
];

function TabLink({ t, badge }: { t: Tab; badge?: number }) {
  return (
    <NavLink to={t.to} end={t.to === '/'} className="bottom-nav__tab" aria-label={badge ? `${t.label}, ${badge} to buy` : t.label} title={t.label}>
      <span className="bottom-nav__indicator">
        <Icon name={t.icon} />
        {badge ? <span aria-hidden="true" className="badge">{badge}</span> : null}
      </span>
    </NavLink>
  );
}

/** Floating dark menu: Home, Meals, Scan, List, Budget. Pantry opens full screen from the fridge button. */
export function BottomNav() {
  // Item details has its own bottom action bar (Used it up / Save).
  // Scan is full-screen; Receipt review has Retake / Save instead.
  const path = useLocation().pathname;
  const { entries } = useReadyHousehold();
  const toBuy = entries.filter((e) => !e.checked_at).length;
  if (path === '/pantry' || path === '/meals/dishes' || path.startsWith('/pantry/item/') || path.startsWith('/scan')) return null;
  return (
    <nav aria-label="Main" className="bottom-nav">
      {LEFT.map((t) => <TabLink key={t.to} t={t} />)}
      <NavLink to="/scan?mode=receipt" className="bottom-nav__scan" aria-label="Scan" title="Scan">
        <Icon name="scan" size={26} />
      </NavLink>
      {RIGHT.map((t) => <TabLink key={t.to} t={t} badge={t.to === '/list' ? toBuy : undefined} />)}
    </nav>
  );
}
