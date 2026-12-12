import { Link, useLocation } from 'react-router-dom';
import { Icon } from './Icon';

/** Fridge button at the top of the main pages: slides the Pantry up over this page. */
export function PantryButton() {
  const location = useLocation();
  return (
    <Link to="/pantry" state={{ background: location }} className="icon-btn" aria-label="Pantry" title="Pantry">
      <Icon name="fridge" />
    </Link>
  );
}
