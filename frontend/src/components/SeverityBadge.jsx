import { SEVERITY_MAP } from '../constants/civic';

export default function SeverityBadge({ severity }) {
  const meta = SEVERITY_MAP[severity] || {
    label: severity || 'Medium',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${meta.badge}`}>
      {meta.label}
    </span>
  );
}

