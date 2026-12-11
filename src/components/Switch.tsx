export function Switch({ label, supporting, checked, onChange }: {
  label: string; supporting?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label className="switch-row">
      <span className="switch-row__text">
        <span className="switch-row__label">{label}</span>
        {supporting && <span className="switch-row__supporting">{supporting}</span>}
      </span>
      <span className={`switch${checked ? ' switch--on' : ''}`}>
        <input className="vh" type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span aria-hidden="true" className="switch__thumb" />
      </span>
    </label>
  );
}
