import { NavLink, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/list', label: 'List', icon: 'list' },
  { to: '/pantry', label: 'Pantry', icon: 'pantry' },
  { to: '/meals', label: 'Meals', icon: 'meals' },
  { to: '/budget', label: 'Budget', icon: 'budget' },
];

export function BottomNav() {
  // Item details has its own bottom action bar (Used it up / Save).
  // Scan is full-screen; Receipt review has Retake / Save instead.
  const path = useLocation().pathname;
  if (path.startsWith('/pantry/item/') || path.startsWith('/scan')) return null;
  return (
    <nav aria-label="Main" className="bottom-nav">
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'} className="bottom-nav__tab">
          <span className="bottom-nav__indicator">
            <Icon name={t.icon} />
          </span>
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
