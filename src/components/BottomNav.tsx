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
  if (useLocation().pathname.startsWith('/pantry/item/')) return null;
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
