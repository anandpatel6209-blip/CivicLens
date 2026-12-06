import { STATUS_MAP } from '../constants/civic';

export default function StatusBadge({ status }) {
  const meta = STATUS_MAP[status] || {
    label: status || 'Unknown',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badge}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  );
}

