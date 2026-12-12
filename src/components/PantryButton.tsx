import { Link } from 'react-router-dom';
import { Icon } from './Icon';

/** Fridge button at the top of the main pages: opens the Pantry full screen. */
export function PantryButton() {
  return (
    <Link to="/pantry" className="icon-btn" aria-label="Pantry" title="Pantry">
      <Icon name="fridge" />
    </Link>
  );
}
