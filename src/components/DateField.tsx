import { Icon } from './Icon';

/** Date box with a × that empties it (iPhone's date picker has no clear). */
export function DateField({ label, value, onChange, className = 'ofield' }: {
  label: string; value: string; onChange: (v: string) => void; className?: string;
}) {
  return (
    <label className={`${className} date-field`}>
      <span>{label}</span>
      <input type="date" value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" className="date-field__clear" aria-label={`Clear ${label.replace(/ \(optional\)$/, '').toLowerCase()}`}
          onClick={(e) => { e.preventDefault(); onChange(''); }}>
          <Icon name="close" size={18} strokeWidth={2.4} />
        </button>
      )}
    </label>
  );
}
