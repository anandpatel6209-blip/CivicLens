export default function MapLegend({ showRadius = false }) {
  const items = [
    { label: 'Critical', color: 'bg-rose-600' },
    { label: 'High', color: 'bg-orange-600' },
    { label: 'Medium', color: 'bg-amber-600' },
    { label: 'Low', color: 'bg-sky-600' },
    { label: 'Resolved', color: 'bg-emerald-600' },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-3.5">
        <span className="font-semibold text-slate-700">Pin Legend:</span>
        {items.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${item.color}`} />
            {item.label}
          </span>
        ))}
      </div>
      {showRadius && (
        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed border-emerald-600 bg-emerald-500/20" />
          Active Geospatial Search Radius
        </span>
      )}
    </div>
  );
}
