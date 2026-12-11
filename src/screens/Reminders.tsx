import { SubScreenBar } from '../components/SubScreenBar';

export function Reminders() {
  return (
    <div className="screen">
      <SubScreenBar title="Reminders" />
      <div className="scroll">
        <p className="placeholder">Expiring soon, running low with "Add all to list", and notification settings arrive in Phase 3.</p>
      </div>
    </div>
  );
}
