import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';

export function SubScreenBar({ title }: { title: string }) {
  const navigate = useNavigate();
  return (
    <header className="small-bar">
      <button className="icon-btn" aria-label="Back" onClick={() => (history.length > 1 ? navigate(-1) : navigate('/'))}>
        <Icon name="back" />
      </button>
      <h1>{title}</h1>
    </header>
  );
}
