import { NavLink, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

type Tab = { to: string; label: string; icon: IconName };
const LEFT: Tab[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/list', label: 'List', icon: 'list' },
];
const RIGHT: Tab[] = [
  { to: '/pantry', label: 'Pantry', icon: 'pantry' },
  { to: '/budget', label: 'Budget', icon: 'budget' },
];

function TabLink({ t }: { t: Tab }) {
  return (
    <NavLink to={t.to} end={t.to === '/'} className="bottom-nav__tab" aria-label={t.label} title={t.label}>
      <span className="bottom-nav__indicator">
        <Icon name={t.icon} />
      </span>
    </NavLink>
  );
}

/** Floating dark menu. Meals is reached from Home (week strip and Tonight card). */
export function BottomNav() {
  // Item details has its own bottom action bar (Used it up / Save).
  // Scan is full-screen; Receipt review has Retake / Save instead.
  const path = useLocation().pathname;
  if (path.startsWith('/pantry/item/') || path.startsWith('/scan')) return null;
  return (
    <nav aria-label="Main" className="bottom-nav">
      {LEFT.map((t) => <TabLink key={t.to} t={t} />)}
      <NavLink to="/scan?mode=receipt" className="bottom-nav__scan" aria-label="Scan" title="Scan">
        <Icon name="scan" size={26} />
      </NavLink>
      {RIGHT.map((t) => <TabLink key={t.to} t={t} />)}
    </nav>
  );
}
