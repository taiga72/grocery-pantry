import { SubScreenBar } from '../components/SubScreenBar';

export function Scan() {
  return (
    <div className="screen">
      <SubScreenBar title="Scan" />
      <div className="scroll">
        <p className="placeholder">Receipt, barcode and price-tag scanning arrive in Phase 4.</p>
      </div>
    </div>
  );
}
