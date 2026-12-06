export const DEFAULT_MAP_CENTER = {
  lat: 12.9716,
  lng: 77.5946,
  label: 'Central Civic District (Bengaluru Demo)',
};

export const ISSUE_CATEGORIES = [
  { value: 'POTHOLE', label: 'Pothole', short: 'PH', color: '#ea580c' },
  { value: 'DAMAGED_ROAD', label: 'Damaged Road', short: 'RD', color: '#d97706' },
  { value: 'BROKEN_ELECTRIC_POLE', label: 'Broken Electric Pole', short: 'EL', color: '#dc2626' },
  { value: 'GARBAGE', label: 'Garbage & Dumping', short: 'GB', color: '#65a30d' },
  { value: 'OVERFLOWING_DRAIN', label: 'Overflowing Drain', short: 'DR', color: '#0284c7' },
  { value: 'WATER_LEAKAGE', label: 'Water Leakage', short: 'WT', color: '#0ea5e9' },
  { value: 'STREETLIGHT_OUTAGE', label: 'Streetlight Outage', short: 'SL', color: '#7c3aed' },
  { value: 'OTHER', label: 'Other Civic Issue', short: 'OT', color: '#475569' },
];

export const CATEGORY_MAP = Object.fromEntries(
  ISSUE_CATEGORIES.map((item) => [item.value, item])
);

export const ISSUE_SEVERITIES = [
  { value: 'LOW', label: 'Low', color: '#0284c7', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { value: 'MEDIUM', label: 'Medium', color: '#d97706', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'HIGH', label: 'High', color: '#ea580c', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
  { value: 'CRITICAL', label: 'Critical', color: '#dc2626', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
];

export const SEVERITY_MAP = Object.fromEntries(
  ISSUE_SEVERITIES.map((item) => [item.value, item])
);

export const ISSUE_STATUSES = [
  { value: 'SUBMITTED', label: 'Submitted', badge: 'bg-slate-100 text-slate-700 border-slate-300' },
  { value: 'VERIFIED', label: 'Verified', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { value: 'ASSIGNED', label: 'Assigned', badge: 'bg-violet-50 text-violet-700 border-violet-200' },
  { value: 'IN_PROGRESS', label: 'In Progress', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'RESOLVED', label: 'Resolved', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'REJECTED', label: 'Rejected', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
];

export const STATUS_MAP = Object.fromEntries(
  ISSUE_STATUSES.map((item) => [item.value, item])
);

export const AI_STATUS_META = {
  ANALYZED: {
    label: 'Gemini AI Verified',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  MANUAL_OVERRIDE: {
    label: 'AI + Citizen Reviewed',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  AWAITING_AI: {
    label: 'Awaiting AI Analysis',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  FLAGGED_UNCLEAR: {
    label: 'Flagged Unclear / Non-Civic',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export function formatDistance(meters) {
  if (meters == null || Number.isNaN(Number(meters))) return '';
  const m = Number(meters);
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

